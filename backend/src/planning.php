<?php
declare(strict_types=1);

function planning_service(string $path, ?array $payload = null): array
{
    $port = filter_var(config('AI_SERVICE_PORT', '8020'), FILTER_VALIDATE_INT);
    if ($port === false || $port < 1024 || $port > 65535) throw new HttpError(503, 'The planning service is not configured.');
    $token = config('AI_SERVICE_TOKEN');
    if ($token === '' && config('APP_ENV') !== 'production') {
        $file = dirname(__DIR__) . '/storage/planner-' . $port . '.token';
        $token = is_file($file) ? trim(file_get_contents($file)) : '';
    }
    if (strlen($token) < 32 || preg_match('/[\r\n]/', $token)) throw new HttpError(503, 'The planning service is unavailable. Run npm run setup:ai, then restart npm run dev.');
    $context = stream_context_create(['http'=>[
        'method'=>$payload === null ? 'GET' : 'POST',
        'header'=>"Content-Type: application/json\r\nAccept: application/json\r\nX-Service-Token: $token\r\n",
        'content'=>$payload === null ? '' : json_encode($payload, JSON_THROW_ON_ERROR),
        'timeout'=>in_array($path,['/v1/discover','/v1/edit'],true) ? 25 : 10, 'ignore_errors'=>true, 'follow_location'=>0,
    ]]);
    // The destination is loopback-only; no URL or credentials come from the request body.
    $raw = @file_get_contents('http://127.0.0.1:' . $port . $path, false, $context, 0, 2000001);
    if ($raw === false || strlen($raw) > 2000000) throw new HttpError(503, 'The planning service could not be reached. Your inputs are still here. Try again shortly.');
    try { $result = json_decode($raw, true, 32, JSON_THROW_ON_ERROR); }
    catch (JsonException) { throw new HttpError(503, 'The planning response could not be read. Your existing trip is unchanged.'); }
    $status = 0;
    foreach ($http_response_header ?? [] as $line) if (preg_match('/^HTTP\/\S+ (\d{3})/', $line, $match)) $status = (int)$match[1];
    if ($status === 422) {
        // Ambiguous destinations come back with a few place names to choose from.
        $choices = [];
        foreach (array_slice(is_array($result['error']['choices'] ?? null) ? $result['error']['choices'] : [], 0, 5) as $i => $choice)
            if (is_string($choice) && $choice !== '' && mb_strlen($choice) <= 150 && !preg_match('/[\x00-\x1F<>]/', $choice)) $choices['choice_' . ($i + 1)] = $choice;
        throw new HttpError(422, $result['error']['message'] ?? 'Check the trip and preferences.', $choices);
    }
    if ($status===404 && str_starts_with($path,'/v1/jobs/')) throw new HttpError(404,'This AI request expired or the server restarted. Start the request again; your answers are preserved.');
    if ($status===503 && is_string($result['error']['message'] ?? null)) {
        $message=$result['error']['message'];
        if (mb_strlen($message)<=600 && !preg_match('/[\x00-\x1F]/',$message)) throw new HttpError(503,$message);
    }
    if ($status !== 200 || !is_array($result)) throw new HttpError(503, 'The planning service is unavailable. Your existing trip is unchanged.');
    return $result;
}

function preview_itinerary(PDO $pdo, array $body, bool $discover = false): array
{
    rate_limit('planning:' . ($_SERVER['REMOTE_ADDR'] ?? ''), (int)config('PLANNING_LIMIT', '20'), 600);
    if (!($body['details'] ?? null) instanceof stdClass || !($body['preferences'] ?? null) instanceof stdClass) throw new HttpError(422, 'Send trip details and travel preferences.');
    $details = validate_trip_details($pdo, (array)$body['details']);
    $preferences = (array)$body['preferences'];
    $preferences['focus'] = array_column($details['interests'], 'name');
    // PHP resolves trusted city, dates, budget and interests before the private Python boundary.
    $response = planning_service($discover ? '/v1/discover' : '/v1/preview', ['details'=>$details, 'preferences'=>$preferences]);
    if (!is_array($response['plan'] ?? null)) throw new HttpError(503, 'No usable itinerary was returned.');
    // Reuse the same business validation as account saves, including dates, costs and travel gaps.
    $validated = validate_plan($pdo, json_decode(json_encode($response['plan'], JSON_THROW_ON_ERROR)));
    $expectedDetails = $details; $returnedDetails = $validated['details'];
    unset($expectedDetails['destination']['resolved_at'],$returnedDetails['destination']['resolved_at']);
    if ($returnedDetails !== $expectedDetails) throw new HttpError(503, 'The itinerary does not match your trip details.');
    return ['plan'=>$validated];
}


function propose_itinerary_edit(PDO $pdo, array $body): array
{
    rate_limit('edit:' . ($_SERVER['REMOTE_ADDR'] ?? ''), (int)config('PLANNING_LIMIT', '20'), 600);
    $plan = validate_plan($pdo, $body['plan'] ?? null);
    $message = $body['message'] ?? null;
    $day = $body['day_number'] ?? null;
    if (!is_string($message) || trim($message) === '' || mb_strlen($message) > 500 || !is_int($day) || $day < 1 || $day > count($plan['days'])) throw new HttpError(422, 'Choose a day and enter a request of up to 500 characters.');
    $response = planning_service('/v1/edit', ['plan'=>$plan, 'message'=>trim($message), 'day_number'=>$day]);
    if (($response['kind'] ?? '') === 'proposal') {
        $changed = validate_plan($pdo, json_decode(json_encode($response['plan'] ?? null, JSON_THROW_ON_ERROR)));
        if ($changed['id'] !== $plan['id'] || $changed['details']['destination'] !== $plan['details']['destination'] || $changed['details']['start_date'] !== $plan['details']['start_date'] || $changed['details']['end_date'] !== $plan['details']['end_date']) throw new HttpError(503, 'The proposed edit changed protected trip details. Your plan is unchanged.');
        foreach ($plan['days'] as $index=>$original) if ($index !== $day - 1 && $changed['days'][$index] !== $original) throw new HttpError(503, 'The proposed edit changed another day. Your plan is unchanged.');
        $response['plan'] = $changed;
    } elseif (($response['kind'] ?? '') !== 'clarification') throw new HttpError(503, 'No usable edit was returned.');
    return $response;
}

function search_flight_offers(PDO $pdo, array $body): array
{
    rate_limit('flights:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 10, 600);
    if (!($body['details'] ?? null) instanceof stdClass) throw new HttpError(422, 'Choose a trip first.');
    $d = json_decode(json_encode($body['details'], JSON_THROW_ON_ERROR), true);
    $details = validate_trip_details($pdo, [
        'destination_id'=>$d['destination']['destination_id'] ?? null,
        'start_date'=>$d['start_date'] ?? null, 'end_date'=>$d['end_date'] ?? null,
        'budget_amount'=>$d['budget_amount'] ?? null, 'currency_code'=>$d['currency_code'] ?? null,
        'interest_ids'=>array_map(fn($i)=>is_array($i) ? ($i['interest_id'] ?? null) : null, is_array($d['interests'] ?? null) ? $d['interests'] : []),
    ]);
    $airports = ['Beirut'=>'BEY', 'Paris'=>'PAR', 'London'=>'LON', 'Tokyo'=>'TYO', 'Istanbul'=>'IST', 'Rome'=>'ROM', 'New York'=>'NYC'];
    $destination = $body['destination_code'] ?? ($airports[$details['destination']['city_name']] ?? null);
    if (!is_string($destination) || !preg_match('/^[A-Z]{3}$/',$destination)) throw new HttpError(422,'Enter the arrival airport or city code for this destination.');
    $origin = $body['origin'] ?? null;
    $adults = $body['adults'] ?? null;
    if (!$destination || !is_string($origin) || !preg_match('/^[A-Z]{3}$/', $origin) || !is_int($adults) || $adults < 1 || $adults > 6 || !is_bool($body['non_stop'] ?? null) || !is_bool($body['round_trip'] ?? null)) throw new HttpError(422, 'Choose a departure airport and between 1 and 6 adult passengers.');
    return planning_service('/v1/flights/search', ['origin'=>$origin, 'destination'=>$destination, 'departure_date'=>$details['start_date'], 'return_date'=>$body['round_trip'] ? $details['end_date'] : null, 'adults'=>$adults, 'currency'=>$details['currency_code'], 'non_stop'=>$body['non_stop']]);
}

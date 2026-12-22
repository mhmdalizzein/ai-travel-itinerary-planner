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
        'timeout'=>$path==='/v1/discover' ? 45 : (in_array($path,['/v1/edit','/v1/hotels/pick','/v1/hotels/browse','/v1/getting-there','/v1/journey','/v1/prices/ask','/v1/stay/change'],true) ? 25 : 10), 'ignore_errors'=>true, 'follow_location'=>0,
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
    // Further cities come from the destinations table, never from the browser.
    if (isset($preferences['cities'])) { $cities = valid_cities($pdo, json_decode(json_encode($preferences['cities'], JSON_THROW_ON_ERROR), true), (int)$details['destination']['destination_id'], (int)($details['day_count'] ?? 0)); if ($cities) $preferences['cities'] = $cities; else unset($preferences['cities']); }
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
    if (price_request(trim($message))) return answer_price_request($pdo, $plan, trim($message), $day);
    $stay = stay_request(trim($message));
    if ($stay !== null) return propose_stay_change($pdo, $plan, $stay, $day);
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
    if (!is_string($destination) || !preg_match('/^[A-Z]{3}(?:,[A-Z]{3}){0,2}$/',$destination)) throw new HttpError(422,'Enter the arrival airport or city code for this destination.');
    $origin = $body['origin'] ?? null;
    $adults = $body['adults'] ?? null;
    if (!$destination || !is_string($origin) || !preg_match('/^[A-Z]{3}(?:,[A-Z]{3}){0,2}$/', $origin) || !is_int($adults) || $adults < 1 || $adults > 6 || !is_bool($body['non_stop'] ?? null) || !is_bool($body['round_trip'] ?? null)) throw new HttpError(422, 'Choose a departure airport and between 1 and 6 adult passengers.');
    return planning_service('/v1/flights/search', ['origin'=>$origin, 'destination'=>$destination, 'departure_date'=>$details['start_date'], 'return_date'=>$body['round_trip'] ? $details['end_date'] : null, 'adults'=>$adults, 'currency'=>$details['currency_code'], 'non_stop'=>$body['non_stop']]);
}

/** "I'm staying at Hotel Diana" -> "Hotel Diana"; null when the message is about something else. */
function stay_request(string $message): ?string
{
    $pattern = "/^(?:(?:i['’]?m|i am|we['’]?re|we are) (?:now )?staying (?:at|in)|(?:my|our) (?:hotel|stay|place to stay) is|(?:change|switch|move) (?:my |our |the )?(?:hotel|stay|place to stay|accommodation) to|(?:i|we) moved to|new hotel:?|hotel:)\\s+(.{3,150}?)[.!]?$/iu";
    return preg_match($pattern, $message, $m) ? trim($m[1]) : null;
}

/** A new place to stay may change each day's times and first walk, and nothing else. */
/** "Find a cheaper flight", "a faster one", "a hotel closer to the Louvre": a price question. */
function price_request(string $message): bool
{
    if (stay_request($message) !== null) return false;
    if (preg_match('/\b(flights?|fly|flying|tickets?|fares?|airfares?|planes?|airlines?)\b/iu', $message) && preg_match('/\b(cheap\w*|less expensive|lower price|afford\w*|fast\w*|quick\w*|shortest|direct|non-?stop|under|below|less than|find|search|look(?:ing)? for|show me|any|better|another|other|different)\b/iu', $message)) return true;
    return preg_match('/\b(cheap\w*|less expensive|better|closer|nearer|another|different|other|new|a)\s+(hotels?|hostels?|accommodation|place to stay|rooms?)\b|\b(hotels?|hostels?|accommodation|place to stay)\s+(?:that\'?s\s+|which is\s+|that is\s+)?(cheap\w*|closer|nearer|near|next to|by|under|below|less|within walking|in walking)/iu', $message) && preg_match('/\b(cheap\w*|less expensive|lower price|budget|afford\w*|better|clos\w*|near\w*|next to|walking distance|under|below|less than|find|search|look(?:ing)? for|show me|any|is there|are there|want|need|switch|move)\b/iu', $message);
}

/** Real Google Flights / Google Hotels answer; a better hotel comes as a change to apply. */
function answer_price_request(PDO $pdo, array $plan, string $message, int $day): array
{
    $response = planning_service('/v1/prices/ask', ['plan' => $plan, 'message' => $message, 'day_number' => $day]);
    if (($response['kind'] ?? '') !== 'answer' || !is_string($response['message'] ?? null)) throw new HttpError(503, 'Prices could not be checked just now. Your trip is unchanged.');
    $text = mb_substr(preg_replace('/[\x00-\x08\x0B-\x1F<>]/u', '', $response['message']), 0, 1500);
    $stay = $response['stay'] ?? null;
    if (is_array($stay) && is_string($stay['label'] ?? null) && is_numeric($stay['latitude'] ?? null) && is_numeric($stay['longitude'] ?? null)) {
        $place = ['label' => mb_substr(preg_replace('/[\x00-\x1F<>]/u', '', $stay['label']), 0, 150), 'latitude' => (float)$stay['latitude'], 'longitude' => (float)$stay['longitude']];
        $proposal = propose_stay_change($pdo, $plan, $place['label'], $day, $place);
        if (($proposal['kind'] ?? '') === 'proposal') return ['message' => $text] + $proposal;
    }
    return ['kind' => 'clarification', 'message' => $text, 'mode' => 'guided'];
}

function propose_stay_change(PDO $pdo, array $plan, string $query, int $day = 1, ?array $place = null): array
{
    $response = planning_service('/v1/stay/change', ['plan' => $plan, 'query' => $query, 'day_number' => $day] + ($place ? ['place' => $place] : []));
    if (($response['kind'] ?? '') === 'clarification' && is_string($response['message'] ?? null)) return ['kind' => 'clarification', 'message' => mb_substr($response['message'], 0, 900), 'mode' => 'guided'];
    if (($response['kind'] ?? '') !== 'proposal') throw new HttpError(503, 'No usable change was returned.');
    $changed = validate_plan($pdo, json_decode(json_encode($response['plan'] ?? null, JSON_THROW_ON_ERROR)));
    $bad = new HttpError(503, 'The proposed change touched more than your place to stay. Your plan is unchanged.');
    if ($changed['id'] !== $plan['id'] || $changed['title'] !== $plan['title'] || $changed['details'] !== $plan['details'] || count($changed['days']) !== count($plan['days'])) throw $bad;
    // Exactly one hotel changes: the trip's own, or one of its other cities'.
    $stays = function (array $p): array {
        $all = [$p['preferences']['stay'] ?? null];
        foreach ($p['preferences']['cities'] ?? [] as $c) $all[] = $c['stay'] ?? null;
        return $all;
    };
    $was = $stays($plan['planning'] ?? []);
    $now = $stays($changed['planning']);
    $moved = array_keys(array_filter($now, fn($s, $i) => $s !== ($was[$i] ?? null), ARRAY_FILTER_USE_BOTH));
    if (count($was) !== count($now) || count($moved) !== 1 || !is_array($now[$moved[0]])) throw $bad;
    $strip = function (array $p): array {
        unset($p['preferences']['stay'], $p['routes'], $p['checkedAt']);
        foreach ($p['preferences']['cities'] ?? [] as $i => $c) unset($p['preferences']['cities'][$i]['stay']);
        return $p;
    };
    if ($strip($changed['planning']) !== $strip($plan['planning'] ?? [])) throw $bad;
    // Breakfast, dinner and the way back are rebuilt around the new hotel; compare the rest.
    $core = fn(array $d) => ['day_date' => $d['day_date'], 'day_title' => $d['day_title'], 'activities' => array_values(array_filter($d['activities'], fn($a) => !str_starts_with($a['activity_id'], 'frame-')))];
    foreach ($plan['days'] as $i => $day) {
        $day = $core($day);
        $other = $core($changed['days'][$i]);
        if (count($other['activities']) !== count($day['activities'])) throw $bad;
        $shift = null;
        foreach ($day['activities'] as $n => $a) {
            $b = $other['activities'][$n];
            $minutes = fn($t) => (int)substr($t, 0, 2) * 60 + (int)substr($t, 3, 2);
            $delta = $minutes($b['start_time']) - $minutes($a['start_time']);
            if ($delta !== $minutes($b['end_time']) - $minutes($a['end_time']) || ($shift !== null && $delta !== $shift)) throw $bad;
            $shift = $delta;
            $fixed = fn($x) => array_diff_key($x, array_flip(['start_time', 'end_time', 'travel_minutes_before', 'sequence_no']));
            if ($fixed($a) !== $fixed($b) || ($n > 0 && ($a['travel_minutes_before'] ?? null) !== ($b['travel_minutes_before'] ?? null))) throw $bad;
        }
        if ($other['day_title'] !== $day['day_title'] || $other['day_date'] !== $day['day_date']) throw $bad;
    }
    $changes = [];
    foreach (array_slice(is_array($response['changes'] ?? null) ? $response['changes'] : [], 0, 40) as $c) {
        if (is_array($c) && is_string($c['label'] ?? null) && is_string($c['before'] ?? null) && is_string($c['after'] ?? null)) $changes[] = ['label' => mb_substr($c['label'], 0, 160), 'before' => mb_substr($c['before'], 0, 160), 'after' => mb_substr($c['after'], 0, 160)];
    }
    if (!$changes) throw $bad;
    return ['kind' => 'proposal', 'plan' => $changed, 'changes' => $changes, 'message' => is_string($response['message'] ?? null) ? mb_substr($response['message'], 0, 300) : 'Review the change, then apply it.', 'mode' => 'guided', 'day_number' => 1];
}

/** A packing list for the open trip; only short text items leave the server. */
function trip_packing_list(PDO $pdo, array $body): array
{
    rate_limit('packing:' . ($_SERVER['REMOTE_ADDR'] ?? ''), (int)config('PLANNING_LIMIT', '20'), 600);
    $plan = validate_plan($pdo, $body['plan'] ?? null);
    $result = planning_service('/v1/packing', ['plan' => $plan]);
    $clean = fn($v, $n) => is_string($v) ? mb_substr(preg_replace('/[\x00-\x1F<>]/u', '', $v), 0, $n) : '';
    $groups = [];
    foreach (array_slice(is_array($result['groups'] ?? null) ? $result['groups'] : [], 0, 4) as $group) {
        if (!is_array($group) || !in_array($group['title'] ?? '', ['Essentials', 'For the weather', 'For your plans', 'Suggested for this trip'], true)) continue;
        $items = [];
        foreach (array_slice(is_array($group['items'] ?? null) ? $group['items'] : [], 0, 12) as $item) {
            $text = $clean($item['text'] ?? null, 90);
            if (is_array($item) && $text !== '') $items[] = ['text' => $text, 'reason' => $clean($item['reason'] ?? '', 140)];
        }
        if ($items) $groups[] = ['title' => $group['title'], 'items' => $items];
    }
    if (!$groups) throw new HttpError(503, 'The packing list is unavailable right now.');
    $weather = $result['weather'] ?? null;
    return [
        'groups' => $groups,
        'mode' => ($result['mode'] ?? '') === 'ai' ? 'ai' : 'rules',
        'weather' => is_array($weather) && in_array($weather['kind'] ?? '', ['forecast', 'past'], true)
            ? ['kind' => $weather['kind'], ...(is_int($weather['observed_year'] ?? null) ? ['observed_year' => $weather['observed_year']] : [])]
            : null,
    ];
}

function trip_hotel_picks(PDO $pdo, array $body): array
{
    rate_limit('hotels:' . ($_SERVER['REMOTE_ADDR'] ?? ''), (int)config('PLANNING_LIMIT', '20'), 600);
    $plan = validate_plan($pdo, $body['plan'] ?? null);
    $city = $body['city'] ?? 0;
    if (!is_int($city) || $city < 0 || $city > count($plan['planning']['preferences']['cities'] ?? [])) throw new HttpError(422, 'Choose a city of this trip.');
    $result = planning_service('/v1/hotels/pick', ['plan' => $plan, 'city' => $city, 'prices' => ($body['prices'] ?? false) === true]);
    $clean = fn($v, $n) => is_string($v) ? mb_substr(preg_replace('/[\x00-\x1F<>]/u', '', $v), 0, $n) : '';
    $tier = in_array($result['tier'] ?? '', ['budget', 'mid', 'comfort'], true) ? $result['tier'] : null;
    if ($tier === null) throw new HttpError(503, 'Hotel suggestions are unavailable right now.');
    $picks = [];
    foreach (array_slice(is_array($result['picks'] ?? null) ? $result['picks'] : [], 0, 3) as $h) {
        $name = $clean($h['name'] ?? null, 120);
        $lat = $h['latitude'] ?? null;
        $lon = $h['longitude'] ?? null;
        if (!is_array($h) || $name === '' || !is_numeric($lat) || !is_numeric($lon) || abs($lat) > 90 || abs($lon) > 180) continue;
        $site = is_string($h['website'] ?? null) && preg_match('#^https?://[^\s<>"]{3,200}$#', $h['website']) ? $h['website'] : '';
        $source = is_string($h['source'] ?? null) && preg_match('#^https://www\.openstreetmap\.org/(node|way|relation)/\d+$#', $h['source']) ? $h['source'] : '';
        $picks[] = [
            'name' => $name,
            'kind' => in_array($h['kind'] ?? '', ['Hotel', 'Hostel', 'Guest house', 'Motel'], true) ? $h['kind'] : 'Hotel',
            'stars' => is_int($h['stars'] ?? null) && $h['stars'] >= 1 && $h['stars'] <= 5 ? $h['stars'] : null,
            'latitude' => (float)$lat,
            'longitude' => (float)$lon,
            'website' => $site,
            'source' => $source,
            'walk_minutes' => is_int($h['walk_minutes'] ?? null) && $h['walk_minutes'] > 0 && $h['walk_minutes'] < 600 ? $h['walk_minutes'] : null,
            'matches' => ($h['matches'] ?? false) === true,
            'price' => clean_hotel_price($h['price'] ?? null),
        ];
    }
    return [
        'tier' => $tier,
        'tier_label' => ['budget' => 'Budget', 'mid' => 'Mid-range', 'comfort' => 'Comfort'][$tier],
        'about' => $clean($result['about'] ?? '', 80),
        'daily_eur' => is_int($result['daily_eur'] ?? null) && $result['daily_eur'] >= 0 ? $result['daily_eur'] : null,
        'daily_usd' => is_int($result['daily_usd'] ?? null) && $result['daily_usd'] >= 0 ? $result['daily_usd'] : null,
        'picks' => $picks,
        'stay_price' => clean_hotel_price($result['stay_price'] ?? null),
    ];
}


/** Everyday needs close to where the traveller is now (OpenStreetMap). The location is
 * passed through for this one search and never stored or logged. */
function nearby_places(array $body): array
{
    rate_limit('nearby:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 30, 600);
    $lat = $body['latitude'] ?? null;
    $lon = $body['longitude'] ?? null;
    $kinds = ['cafe', 'restaurant', 'pharmacy', 'toilets', 'atm', 'supermarket'];
    $kind = in_array($body['kind'] ?? '', $kinds, true) ? $body['kind'] : null;
    $date = is_string($body['date'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $body['date']) ? $body['date'] : null;
    $minute = $body['minute'] ?? null;
    if (!is_numeric($lat) || !is_numeric($lon) || abs($lat) > 90 || abs($lon) > 180 || $kind === null || $date === null || !is_int($minute) || $minute < 0 || $minute > 1439) {
        throw new HttpError(422, 'Choose what you are looking for.');
    }
    $result = planning_service('/v1/nearby', ['latitude' => round((float)$lat, 5), 'longitude' => round((float)$lon, 5), 'kind' => $kind, 'date' => $date, 'minute' => $minute]);
    $clean = fn($v, $n) => is_string($v) ? mb_substr(preg_replace('/[\x00-\x1F<>]/u', '', $v), 0, $n) : '';
    $places = [];
    foreach (array_slice(is_array($result['places'] ?? null) ? $result['places'] : [], 0, 6) as $p) {
        if (!is_array($p) || !is_numeric($p['latitude'] ?? null) || !is_numeric($p['longitude'] ?? null)) continue;
        $name = $clean($p['name'] ?? null, 120);
        if ($name === '') continue;
        $places[] = [
            'name' => $name,
            'latitude' => (float)$p['latitude'],
            'longitude' => (float)$p['longitude'],
            'distance_m' => is_int($p['distance_m'] ?? null) && $p['distance_m'] >= 0 && $p['distance_m'] < 5000 ? $p['distance_m'] : null,
            'walk_minutes' => is_int($p['walk_minutes'] ?? null) && $p['walk_minutes'] > 0 && $p['walk_minutes'] < 120 ? $p['walk_minutes'] : null,
            'open_now' => is_bool($p['open_now'] ?? null) ? $p['open_now'] : null,
            'hours' => $clean($p['hours'] ?? null, 120) ?: null,
            'source' => is_string($p['source'] ?? null) && preg_match('#^https://www\.openstreetmap\.org/(node|way|relation)/\d+$#', $p['source']) ? $p['source'] : null,
        ];
    }
    return ['places' => $places, 'source' => 'OpenStreetMap'];
}

/** Taxi, bus/train and flight options from where the traveller starts to the trip. */
/** Real fares as Google Flights showed them: numbers, codes and short names only. */
function clean_fares($f): ?array
{
    if (!is_array($f) || !is_array($f['offers'] ?? null)) return null;
    $text = fn($v, $n) => is_string($v) ? mb_substr(preg_replace('/[\x00-\x1F<>]/u', '', $v), 0, $n) : '';
    $codes = fn($list, $n) => array_values(array_filter(array_slice(is_array($list) ? $list : [], 0, $n), fn($c) => is_string($c) && preg_match('/^[A-Z0-9]{2,3}(?: ?[0-9]{1,5})?$/', $c)));
    $offers = [];
    foreach (array_slice($f['offers'], 0, 3) as $o) {
        if (!is_array($o) || !is_string($o['price'] ?? null) || !preg_match('/^[0-9]{1,6}\.[0-9]{2}$/', $o['price']) || ($o['currency'] ?? '') !== 'USD') continue;
        $clock = fn($v) => is_string($v) && preg_match('/^[0-9]{1,2}:[0-9]{2}$/', $v) ? $v : '';
        $offers[] = [
            'price' => $o['price'], 'currency' => 'USD',
            'airlines' => array_values(array_map(fn($a) => $text($a, 60), array_filter(array_slice(is_array($o['airlines'] ?? null) ? $o['airlines'] : [], 0, 3), 'is_string'))),
            'stops' => is_int($o['stops'] ?? null) && $o['stops'] >= 0 && $o['stops'] < 6 ? $o['stops'] : 0,
            'via' => $codes($o['via'] ?? null, 3),
            'minutes' => is_int($o['minutes'] ?? null) && $o['minutes'] > 0 && $o['minutes'] < 6000 ? $o['minutes'] : 0,
            'depart' => $clock($o['depart'] ?? null), 'arrive' => $clock($o['arrive'] ?? null),
            'arrive_day' => is_string($o['arrive_day'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $o['arrive_day']) ? $o['arrive_day'] : '',
            'from' => preg_match('/^[A-Z]{3}$/', $o['from'] ?? '') ? $o['from'] : '',
            'to' => preg_match('/^[A-Z]{3}$/', $o['to'] ?? '') ? $o['to'] : '',
            'flights' => $codes($o['flights'] ?? null, 4),
        ];
    }
    if (!$offers) return null;
    $link = $f['link'] ?? '';
    return [
        'offers' => $offers,
        'round_trip' => ($f['round_trip'] ?? false) === true,
        'link' => is_string($link) && preg_match('#^https://www\.google\.com/travel/flights\?[^\s<>"]{1,1500}$#', $link) ? $link : '',
        'checked' => is_string($f['checked'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $f['checked']) ? $f['checked'] : '',
        'source' => 'Google Flights',
    ];
}

/** A hotel's real price for the trip's nights, as Google Hotels showed it. */
/** Hotels in the trip's city from Google Hotels, filtered by class and price, each with its
 * real price for the trip's nights. Every field is checked before it reaches the page. */
function trip_hotel_browse(PDO $pdo, array $body): array
{
    rate_limit('hotels-browse:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 20, 600);
    $plan = validate_plan($pdo, $body['plan'] ?? null);
    $city = $body['city'] ?? 0;
    if (!is_int($city) || $city < 0 || $city > count($plan['planning']['preferences']['cities'] ?? [])) throw new HttpError(422, 'Choose a city of this trip.');
    $stars = $body['stars'] ?? null;
    if ($stars !== null && (!is_int($stars) || $stars < 2 || $stars > 5)) throw new HttpError(422, 'Choose 2 to 5 stars, or any.');
    $sort = $body['sort'] ?? 'best';
    if (!in_array($sort, ['best', 'price', 'rating'], true)) throw new HttpError(422, 'Choose how to sort the hotels.');
    $max = $body['max_price'] ?? null;
    if ($max !== null && (!is_int($max) || $max < 20 || $max > 5000)) throw new HttpError(422, 'Enter a nightly price between 20 and 5000.');
    $result = planning_service('/v1/hotels/browse', ['plan' => $plan, 'city' => $city, 'stars' => $stars, 'sort' => $sort, 'max_price' => $max]);
    $clean = fn($v, $n) => is_string($v) ? mb_substr(preg_replace('/[\x00-\x1F<>]/u', '', $v), 0, $n) : '';
    $money = fn($v) => is_string($v) && preg_match('/^[0-9]{1,7}\.[0-9]{2}$/', $v);
    $hotels = [];
    foreach (array_slice(is_array($result['hotels'] ?? null) ? $result['hotels'] : [], 0, 12) as $h) {
        if (!is_array($h)) continue;
        $name = $clean($h['name'] ?? null, 120);
        $lat = $h['latitude'] ?? null;
        $lon = $h['longitude'] ?? null;
        if ($name === '' || !is_numeric($lat) || !is_numeric($lon) || abs($lat) > 90 || abs($lon) > 180 || !$money($h['per_night'] ?? null) || !$money($h['total'] ?? null)) continue;
        $photo = is_string($h['photo'] ?? null) && preg_match('#^https://[a-z0-9.-]+\.(googleusercontent|gstatic|ggpht)\.com/[^\s<>"]{1,900}$#', $h['photo']) ? $h['photo'] : '';
        $site = is_string($h['website'] ?? null) && preg_match('#^https?://[^\s<>"]{3,400}$#', $h['website']) ? $h['website'] : '';
        $rating = is_numeric($h['rating'] ?? null) && $h['rating'] >= 1 && $h['rating'] <= 5 ? round((float)$h['rating'], 1) : null;
        $hotels[] = [
            'name' => $name,
            'latitude' => (float)$lat,
            'longitude' => (float)$lon,
            'per_night' => $h['per_night'],
            'total' => $h['total'],
            'currency' => 'USD',
            'stars' => is_int($h['stars'] ?? null) && $h['stars'] >= 1 && $h['stars'] <= 5 ? $h['stars'] : null,
            'rating' => $rating,
            'reviews' => is_int($h['reviews'] ?? null) && $h['reviews'] >= 0 ? $h['reviews'] : null,
            'photo' => $photo,
            'website' => $site,
            'walk_minutes' => is_int($h['walk_minutes'] ?? null) && $h['walk_minutes'] > 0 && $h['walk_minutes'] < 600 ? $h['walk_minutes'] : null,
        ];
    }
    $link = $result['link'] ?? '';
    return [
        'hotels' => $hotels,
        'nights' => is_int($result['nights'] ?? null) && $result['nights'] >= 1 && $result['nights'] <= 60 ? $result['nights'] : 1,
        'link' => is_string($link) && preg_match('#^https://www\.google\.com/travel/search\?[^\s<>"]{1,1500}$#', $link) ? $link : '',
        'checked' => is_string($result['checked'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $result['checked']) ? $result['checked'] : '',
        'source' => 'Google Hotels',
    ];
}

function clean_hotel_price($p): ?array
{
    if (!is_array($p)) return null;
    $money = fn($v) => is_string($v) && preg_match('/^[0-9]{1,7}\.[0-9]{2}$/', $v);
    if (!$money($p['per_night'] ?? null) || !$money($p['total'] ?? null) || !is_int($p['nights'] ?? null) || $p['nights'] < 1 || $p['nights'] > 60 || ($p['currency'] ?? '') !== 'USD') return null;
    $link = $p['link'] ?? '';
    return [
        'per_night' => $p['per_night'], 'total' => $p['total'], 'nights' => $p['nights'], 'currency' => 'USD',
        'name' => is_string($p['name'] ?? null) ? mb_substr(preg_replace('/[\x00-\x1F<>]/u', '', $p['name']), 0, 120) : '',
        'link' => is_string($link) && preg_match('#^https://www\.google\.com/travel/search\?[^\s<>"]{1,1500}$#', $link) ? $link : '',
        'checked' => is_string($p['checked'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $p['checked']) ? $p['checked'] : '',
        'source' => 'Google Hotels',
    ];
}

function trip_getting_there(PDO $pdo, array $body): array
{
    rate_limit('getting-there:' . ($_SERVER['REMOTE_ADDR'] ?? ''), (int)config('PLANNING_LIMIT', '20'), 600);
    $origin = is_string($body['origin'] ?? null) ? trim($body['origin']) : '';
    if (mb_strlen($origin) < 2 || mb_strlen($origin) > 150 || preg_match('/[\x00-\x1F<>]/u', $origin)) throw new HttpError(422, 'Type the city you are travelling from.', ['origin' => 'Type the city you are travelling from.']);
    $plan = validate_plan($pdo, $body['plan'] ?? null);
    $result = planning_service('/v1/getting-there', ['origin' => $origin, 'plan' => $plan]);
    $clean = fn($v, $n) => is_string($v) ? mb_substr(preg_replace('/[\x00-\x1F<>]/u', '', $v), 0, $n) : '';
    $link = fn($v, $host) => is_string($v) && preg_match('#^https://' . $host . '(?:[/?][^\s<>"]{0,400})?$#', $v) ? $v : '';
    $cleanOptions = function ($list) use ($clean, $link): array {
    $options = [];
    foreach (array_slice(is_array($list) ? $list : [], 0, 4) as $o) {
        if (!is_array($o) || !in_array($o['mode'] ?? '', ['taxi', 'bus_train', 'flight'], true)) continue;
        $price = null;
        if (is_array($o['price'] ?? null)) {
            $p = $o['price'];
            if (is_int($p['low'] ?? null) && is_int($p['high'] ?? null) && $p['low'] >= 0 && $p['high'] >= $p['low'] && $p['high'] < 100000 && preg_match('/^[A-Z]{3}$/', $p['currency'] ?? '')) {
                $price = ['low' => $p['low'], 'high' => $p['high'], 'currency' => $p['currency'], 'basis' => $clean($p['basis'] ?? '', 200)];
            }
        }
        $options[] = [
            'mode' => $o['mode'],
            'fares' => $o['mode'] === 'flight' ? clean_fares($o['fares'] ?? null) : null,
            'title' => $clean($o['title'] ?? '', 120),
            'airports' => $clean($o['airports'] ?? '', 40),
            'minutes' => is_int($o['minutes'] ?? null) && $o['minutes'] > 0 && $o['minutes'] < 6000 ? $o['minutes'] : null,
            'price' => $price,
            'link' => $link($o['link'] ?? null, '(?:www\.google\.com/travel/flights|www\.rome2rio\.com/map)'),
            'link_label' => $clean($o['link_label'] ?? '', 60),
            'second_link' => $link($o['second_link'] ?? null, 'www\.skyscanner\.net/transport/flights'),
            'second_label' => $clean($o['second_label'] ?? '', 60),
        ];
    }
    return $options;
    };
    $options = $cleanOptions($result['options'] ?? null);
    $home = is_array($result['home'] ?? null) && is_string($result['home']['from'] ?? null)
        ? ['from' => $clean($result['home']['from'], 120), 'options' => $cleanOptions($result['home']['options'] ?? null)]
        : null;
    return [
        'home' => $home,
        'origin' => $clean($result['origin'] ?? '', 150),
        'distance_km' => is_int($result['distance_km'] ?? null) ? $result['distance_km'] : null,
        'same_country' => ($result['same_country'] ?? false) === true,
        'options' => $options,
        'message' => $clean($result['message'] ?? '', 200),
    ];
}


/** Booked arrival and return times reshape the first and last days only. */
function trip_journey(PDO $pdo, array $body): array
{
    rate_limit('journey:' . ($_SERVER['REMOTE_ADDR'] ?? ''), (int)config('PLANNING_LIMIT', '20'), 600);
    $plan = validate_plan($pdo, $body['plan'] ?? null);
    $journey = $body['journey'] ?? null;
    if (!$journey instanceof stdClass) throw new HttpError(422, 'Check your arrival and return times.');
    $journey = json_decode(json_encode($journey, JSON_THROW_ON_ERROR), true);
    $response = planning_service('/v1/journey', ['plan' => $plan, 'journey' => $journey]);
    $changed = validate_plan($pdo, json_decode(json_encode($response['plan'] ?? null, JSON_THROW_ON_ERROR)));
    $bad = new HttpError(503, 'The times could not be fitted. Your plan is unchanged.');
    if ($changed['id'] !== $plan['id'] || $changed['title'] !== $plan['title'] || $changed['details'] !== $plan['details'] || count($changed['days']) !== count($plan['days'])) throw $bad;
    $last = count($plan['days']) - 1;
    foreach ($plan['days'] as $i => $day) if ($i !== 0 && $i !== $last && $changed['days'][$i] !== $day) throw $bad;
    $removed = [];
    foreach (array_slice(is_array($response['removed'] ?? null) ? $response['removed'] : [], 0, 40) as $r) {
        if (is_array($r) && is_int($r['day'] ?? null) && is_string($r['title'] ?? null)) $removed[] = ['day' => $r['day'], 'title' => mb_substr($r['title'], 0, 150)];
    }
    return ['plan' => $changed, 'removed' => $removed];
}


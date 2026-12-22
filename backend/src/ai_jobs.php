<?php
declare(strict_types=1);

function start_ai_job(PDO $pdo, array $body): array
{
    rate_limit('ai-jobs:' . ($_SERVER['REMOTE_ADDR'] ?? ''), (int)config('PLANNING_LIMIT','20'), 600);
    $kind=$body['kind'] ?? null;
    $requestId=$body['request_id'] ?? null;
    if (!in_array($kind,['generate','edit'],true) || !is_string($requestId) || !preg_match('/^[a-f0-9-]{36}$/',$requestId)) throw new HttpError(422,'Send a valid AI request.');
    $owner=$_SESSION['user_id'] ?? null;
    $_SESSION['ai_namespace'] ??= bin2hex(random_bytes(24));
    foreach (($_SESSION['ai_jobs'] ?? []) as $key=>$job) if (time()-$job['created']>900) unset($_SESSION['ai_jobs'][$key]);
    if ($kind==='generate') {
        if (!($body['details'] ?? null) instanceof stdClass || !($body['preferences'] ?? null) instanceof stdClass) throw new HttpError(422,'Send your trip details and written preferences.');
        $details=validate_trip_details($pdo,(array)$body['details']);
        $preferences=(array)$body['preferences'];
        $preferences['focus']=array_column($details['interests'],'name');
        // Further cities come from the destinations table, never from the browser.
        if (isset($preferences['cities'])) { $cities = valid_cities($pdo, json_decode(json_encode($preferences['cities'], JSON_THROW_ON_ERROR), true), (int)$details['destination']['destination_id'], (int)($details['day_count'] ?? 0)); if ($cities) $preferences['cities'] = $cities; else unset($preferences['cities']); }
        $payload=['details'=>$details,'preferences'=>$preferences];
    } else {
        $plan=validate_plan($pdo,$body['plan'] ?? null);
        $day=$body['day_number'] ?? null;
        $message=$body['message'] ?? null;
        if (!is_int($day) || $day<1 || $day>count($plan['days']) || !is_string($message) || !trim($message) || mb_strlen($message)>500) throw new HttpError(422,'Choose a trip day and write a change of up to 500 characters.');
        // The last chat turns, so a follow-up is read as a reply. Plain text only, never stored.
        $history=[];
        foreach (array_slice(is_array($body['history'] ?? null) ? $body['history'] : [], -6) as $turn) {
            $role=is_array($turn) ? ($turn['role'] ?? null) : null;
            $text=is_array($turn) && is_string($turn['text'] ?? null) ? trim(preg_replace('/\s+/u',' ',$turn['text'])) : '';
            if (in_array($role,['you','planner'],true) && $text!=='') $history[]=['role'=>$role,'text'=>mb_substr($text,0,600)];
        }
        $payload=['plan'=>$plan,'day_number'=>$day,'message'=>trim($message),'history'=>$history];
    }
    $fingerprint=hash('sha256',json_encode([$kind,$payload],JSON_THROW_ON_ERROR));
    foreach (($_SESSION['ai_jobs'] ?? []) as $id=>$job) if ($job['request_id']===$requestId && $job['owner']===$owner) {
        if ($job['fingerprint']!==$fingerprint) throw new HttpError(409,'This request ID belongs to different answers.');
        try { planning_service('/v1/jobs/'.$id); return ['job_id'=>$id]; }
        catch (HttpError $error) { if ($error->status!==404) throw $error; unset($_SESSION['ai_jobs'][$id]); }
    }
    // Only unfinished jobs count: a finished build or edit must not block the next change.
    $running=array_filter($_SESSION['ai_jobs'] ?? [],fn($job)=>empty($job['finished']));
    if (count($running)>=8) throw new HttpError(429,'Several AI requests are already active in this session. Wait before starting another.');
    $key=hash('sha256',$_SESSION['ai_namespace'].':'.(string)$owner.':'.$requestId);
    $response=planning_service('/v1/jobs',['request_key'=>$key,'kind'=>$kind,'payload'=>$payload]);
    $id=$response['job_id'] ?? null;
    if (!is_string($id) || !preg_match('/^[a-f0-9]{48}$/',$id)) throw new HttpError(503,'The AI request could not be started. Your trip is unchanged.');
    $_SESSION['ai_jobs'][$id]=['request_id'=>$requestId,'owner'=>$owner,'kind'=>$kind,'created'=>time(),'fingerprint'=>$fingerprint,'original'=>$payload];
    return ['job_id'=>$id];
}

function owned_ai_job(string $id): array
{
    $job=$_SESSION['ai_jobs'][$id] ?? null;
    if (!preg_match('/^[a-f0-9]{48}$/',$id) || !$job || $job['owner']!==($_SESSION['user_id'] ?? null) || time()-$job['created']>900) throw new HttpError(404,'This AI request expired or belongs to a different session. Your answers are still available.');
    return $job;
}

function read_ai_job(PDO $pdo, string $id): array
{
    $job=owned_ai_job($id);
    $response=planning_service('/v1/jobs/'.$id);
    if (in_array($response['status'] ?? '',['succeeded','failed','cancelled'],true)) $_SESSION['ai_jobs'][$id]['finished']=true;
    if (($response['status'] ?? '')!=='succeeded') return $response;
    $result=$response['result'] ?? null;
    if (!is_array($result)) throw new HttpError(503,'No valid AI result was returned.');
    if ($job['kind']==='generate') {
        $plan=validate_plan($pdo,json_decode(json_encode($result['plan'] ?? null,JSON_THROW_ON_ERROR)));
        $expected=$job['original']['details']; $actual=$plan['details'];
        unset($expected['destination']['resolved_at'],$actual['destination']['resolved_at']);
        if ($actual!==$expected || ($plan['planning']['method'] ?? '')!=='ai') throw new HttpError(503,'The AI itinerary changed protected trip details. Your old trip is unchanged.');
        $result=['plan'=>$plan];
    } elseif (($result['kind'] ?? '')==='proposal') {
        $original=$job['original']['plan'];
        $changed=validate_plan($pdo,json_decode(json_encode($result['plan'] ?? null,JSON_THROW_ON_ERROR)));
        $day=$result['day_number'] ?? null;
        if (!is_int($day) || $day<1 || $day>count($original['days']) || $changed['id']!==$original['id']) throw new HttpError(503,'The AI change has invalid scope. Your itinerary is unchanged.');
        $expected=$original['details'];$actual=$changed['details'];
        // Only an explicit supported spending-target operation can change this field.
        unset($expected['budget_amount'],$actual['budget_amount'],$expected['destination']['resolved_at'],$actual['destination']['resolved_at']);
        if ($actual!==$expected) throw new HttpError(503,'The AI change modified protected trip details.');
        foreach ($original['days'] as $n=>$unchanged) if ($n!==$day-1 && $changed['days'][$n]!==$unchanged) throw new HttpError(503,'The AI change modified another day. Your itinerary is unchanged.');
        $result['plan']=$changed;
    } elseif (($result['kind'] ?? '')!=='clarification') throw new HttpError(503,'No usable change was returned.');
    $response['result']=$result;
    return $response;
}

function cancel_ai_job(array $body): array
{
    $id=$body['job_id'] ?? '';
    if ($id==='' && is_string($body['request_id'] ?? null)) foreach (($_SESSION['ai_jobs'] ?? []) as $candidate=>$job) if ($job['request_id']===$body['request_id'] && $job['owner']===($_SESSION['user_id'] ?? null)) { $id=$candidate; break; }
    if (!is_string($id)) throw new HttpError(422,'Choose the AI request to cancel.');
    owned_ai_job($id);
    return planning_service('/v1/jobs/'.$id.'/cancel',[]);
}

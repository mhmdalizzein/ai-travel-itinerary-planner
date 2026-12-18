<?php
declare(strict_types=1);

function plan_text(mixed $value, int $max, bool $required = true): string
{
    if (!is_string($value) || mb_strlen($value) > $max || ($required && trim($value) === '') || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', $value)) {
        throw new HttpError(422, 'Some trip details are invalid. Review your itinerary and try again.');
    }
    return $value;
}

function plan_key(mixed $value): string
{
    if (!is_string($value) || !preg_match('/\A[a-zA-Z0-9][a-zA-Z0-9_-]{0,149}\z/', $value)) {
        throw new HttpError(422, 'This trip could not be identified.');
    }
    return $value;
}

function plan_time(mixed $value): int
{
    if (!is_string($value) || !preg_match('/\A(?:[01][0-9]|2[0-3]):[0-5][0-9]\z/', $value)) {
        throw new HttpError(422, 'Check the activity times.');
    }
    return (int) substr($value, 0, 2) * 60 + (int) substr($value, 3, 2);
}

/**
 * Further cities of a multi-city trip, in order. Each is reloaded from the destinations table,
 * so the browser never chooses a city's coordinates or time zone. $dayTotal 0 skips the count.
 */
function valid_cities(PDO $pdo, mixed $cities, int $mainId, int $dayTotal): array
{
    if (!is_array($cities) || !array_is_list($cities) || count($cities) > 3) throw new HttpError(422, 'Check the cities on this trip.');
    $clean = []; $used = 0; $ids = [$mainId];
    $q = $pdo->prepare('SELECT destination_id,city_name,country_code,timezone_name,location_metadata FROM destinations WHERE destination_id=?');
    foreach ($cities as $c) {
        $id = is_array($c) ? ($c['destination']['destination_id'] ?? null) : null; $n = is_array($c) ? ($c['days'] ?? null) : null;
        if (!is_int($id) || in_array($id, $ids, true) || !is_int($n) || $n < 1 || $n > 29) throw new HttpError(422, 'Check the cities on this trip.');
        $q->execute([$id]);
        if (!($row = $q->fetch())) throw new HttpError(422, 'Check the cities on this trip.');
        $meta = $row['location_metadata'] ? json_decode($row['location_metadata'], true) : [];
        $city = ['destination' => ['destination_id'=>(int)$row['destination_id'], 'city_name'=>$row['city_name'], 'country_code'=>$row['country_code'], 'timezone_name'=>$row['timezone_name'], ...array_intersect_key(is_array($meta) ? $meta : [], array_flip(['latitude','longitude','country_name','region','geonames_id','source_url','resolved_at']))], 'days' => $n];
        if (isset($c['stay'])) $city['stay'] = valid_stay($c['stay']);
        $clean[] = $city; $used += $n; $ids[] = $id;
    }
    if ($dayTotal && $used >= $dayTotal) throw new HttpError(422, 'Leave at least one day for the first city.');
    return $clean;
}

function validate_plan(PDO $pdo, mixed $value): array
{
    if (!$value instanceof stdClass) throw new HttpError(422, 'Send a valid itinerary.');
    $p = json_decode(json_encode($value, JSON_THROW_ON_ERROR), true, 32, JSON_THROW_ON_ERROR);
    $p['id'] = plan_key($p['id'] ?? null);
    $p['title'] = trim(plan_text($p['title'] ?? null, 120));
    if (!in_array($p['source'] ?? '', ['manual', 'sample'], true)) throw new HttpError(422, 'Choose a valid trip type.');
    if (isset($p['planning'])) {
        $meta = $p['planning']; $prefs = $meta['preferences'] ?? [];
        if (!is_array($meta) || !in_array($meta['method'] ?? '', ['curated','discovery','ai'], true) || !in_array($meta['routes'] ?? '', ['estimated','checked'], true) || !is_array($prefs) || !in_array($prefs['pace'] ?? 0, [2,3], true) || !is_string($prefs['start'] ?? null) || !preg_match('/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/', $prefs['start']) || !in_array($prefs['walking'] ?? '', ['walk','short'], true)) throw new HttpError(422, 'Check the planning preferences.');
        foreach (['focus'=>['History','Art','Nature','Food','Walking','Architecture'], 'avoid'=>['Museums','Shopping','Hills and stairs','Busy landmarks']] as $field=>$allowed) {
            if (!is_array($prefs[$field] ?? null) || !array_is_list($prefs[$field]) || count($prefs[$field]) > count($allowed) || count(array_filter($prefs[$field], 'is_string')) !== count($prefs[$field]) || count(array_unique($prefs[$field])) !== count($prefs[$field]) || array_diff($prefs[$field], $allowed)) throw new HttpError(422, 'Check the planning choices.');
        }
        if (!$prefs['focus']) throw new HttpError(422, 'Choose an interest.');
        plan_text($prefs['exclude'] ?? '', 1000, false);
        foreach (['interests_text','day_style'] as $field) if (isset($prefs[$field])) plan_text($prefs[$field],1000,false);
        if (isset($prefs['origin'])) plan_text($prefs['origin'],150,false);
        if (isset($prefs['locks'])) {
            $locks = $prefs['locks'];
            if (!is_array($locks) || ($locks && array_is_list($locks)) || count($locks) > 200) throw new HttpError(422, 'Check your locked activities.');
            foreach ($locks as $id => $mode) { plan_key((string)$id); if (!in_array($mode, ['place','time'], true)) throw new HttpError(422, 'Check your locked activities.'); }
            // PHP writes an empty map as [], which is not a map elsewhere: leave it out instead.
            if ($locks) $prefs['locks'] = $locks; else unset($prefs['locks']);
        }
        if (isset($prefs['journey'])) {
            $j = $prefs['journey'];
            $time = fn($v) => $v === '' || (is_string($v) && preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $v));
            if (!is_array($j) || array_diff(array_keys($j), ['arrive','depart','by','airport','minutes','abroad']) || !preg_match('/^(?:[A-Z]{3})?$/', is_string($j['airport'] ?? '') ? ($j['airport'] ?? '') : '-') || !$time($j['arrive'] ?? '') || !$time($j['depart'] ?? '') || !in_array($j['by'] ?? 'flight', ['flight','ground'], true) || !is_int($j['minutes'] ?? 0) || ($j['minutes'] ?? 0) < 0 || ($j['minutes'] ?? 0) > 1440 || !is_bool($j['abroad'] ?? true)) throw new HttpError(422, 'Check your arrival and return times.');
            $prefs['journey'] = ['arrive'=>$j['arrive'] ?? '','depart'=>$j['depart'] ?? '','by'=>$j['by'] ?? 'flight','airport'=>$j['airport'] ?? '','minutes'=>$j['minutes'] ?? 0,'abroad'=>$j['abroad'] ?? true];
        }
        if (isset($prefs['resolved_exclusions'])) {
            if (!is_array($prefs['resolved_exclusions']) || !array_is_list($prefs['resolved_exclusions']) || count($prefs['resolved_exclusions'])>30) throw new HttpError(422,'Check the resolved exclusions.');
            foreach ($prefs['resolved_exclusions'] as $term) plan_text($term,100);
        }
        if (isset($prefs['stay'])) $prefs['stay'] = valid_stay($prefs['stay']);
        if (isset($prefs['cities'])) {
            $clean = valid_cities($pdo, $prefs['cities'], (int)($p['details']['destination']['destination_id'] ?? 0), is_array($p['days'] ?? null) ? count($p['days']) : 0);
            if ($clean) $prefs['cities'] = $clean; else unset($prefs['cities']);
        }
        $p['planning'] = ['method'=>$meta['method'],'routes'=>$meta['routes'],'preferences'=>array_intersect_key($prefs,array_flip(['focus','pace','start','walking','avoid','exclude','interests_text','day_style','resolved_exclusions','stay','origin','journey','locks','cities']))];
        if ($meta['routes'] === 'checked' && isset($meta['checkedAt'])) {
            $stamp = $meta['checkedAt'];
            if (!is_string($stamp) || !preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{3})?Z\z/', $stamp)) throw new HttpError(422, 'Check the route-check timestamp.');
            $format = str_contains($stamp, '.') ? 'Y-m-d\TH:i:s.v\Z' : 'Y-m-d\TH:i:s\Z';
            $checked = DateTimeImmutable::createFromFormat('!' . $format, $stamp, new DateTimeZone('UTC'));
            if (!$checked || $checked->format($format) !== $stamp) throw new HttpError(422, 'Check the route-check timestamp.');
            $p['planning']['checkedAt'] = $stamp;
        }

    }
    $d = $p['details'] ?? [];
    if (!is_array($d) || ($d['traveler_count'] ?? null) !== 1) throw new HttpError(422, 'Trips support one traveler.');
    $details = validate_trip_details($pdo, [
        'destination_id' => $d['destination']['destination_id'] ?? null,
        'start_date' => $d['start_date'] ?? null, 'end_date' => $d['end_date'] ?? null,
        'budget_amount' => $d['budget_amount'] ?? null, 'currency_code' => $d['currency_code'] ?? null,
        'interest_ids' => array_map(fn($i) => is_array($i) ? ($i['interest_id'] ?? null) : null, is_array($d['interests'] ?? null) ? $d['interests'] : []),
    ]);
    if (!is_array($p['days'] ?? null) || !array_is_list($p['days']) || count($p['days']) !== $details['day_count']) throw new HttpError(422, 'Each trip date needs its own day.');
    $start = trip_date($details['start_date']);
    $ids = [];
    $count = 0;
    foreach ($p['days'] as $index => &$day) {
        if (!is_array($day) || ($day['day_date'] ?? null) !== $start->modify("+$index days")->format('Y-m-d')) throw new HttpError(422, 'The itinerary dates do not match the trip.');
        plan_text($day['day_title'] ?? null, 120);
        if (!is_array($day['activities'] ?? null) || !array_is_list($day['activities']) || count($day['activities']) > 100) throw new HttpError(422, 'A day can contain up to 100 activities.');
        $previousEnd = null;
        foreach ($day['activities'] as $position => &$a) {
            if (!is_array($a) || ++$count > 500) throw new HttpError(422, 'A trip can contain up to 500 activities.');
            $key = plan_key($a['activity_id'] ?? null);
            if (isset($ids[$key])) throw new HttpError(422, 'Each activity needs a unique identifier.');
            $ids[$key] = true;
            plan_text($a['title'] ?? null, 150);
            plan_text($a['notes'] ?? null, 10000, false);
            $begin = plan_time($a['start_time'] ?? null);
            $end = plan_time($a['end_time'] ?? null);
            $travel = $a['travel_minutes_before'] ?? null;
            if ($travel !== null && (!is_int($travel) || $travel < 0 || $travel > 1440)) throw new HttpError(422, 'Check the travel times.');
            if ($end <= $begin || ($previousEnd !== null && $begin < $previousEnd + ($travel ?? 0))) throw new HttpError(422, 'Activities overlap or leave too little travel time.');
            $previousEnd = $end;
            if (($a['sequence_no'] ?? null) !== $position + 1 || !in_array($a['origin'] ?? '', ['user', 'ai'], true)) throw new HttpError(422, 'Check the activity order.');
            $place = $a['place'] ?? null;
            if ($place !== null) {
                if (!is_array($place)) throw new HttpError(422, 'Check the activity location.');
                plan_text($place['name'] ?? null, 150);
                $lat = $place['latitude'] ?? null; $lng = $place['longitude'] ?? null;
                if (!(($lat === null && $lng === null) || (is_numeric($lat) && is_numeric($lng) && is_finite((float)$lat) && is_finite((float)$lng) && abs((float)$lat) <= 90 && abs((float)$lng) <= 180))) throw new HttpError(422, 'Check the activity coordinates.');
            }
            if (!is_array($a['costs'] ?? null) || !array_is_list($a['costs']) || count($a['costs']) < 1 || count($a['costs']) > 3) throw new HttpError(422, 'Check the activity costs.');
            $categories = [];
            foreach ($a['costs'] as &$cost) {
                $category = $cost['category'] ?? '';
                if (!in_array($category, ['activity', 'food', 'local_travel'], true) || isset($categories[$category])) throw new HttpError(422, 'Choose each cost category once.');
                $categories[$category] = true;
                plan_text($cost['estimate_source'] ?? null, 100);
                $amount = $cost['estimated_amount'] ?? null;
                if ($amount !== null) {
                    $amount = budget_amount($amount);
                    if ($amount === null || (in_array($details['currency_code'],array_column(array_filter(supported_currencies(),fn($c)=>$c['minor_units']===0),'code'),true) && !str_ends_with($amount, '.00'))) throw new HttpError(422, 'Check the activity price estimates.');
                    $cost['estimated_amount'] = $amount;
                }
            }
            unset($cost);
        }
        unset($a);
        if (($p['planning']['method'] ?? '')==='ai' && $day['activities']) {
            $prefs=$p['planning']['preferences']; $main=0; $rest=false;
            foreach ($day['activities'] as $activity) {
                if (str_starts_with($activity['activity_id'],'frame-') && $activity['place']===null) { $rest=true; continue; } // meals, free time and the journey are downtime
                if (plan_time($activity['start_time'])<plan_time($prefs['start']) || plan_time($activity['end_time'])>1110) throw new HttpError(422,'AI activities must respect the requested start and an 18:30 finish.');
                if (str_starts_with($activity['activity_id'],'break-') && $activity['place']===null) $rest=true;
                else $main++;
            }
            if ($main>$prefs['pace'] || ($main && !$rest)) throw new HttpError(422,'AI days need downtime and no more than the chosen two or three main activities.');
        }
    }
    unset($day);
    $p['details'] = $details;
    return $p;
}

function read_plan(PDO $pdo, int $owner, string $key): array
{
    $q = $pdo->prepare('SELECT * FROM trips WHERE user_id = ? AND client_key = ?');
    $q->execute([$owner, $key]); $trip = $q->fetch();
    if (!$trip) throw new HttpError(404, 'This trip could not be found in your account.');
    $q = $pdo->prepare('SELECT interest_id FROM trip_interests WHERE trip_id = ? ORDER BY interest_id');
    $q->execute([$trip['trip_id']]);
    $details = validate_trip_details($pdo, ['destination_id' => (int)$trip['destination_id'], 'start_date' => $trip['start_date'], 'end_date' => $trip['end_date'], 'budget_amount' => $trip['budget_amount'], 'currency_code' => $trip['currency_code'], 'interest_ids' => array_map('intval', $q->fetchAll(PDO::FETCH_COLUMN))]);
    $q = $pdo->prepare('SELECT * FROM itinerary_days WHERE trip_id = ? ORDER BY day_date');
    $q->execute([$trip['trip_id']]); $days = [];
    foreach ($q->fetchAll() as $day) {
        $a = $pdo->prepare('SELECT a.*, p.name AS place_name, p.latitude, p.longitude FROM activities a LEFT JOIN places p ON p.place_id = a.place_id WHERE a.day_id = ? ORDER BY a.sequence_no');
        $a->execute([$day['day_id']]); $activities = [];
        foreach ($a->fetchAll() as $activity) {
            $c = $pdo->prepare('SELECT c.code AS category, ac.estimated_amount, ac.estimate_source FROM activity_costs ac JOIN cost_categories c ON c.category_id = ac.category_id WHERE ac.activity_id = ? ORDER BY ac.category_id');
            $c->execute([$activity['activity_id']]);
            $activities[] = ['activity_id' => $activity['client_key'], 'place_id' => $activity['place_id'] === null ? null : (int)$activity['place_id'], 'sequence_no' => (int)$activity['sequence_no'], 'title' => $activity['title'], 'start_time' => substr($activity['start_time'], 0, 5), 'end_time' => substr($activity['end_time'], 0, 5), 'travel_minutes_before' => $activity['travel_minutes_before'] === null ? null : (int)$activity['travel_minutes_before'], 'origin' => $activity['origin'], 'notes' => $activity['notes'] ?? '', 'place' => $activity['place_id'] === null ? null : ['name' => $activity['place_name'], 'latitude' => $activity['latitude'] === null ? null : (float)$activity['latitude'], 'longitude' => $activity['longitude'] === null ? null : (float)$activity['longitude']], 'costs' => $c->fetchAll()];
        }
        $days[] = ['day_date' => $day['day_date'], 'day_title' => $day['day_title'], 'activities' => $activities];
    }
    return ['id' => $key, 'title' => $trip['title'], 'source' => $trip['source'], 'version' => (int)$trip['version_no'], 'saved_at' => str_replace(' ', 'T', $trip['saved_at']) . 'Z', 'details' => $details, 'days' => $days, ...(!empty($trip['planning_preferences']) ? ['planning'=>json_decode($trip['planning_preferences'],true)] : [])];
}

function list_plans(PDO $pdo, int $owner): array
{
    $q = $pdo->prepare('SELECT client_key FROM trips WHERE user_id = ? ORDER BY saved_at DESC, trip_id DESC LIMIT 100');
    $q->execute([$owner]);
    return array_map(fn($key) => read_plan($pdo, $owner, $key), $q->fetchAll(PDO::FETCH_COLUMN));
}

function clear_plan_days(PDO $pdo, int $trip): void
{
    $q = $pdo->prepare('SELECT DISTINCT a.place_id FROM activities a JOIN itinerary_days d ON d.day_id = a.day_id WHERE d.trip_id = ? AND a.place_id IS NOT NULL');
    $q->execute([$trip]); $places = $q->fetchAll(PDO::FETCH_COLUMN);
    $pdo->prepare('DELETE FROM itinerary_days WHERE trip_id = ?')->execute([$trip]);
    foreach ($places as $place) $pdo->prepare('DELETE FROM places WHERE place_id = ? AND NOT EXISTS (SELECT 1 FROM activities WHERE place_id = ?)')->execute([$place, $place]);
}

function save_plan(PDO $pdo, int $owner, array $body): array
{
    $plan = validate_plan($pdo, $body['plan'] ?? null); $d = $plan['details'];
    $expected = $body['expected_version'] ?? null;
    if ($expected !== null && (!is_int($expected) || $expected < 1)) throw new HttpError(422, 'The saved trip version is invalid.');
    $pdo->beginTransaction();
    try {
        $q = $pdo->prepare('SELECT trip_id, version_no FROM trips WHERE user_id = ? AND client_key = ? FOR UPDATE');
        $q->execute([$owner, $plan['id']]); $existing = $q->fetch();
        $values = [$d['destination']['destination_id'], $plan['title'], $plan['source'], $d['start_date'], $d['end_date'], $d['budget_amount'], $d['currency_code'], isset($plan['planning']) ? json_encode($plan['planning'], JSON_THROW_ON_ERROR) : null];
        if ($existing) {
            if ($expected !== (int)$existing['version_no']) throw new HttpError(409, 'This trip was updated in another session. Open its latest version or save a new copy.');
            $trip = (int)$existing['trip_id'];
            $pdo->prepare('UPDATE trips SET destination_id=?, title=?, source=?, start_date=?, end_date=?, budget_amount=?, currency_code=?, planning_preferences=?, version_no=version_no+1, saved_at=UTC_TIMESTAMP() WHERE trip_id=? AND user_id=?')->execute([...$values, $trip, $owner]);
            clear_plan_days($pdo, $trip);
            $pdo->prepare('DELETE FROM trip_interests WHERE trip_id = ?')->execute([$trip]);
        } else {
            if ($expected !== null) throw new HttpError(404, 'This trip could not be found in your account.');
            $q = $pdo->prepare('SELECT COUNT(*) FROM trips WHERE user_id = ?'); $q->execute([$owner]);
            if ((int)$q->fetchColumn() >= 100) throw new HttpError(422, 'Your account has reached 100 saved trips. Delete an older trip before saving another.');
            $pdo->prepare('INSERT INTO trips (destination_id,title,source,start_date,end_date,budget_amount,currency_code,planning_preferences,user_id,client_key) VALUES (?,?,?,?,?,?,?,?,?,?)')->execute([...$values, $owner, $plan['id']]);
            $trip = (int)$pdo->lastInsertId();
        }
        foreach ($d['interests'] as $interest) $pdo->prepare('INSERT INTO trip_interests (trip_id,interest_id) VALUES (?,?)')->execute([$trip, $interest['interest_id']]);
        $categories = ['activity' => 1, 'food' => 2, 'local_travel' => 3];
        foreach ($plan['days'] as $day) {
            $pdo->prepare('INSERT INTO itinerary_days (trip_id,day_date,day_title) VALUES (?,?,?)')->execute([$trip, $day['day_date'], $day['day_title']]);
            $dayId = (int)$pdo->lastInsertId();
            foreach ($day['activities'] as $a) {
                $place = null;
                if ($a['place'] !== null) {
                    $p = $a['place'];
                    $pdo->prepare('INSERT INTO places (destination_id,name,latitude,longitude) VALUES (?,?,?,?)')->execute([$d['destination']['destination_id'], $p['name'], $p['latitude'], $p['longitude']]);
                    $place = (int)$pdo->lastInsertId();
                }
                $pdo->prepare('INSERT INTO activities (day_id,client_key,place_id,sequence_no,title,start_time,end_time,travel_minutes_before,origin,notes) VALUES (?,?,?,?,?,?,?,?,?,?)')->execute([$dayId, $a['activity_id'], $place, $a['sequence_no'], $a['title'], $a['start_time'], $a['end_time'], $a['travel_minutes_before'], $a['origin'], $a['notes']]);
                $activity = (int)$pdo->lastInsertId();
                foreach ($a['costs'] as $cost) $pdo->prepare('INSERT INTO activity_costs (activity_id,category_id,estimated_amount,estimate_source,estimated_at) VALUES (?,?,?,?,UTC_TIMESTAMP())')->execute([$activity, $categories[$cost['category']], $cost['estimated_amount'], $cost['estimate_source']]);
            }
        }
        $result = read_plan($pdo, $owner, $plan['id']);
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($e instanceof PDOException && ($e->errorInfo[1] ?? 0) === 1062) throw new HttpError(409, 'This trip was saved by another session. Refresh My trips before trying again.');
        throw $e;
    }
}

function delete_plan(PDO $pdo, int $owner, array $body): void
{
    $key = plan_key($body['id'] ?? null); $version = $body['version'] ?? null;
    $pdo->beginTransaction();
    try {
        $q = $pdo->prepare('SELECT trip_id, version_no FROM trips WHERE user_id=? AND client_key=? FOR UPDATE');
        $q->execute([$owner, $key]); $trip = $q->fetch();
        if (!$trip) throw new HttpError(404, 'This trip could not be found in your account.');
        if ($version !== (int)$trip['version_no']) throw new HttpError(409, 'This trip changed in another session. Refresh before deleting it.');
        clear_plan_days($pdo, (int)$trip['trip_id']);
        $pdo->prepare('DELETE FROM trips WHERE trip_id=? AND user_id=?')->execute([$trip['trip_id'], $owner]);
        $pdo->commit();
    } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
}

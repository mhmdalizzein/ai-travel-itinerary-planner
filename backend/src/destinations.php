<?php
declare(strict_types=1);

function resolve_destination(PDO $pdo, array $body): array
{
    rate_limit('destinations:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 30, 600);
    $query = $body['query'] ?? null;
    if (!is_string($query) || mb_strlen(trim($query)) < 2 || mb_strlen($query) > 150) throw new HttpError(422, 'Write a city and country, such as Granada, Spain.');
    // All coordinates/time zones come from the authenticated provider service, never the browser.
    $response = planning_service('/v1/destinations/resolve', ['query'=>trim($query)]);
    $d = $response['destination'] ?? null;
    if (!is_array($d) || !is_string($d['city_name'] ?? null) || mb_strlen($d['city_name'])>100 || !preg_match('/^[A-Z]{2}$/', $d['country_code'] ?? '') || !in_array($d['timezone_name'] ?? '', DateTimeZone::listIdentifiers(),true) || !is_numeric($d['latitude'] ?? null) || abs((float)$d['latitude'])>90 || !is_numeric($d['longitude'] ?? null) || abs((float)$d['longitude'])>180 || !is_int($d['geonames_id'] ?? null)) throw new HttpError(503, 'The destination could not be verified.');
    $meta = array_intersect_key($d,array_flip(['latitude','longitude','country_name','region','geonames_id','source_url','resolved_at']));
    $existing = $pdo->prepare('SELECT destination_id,location_metadata FROM destinations WHERE city_name=? AND country_code=?');
    $existing->execute([$d['city_name'],$d['country_code']]);
    if ($row=$existing->fetch()) {
        $previous = $row['location_metadata'] ? json_decode($row['location_metadata'],true) : [];
        if (isset($previous['geonames_id']) && $previous['geonames_id'] !== $d['geonames_id']) $d['city_name'] = mb_substr($d['city_name'].', '.($d['region'] ?? $d['geonames_id']),0,100);
    }
    $q = $pdo->prepare('INSERT INTO destinations (city_name,country_code,timezone_name,location_metadata) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE location_metadata=VALUES(location_metadata)');
    $q->execute([$d['city_name'],$d['country_code'],$d['timezone_name'],json_encode($meta,JSON_THROW_ON_ERROR)]);
    $q = $pdo->prepare('SELECT destination_id,city_name,country_code,timezone_name,location_metadata FROM destinations WHERE city_name=? AND country_code=?');
    $q->execute([$d['city_name'],$d['country_code']]);
    if ($city = $q->fetch()) {
        $city['destination_id'] = (int)$city['destination_id'];
        $stored = json_decode($city['location_metadata'],true,32,JSON_THROW_ON_ERROR);
        unset($city['location_metadata']);
        return ['destination'=>[...$city,...$stored]];
    }
    throw new HttpError(503, 'The destination could not be opened. Try again.');
}

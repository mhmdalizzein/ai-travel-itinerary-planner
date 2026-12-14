<?php
declare(strict_types=1);

const MAX_TRIP_DAYS = 30;

function supported_currencies(): array
{
    static $currencies = null;
    return $currencies ??= json_decode(file_get_contents(dirname(__DIR__,2).'/database/currencies.json'),true,32,JSON_THROW_ON_ERROR);
}

function trip_catalog(PDO $pdo): array
{
    $destinations = $pdo->query('SELECT destination_id, city_name, country_code, timezone_name, location_metadata FROM destinations ORDER BY city_name, country_code LIMIT 100')->fetchAll();
    foreach ($destinations as &$destination) {
        $destination['destination_id'] = (int) $destination['destination_id'];
        $meta = $destination['location_metadata'] ? json_decode($destination['location_metadata'], true) : [];
        unset($destination['location_metadata']);
        if ($meta) $destination = [...$destination, ...$meta];
    }
    unset($destination);
    $interests = $pdo->query('SELECT interest_id, name FROM interests ORDER BY name')->fetchAll();
    foreach ($interests as &$interest) {
        $interest['interest_id'] = (int) $interest['interest_id'];
    }
    unset($interest);
    return [
        'destinations' => $destinations,
        'interests' => $interests,
        'currencies' => supported_currencies(),
        'rules' => ['max_days' => MAX_TRIP_DAYS, 'max_budget' => '99999999.99'],
    ];
}

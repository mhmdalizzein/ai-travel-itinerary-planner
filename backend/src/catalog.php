<?php
declare(strict_types=1);

const MAX_TRIP_DAYS = 30;

function supported_currencies(): array
{
    return [
        ['code' => 'EUR', 'name' => 'Euro', 'minor_units' => 2],
        ['code' => 'USD', 'name' => 'US dollar', 'minor_units' => 2],
        ['code' => 'GBP', 'name' => 'Pound sterling', 'minor_units' => 2],
        ['code' => 'LBP', 'name' => 'Lebanese pound', 'minor_units' => 2],
        ['code' => 'TRY', 'name' => 'Turkish lira', 'minor_units' => 2],
        ['code' => 'JPY', 'name' => 'Japanese yen', 'minor_units' => 0],
    ];
}

function trip_catalog(PDO $pdo): array
{
    $destinations = $pdo->query('SELECT destination_id, city_name, country_code, timezone_name FROM destinations ORDER BY city_name, country_code')->fetchAll();
    foreach ($destinations as &$destination) {
        $destination['destination_id'] = (int) $destination['destination_id'];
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

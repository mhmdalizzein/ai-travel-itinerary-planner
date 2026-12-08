<?php
declare(strict_types=1);

function seed_trip_catalog(PDO $pdo): void
{
    $catalog = require dirname(__DIR__, 2) . '/database/catalog.php';
    $pdo->beginTransaction();
    try {
        // Existing rows and identifiers are preserved, including local customizations.
        $city = $pdo->prepare('INSERT INTO destinations (city_name, country_code, timezone_name) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM destinations WHERE city_name = ? AND country_code = ?)');
        foreach ($catalog['destinations'] as [$name, $country, $timezone]) {
            $city->execute([$name, $country, $timezone, $name, $country]);
        }
        $interest = $pdo->prepare('INSERT INTO interests (name) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM interests WHERE name = ?)');
        foreach ($catalog['interests'] as $name) {
            $interest->execute([$name, $name]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) { $pdo->rollBack(); }
        throw $e;
    }
}

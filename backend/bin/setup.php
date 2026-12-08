<?php
declare(strict_types=1);
require dirname(__DIR__) . '/src/bootstrap.php';
require dirname(__DIR__) . '/src/seed_catalog.php';
if (PHP_SAPI !== 'cli') { exit(1); }
try {
    $pdo = database(false);
    $name = config('DB_NAME', 'travel_planner');
    $query = $pdo->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = ?');
    $query->execute([$name]);
    if ((int) $query->fetchColumn() !== 0) {
        throw new RuntimeException('This database already has tables. Nothing was changed. Choose a fresh DB_NAME.');
    }
    $pdo->exec("CREATE DATABASE IF NOT EXISTS `$name` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci");
    $pdo->exec("USE `$name`");
    $sql = file_get_contents(dirname(__DIR__, 2) . '/database/001_initial.sql');
    $sql = preg_replace('/^--.*$/m', '', $sql);
    foreach (explode(';', $sql) as $statement) {
        if (trim($statement) !== '') { $pdo->exec($statement); }
    }
    // Shared catalog values only. No fictional users or trips enter the app.
    $pdo->exec("INSERT INTO cost_categories VALUES (1, 'activity', 'Activities'), (2, 'food', 'Food'), (3, 'local_travel', 'Local travel')");
    seed_trip_catalog($pdo);
    echo "Created $name from the original ten-table ERD. No demo accounts were added.\n";
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage() . "\nIf initialization partially failed, inspect it and choose a fresh database name. This installer never drops data.\n");
    exit(1);
}

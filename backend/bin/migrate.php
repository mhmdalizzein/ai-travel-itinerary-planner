<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { exit(1); }
require dirname(__DIR__) . '/src/bootstrap.php';
try {
    $pdo = database();
    if (!$pdo->query("SHOW COLUMNS FROM destinations LIKE 'location_metadata'")->fetch()) {
        $pdo->exec('ALTER TABLE destinations ADD COLUMN location_metadata JSON NULL');
        echo "Added source-backed destination locations. Existing trips were preserved.\n";
    }
    if (!$pdo->query("SHOW COLUMNS FROM trips LIKE 'planning_preferences'")->fetch()) {
        $pdo->exec('ALTER TABLE trips ADD COLUMN planning_preferences JSON NULL');
        echo "Added planning preferences. Existing trips were preserved.\n";
    } else {
        echo "Database schema is current.\n";
    }
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . "\nRun this migration with an account that can ALTER the trips table.\n");
    exit(1);
}

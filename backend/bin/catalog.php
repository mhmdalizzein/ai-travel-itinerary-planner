<?php
declare(strict_types=1);
require dirname(__DIR__) . '/src/bootstrap.php';
require dirname(__DIR__) . '/src/seed_catalog.php';
if (PHP_SAPI !== 'cli') { exit(1); }
try {
    seed_trip_catalog(database());
    echo "Trip catalog is ready. Existing accounts, trips, and catalog entries were preserved.\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'Could not update the trip catalog: ' . $e->getMessage() . "\n");
    exit(1);
}

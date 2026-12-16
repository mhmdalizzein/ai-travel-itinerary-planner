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
    $changed = false;
    if (!$pdo->query("SHOW COLUMNS FROM trips LIKE 'planning_preferences'")->fetch()) {
        $pdo->exec('ALTER TABLE trips ADD COLUMN planning_preferences JSON NULL');
        echo "Added planning preferences. Existing trips were preserved.\n";
        $changed = true;
    }
    if (!$pdo->query("SHOW COLUMNS FROM users LIKE 'google_sub'")->fetch()) {
        $pdo->exec('ALTER TABLE users ADD COLUMN google_sub VARCHAR(64) NULL AFTER password_hash, ADD CONSTRAINT uq_users_google UNIQUE (google_sub)');
        echo "Added Google sign-in links. Existing accounts were preserved.\n";
        $changed = true;
    }
    if (!$pdo->query("SHOW COLUMNS FROM trips LIKE 'share_token_hash'")->fetch()) {
        $pdo->exec('ALTER TABLE trips ADD COLUMN share_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER client_key, ADD UNIQUE KEY uq_trip_share (share_token_hash)');
        echo "Added read-only trip links. Existing trips were preserved.\n";
        $changed = true;
    }
    if (!$pdo->query("SHOW COLUMNS FROM users LIKE 'reset_token_hash'")->fetch()) {
        $pdo->exec('ALTER TABLE users ADD COLUMN reset_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER google_sub, ADD COLUMN reset_expires_at DATETIME NULL AFTER reset_token_hash, ADD CONSTRAINT uq_users_reset UNIQUE (reset_token_hash)');
        echo "Added password reset links. Existing accounts were preserved.\n";
        $changed = true;
    }
    if (!$changed) echo "Database schema is current.\n";
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . "\nRun this migration with an account that can ALTER the trips table.\n");
    exit(1);
}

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
    if (!$pdo->query("SHOW COLUMNS FROM users LIKE 'email_verified_at'")->fetch()) {
        $pdo->exec('ALTER TABLE users ADD COLUMN email_verified_at DATETIME NULL AFTER reset_expires_at, ADD COLUMN verify_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER email_verified_at, ADD COLUMN verify_expires_at DATETIME NULL AFTER verify_token_hash, ADD CONSTRAINT uq_users_verify UNIQUE (verify_token_hash)');
        // Accounts made before confirmation existed count as confirmed.
        $pdo->exec('UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL');
        echo "Added email confirmation. Existing accounts were preserved and count as confirmed.\n";
        $changed = true;
    }
    if (!$pdo->query("SHOW TABLES LIKE 'stop_ratings'")->fetch()) {
        $pdo->exec("CREATE TABLE IF NOT EXISTS stop_ratings (     rating_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,     user_id INT UNSIGNED NOT NULL,     trip_id INT UNSIGNED NOT NULL,     activity_key VARCHAR(150) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,     place_name VARCHAR(150) NOT NULL,     latitude DECIMAL(9,6) NULL,     longitude DECIMAL(9,6) NULL,     source_url VARCHAR(300) NULL,     city_name VARCHAR(120) NOT NULL,     day_number SMALLINT UNSIGNED NOT NULL,     stop_number SMALLINT UNSIGNED NOT NULL,     duration_minutes SMALLINT UNSIGNED NOT NULL,     rating TINYINT NOT NULL,     reason VARCHAR(200) NULL,     created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,     updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,     CONSTRAINT uq_rating_stop UNIQUE (trip_id, activity_key),     CONSTRAINT fk_rating_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,     CONSTRAINT fk_rating_trip FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE,     CONSTRAINT ck_rating_value CHECK (rating IN (-1, 1)) ) ENGINE=InnoDB");
        echo "Added stop ratings. Existing trips were preserved.\n";
        $changed = true;
    }
    if (!$changed) echo "Database schema is current.\n";
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . "\nRun this migration with an account that can ALTER the trips table.\n");
    exit(1);
}

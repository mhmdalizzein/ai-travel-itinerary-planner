<?php
declare(strict_types=1);
/*
 * Writes the stop-rating dataset as CSV to standard output, for building and evaluating a
 * recommendation model offline. No names, emails or free-text reasons leave the database
 * unless --with-reasons is given; travellers are pseudonymised with a salt that is new for
 * every export, so files cannot be joined to accounts or to each other.
 *
 *   php backend/bin/export-ratings.php > ratings.csv
 */
if (PHP_SAPI !== 'cli') { exit(1); }
require dirname(__DIR__) . '/src/bootstrap.php';
$withReasons = in_array('--with-reasons', $argv, true);
$salt = random_bytes(32);
$out = fopen('php://output', 'wb');
$columns = ['traveller', 'trip', 'city', 'place', 'latitude', 'longitude', 'source', 'day_number', 'stop_number', 'duration_minutes', 'rating', 'rated_at'];
if ($withReasons) $columns[] = 'reason';
fputcsv($out, $columns, ',', '"', '');
$rows = database()->query('SELECT * FROM stop_ratings ORDER BY rating_id');
$count = 0;
foreach ($rows as $r) {
    $line = [
        substr(hash_hmac('sha256', 'user:' . $r['user_id'], $salt), 0, 16),
        substr(hash_hmac('sha256', 'trip:' . $r['trip_id'], $salt), 0, 16),
        $r['city_name'], $r['place_name'], $r['latitude'], $r['longitude'], $r['source_url'],
        $r['day_number'], $r['stop_number'], $r['duration_minutes'], $r['rating'], $r['updated_at'],
    ];
    if ($withReasons) $line[] = $r['reason'];
    // A leading = + - @ would run as a formula in a spreadsheet.
    $line = array_map(fn($v) => is_string($v) && preg_match('/^[=+\-@]/', $v) && !is_numeric($v) ? "'" . $v : $v, $line);
    fputcsv($out, $line, ',', '"', '');
    $count++;
}
fwrite(STDERR, "Exported $count ratings.\n");

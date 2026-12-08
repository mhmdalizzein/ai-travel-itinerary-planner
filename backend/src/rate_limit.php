<?php
declare(strict_types=1);

// Private files keep operational throttling separate from the ten domain tables.
// flock makes each counter update atomic across PHP workers on this host.
function rate_limit(string $bucket, int $limit, int $window): void
{
    $path = storage_path() . '/rate-limits';
    if (!is_dir($path) && !mkdir($path, 0700, true) && !is_dir($path)) {
        throw new RuntimeException('Cannot create rate limit storage.');
    }
    $handle = fopen($path . '/' . hash('sha256', $bucket) . '.json', 'c+');
    if (!$handle || !flock($handle, LOCK_EX)) {
        throw new RuntimeException('Cannot lock rate limit storage.');
    }
    try {
        $state = json_decode(stream_get_contents($handle), true);
        $now = time();
        if (!is_array($state) || ($state['expires'] ?? 0) <= $now) {
            $state = ['expires' => $now + $window, 'count' => 0];
        }
        if ($state['count'] >= $limit) {
            header('Retry-After: ' . max(1, $state['expires'] - $now));
            throw new HttpError(429, 'Too many attempts. Please wait a few minutes before trying again.');
        }
        $state['count']++;
        rewind($handle);
        ftruncate($handle, 0);
        if (fwrite($handle, json_encode($state, JSON_THROW_ON_ERROR)) === false) {
            throw new RuntimeException('Cannot write rate limit storage.');
        }
        fflush($handle);
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

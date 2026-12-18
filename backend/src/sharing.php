<?php
declare(strict_types=1);

/**
 * Read-only trip links. The link carries a random 256-bit token; only its SHA-256
 * hash is stored, so a database copy cannot be turned back into working links.
 * Creating a link again replaces the old one, and turning it off removes it.
 */

function share_trip(PDO $pdo, int $owner, array $body): array
{
    $key = plan_key($body['trip_id'] ?? null);
    $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    $q = $pdo->prepare('UPDATE trips SET share_token_hash = ? WHERE user_id = ? AND client_key = ?');
    $q->execute([hash('sha256', $token), $owner, $key]);
    if ($q->rowCount() !== 1) throw new HttpError(404, 'Save this trip to your account before sharing it.');
    return ['token' => $token, 'path' => '/shared/' . $token];
}

function unshare_trip(PDO $pdo, int $owner, array $body): array
{
    $key = plan_key($body['trip_id'] ?? null);
    $q = $pdo->prepare('UPDATE trips SET share_token_hash = NULL WHERE user_id = ? AND client_key = ?');
    $q->execute([$owner, $key]);
    $exists = $pdo->prepare('SELECT 1 FROM trips WHERE user_id = ? AND client_key = ?');
    $exists->execute([$owner, $key]);
    if (!$exists->fetch()) throw new HttpError(404, 'This trip could not be found in your account.');
    return ['message' => 'The link is turned off. Anyone who had it can no longer open this trip.'];
}

function shared_trip(PDO $pdo): array
{
    rate_limit('shared:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 120, 600);
    $token = $_GET['token'] ?? '';
    $missing = new HttpError(404, 'This link is not active. Ask the person who shared it for a new one.');
    if (!is_string($token) || !preg_match('/^[A-Za-z0-9_-]{43}$/', $token)) throw $missing;
    $q = $pdo->prepare('SELECT user_id, client_key FROM trips WHERE share_token_hash = ?');
    $q->execute([hash('sha256', $token)]);
    $row = $q->fetch();
    if (!$row) throw $missing;
    $plan = read_plan($pdo, (int)$row['user_id'], $row['client_key']);
    // Viewers see the itinerary, not the owner's private notes or where they sleep.
    if (isset($plan['planning']['preferences'])) {
        $plan['planning']['preferences'] = array_diff_key(
            $plan['planning']['preferences'],
            array_flip(['interests_text', 'day_style', 'exclude', 'resolved_exclusions', 'stay', 'origin', 'journey', 'locks'])
        ) + ['exclude' => ''];
        // The cities and their days stay; the hotel in each does not.
        foreach ($plan['planning']['preferences']['cities'] ?? [] as $i => $city) {
            unset($plan['planning']['preferences']['cities'][$i]['stay']);
        }
    }
    unset($plan['version'], $plan['saved_at']);
    return ['plan' => $plan];
}

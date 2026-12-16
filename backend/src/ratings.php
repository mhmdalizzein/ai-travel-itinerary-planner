<?php
declare(strict_types=1);

/*
 * Explicit stop ratings: a signed-in traveller marks a planned stop as a good or poor fit.
 * Ratings stay inside the account that owns the trip. They form a labelled dataset for a
 * future recommendation model; nothing is trained from them here.
 */

/** The saved stop a rating refers to, read from the owner's trip, never from the browser. */
function owned_stop(PDO $pdo, int $owner, string $tripKey, string $activityKey): array
{
    $q = $pdo->prepare(
        'SELECT t.trip_id, a.client_key, a.title, a.notes, a.start_time, a.end_time, a.sequence_no,
                p.name AS place_name, p.latitude, p.longitude, d.city_name,
                (SELECT COUNT(*) FROM itinerary_days e WHERE e.trip_id = t.trip_id AND e.day_date <= day.day_date) AS day_number
           FROM trips t
           JOIN destinations d ON d.destination_id = t.destination_id
           JOIN itinerary_days day ON day.trip_id = t.trip_id
           JOIN activities a ON a.day_id = day.day_id
           LEFT JOIN places p ON p.place_id = a.place_id
          WHERE t.user_id = ? AND t.client_key = ? AND a.client_key = ?'
    );
    $q->execute([$owner, $tripKey, $activityKey]);
    $stop = $q->fetch();
    if (!$stop) throw new HttpError(404, 'Save this trip to your account, then rate its stops.');
    if ($stop['place_name'] === null) throw new HttpError(422, 'Only planned places can be rated.');
    return $stop;
}

function rating_key(mixed $value): string
{
    if (!is_string($value) || !preg_match('/^[A-Za-z0-9._:-]{1,150}$/', $value)) {
        throw new HttpError(422, 'Choose a stop to rate.');
    }
    return $value;
}

function set_stop_rating(PDO $pdo, int $owner, array $body): array
{
    rate_limit('ratings:' . $owner, 300, 600);
    $tripKey = plan_key($body['trip_id'] ?? null);
    $activityKey = rating_key($body['activity_id'] ?? null);
    $rating = $body['rating'] ?? null;
    if (!in_array($rating, [1, -1, 0], true)) throw new HttpError(422, 'A rating is 1 (good fit), -1 (poor fit) or 0 to clear it.');
    $reason = $body['reason'] ?? '';
    if (!is_string($reason) || mb_strlen($reason) > 200 || preg_match('/[\x00-\x1F<>]/u', $reason)) {
        throw new HttpError(422, 'Keep the reason under 200 characters, as plain text.');
    }
    $stop = owned_stop($pdo, $owner, $tripKey, $activityKey);
    if ($rating === 0) {
        $pdo->prepare('DELETE FROM stop_ratings WHERE trip_id = ? AND activity_key = ? AND user_id = ?')
            ->execute([$stop['trip_id'], $activityKey, $owner]);
        return ['activity_id' => $activityKey, 'rating' => 0];
    }
    $source = preg_match('#Source: (https://[^\s<>"]{3,290})#', (string)$stop['notes'], $m) ? $m[1] : null;
    $minutes = (int)round((strtotime('1970-01-01 ' . $stop['end_time'] . ' UTC') - strtotime('1970-01-01 ' . $stop['start_time'] . ' UTC')) / 60);
    $pdo->prepare(
        'INSERT INTO stop_ratings (user_id, trip_id, activity_key, place_name, latitude, longitude, source_url, city_name, day_number, stop_number, duration_minutes, rating, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE place_name = VALUES(place_name), latitude = VALUES(latitude), longitude = VALUES(longitude),
           source_url = VALUES(source_url), day_number = VALUES(day_number), stop_number = VALUES(stop_number),
           duration_minutes = VALUES(duration_minutes), rating = VALUES(rating), reason = VALUES(reason)'
    )->execute([
        $owner, $stop['trip_id'], $activityKey, $stop['place_name'], $stop['latitude'], $stop['longitude'], $source,
        $stop['city_name'], (int)$stop['day_number'], (int)$stop['sequence_no'], max(1, $minutes), $rating, $reason === '' ? null : $reason,
    ]);
    return ['activity_id' => $activityKey, 'rating' => $rating, 'reason' => $reason];
}

function trip_ratings(PDO $pdo, int $owner): array
{
    $tripKey = plan_key($_GET['trip_id'] ?? null);
    $q = $pdo->prepare(
        'SELECT r.activity_key, r.rating, r.reason FROM stop_ratings r
           JOIN trips t ON t.trip_id = r.trip_id
          WHERE t.user_id = ? AND r.user_id = ? AND t.client_key = ?'
    );
    $q->execute([$owner, $owner, $tripKey]);
    $ratings = [];
    foreach ($q->fetchAll() as $row) {
        $ratings[$row['activity_key']] = ['rating' => (int)$row['rating'], 'reason' => $row['reason'] ?? ''];
    }
    return ['ratings' => (object)$ratings];
}

<?php
declare(strict_types=1);

function trip_date(mixed $value): ?DateTimeImmutable
{
    if (!is_string($value) || !preg_match('/\A[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}\z/', $value)) {
        return null;
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));
    return $date && $date->format('Y-m-d') === $value ? $date : null;
}

function budget_amount(mixed $value): ?string
{
    // Money stays decimal text across JSON and SQL; never use floating-point math.
    if (!is_string($value)) {
        return null;
    }
    $value = trim($value);
    if (!preg_match('/\A(?:[0-9]+(?:\.[0-9]{0,2})?|\.[0-9]{1,2})\z/', $value)) {
        return null;
    }
    [$whole, $fraction] = array_pad(explode('.', $value, 2), 2, '');
    $whole = ltrim($whole, '0');
    $whole = $whole === '' ? '0' : $whole;
    if (strlen($whole) > 8) {
        return null;
    }
    return $whole . '.' . str_pad($fraction, 2, '0');
}

function validate_trip_details(PDO $pdo, array $body): array
{
    $errors = [];
    $catalog = trip_catalog($pdo);
    $destination = null;
    if (is_int($body['destination_id'] ?? null)) {
        $q = $pdo->prepare('SELECT destination_id,city_name,country_code,timezone_name,location_metadata FROM destinations WHERE destination_id = ?');
        $q->execute([$body['destination_id']]);
        $row = $q->fetch();
        if ($row) {
            $row['destination_id'] = (int)$row['destination_id'];
            $meta = $row['location_metadata'] ? json_decode($row['location_metadata'],true) : [];
            unset($row['location_metadata']);
            $destination = [...$row,...$meta];
        }
    }
    if (!$destination) {
        $errors['destination_id'] = 'Write a destination and resolve its location first.';
    }
    $start = trip_date($body['start_date'] ?? null);
    $end = trip_date($body['end_date'] ?? null);
    if (!$start) { $errors['start_date'] = 'Enter a valid start date.'; }
    if (!$end) { $errors['end_date'] = 'Enter a valid end date.'; }
    $days = null;
    if ($start && $end) {
        if ($end < $start) {
            $errors['end_date'] = 'The end date must be on or after the start date.';
        } else {
            $days = (int) $start->diff($end)->days + 1;
            if ($days > MAX_TRIP_DAYS) {
                $errors['end_date'] = 'Choose a trip of ' . MAX_TRIP_DAYS . ' days or fewer.';
            }
        }
    }
    $currency = null;
    foreach ($catalog['currencies'] as $candidate) {
        if ($candidate['code'] === ($body['currency_code'] ?? null)) {
            $currency = $candidate;
            break;
        }
    }
    if (!$currency) { $errors['currency_code'] = 'Choose a supported currency.'; }
    $amount = budget_amount($body['budget_amount'] ?? null);
    if ($amount === null) {
        $errors['budget_amount'] = 'Enter an amount from 0 to 99,999,999.99, using up to two decimal places.';
    } elseif ($currency && $currency['minor_units'] === 0 && !str_ends_with($amount, '.00')) {
        $errors['budget_amount'] = 'Use a whole number for ' . $currency['code'] . '.';
    }
    $ids = $body['interest_ids'] ?? null;
    $selected = [];
    $validIds = array_column($catalog['interests'], 'interest_id');
    if (!is_array($ids) || !array_is_list($ids) || count($ids) < 1 || count($ids) > count($validIds)) {
        $errors['interest_ids'] = 'Choose at least one interest from the list.';
    } else {
        foreach ($ids as $id) {
            if (!is_int($id) || !in_array($id, $validIds, true) || in_array($id, $selected, true)) {
                $errors['interest_ids'] = 'Choose each interest once, using the available list.';
                break;
            }
            $selected[] = $id;
        }
    }
    if ($errors) {
        throw new HttpError(422, 'Please check the highlighted fields.', $errors);
    }
    return [
        'destination' => $destination,
        'start_date' => $start->format('Y-m-d'),
        'end_date' => $end->format('Y-m-d'),
        'day_count' => $days,
        'budget_amount' => $amount,
        'currency_code' => $currency['code'],
        'interests' => array_values(array_filter($catalog['interests'], fn(array $interest): bool => in_array($interest['interest_id'], $selected, true))),
        'traveler_count' => 1,
    ];
}

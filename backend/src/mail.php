<?php
declare(strict_types=1);

/**
 * Outgoing email. MAIL_TRANSPORT chooses how:
 *  - "log":    writes each message to storage/outbox (local development and tests)
 *  - "resend": sends through Resend's HTTPS API (free tier) with RESEND_API_KEY and MAIL_FROM
 *  - empty:    email is off, and features that need it are hidden
 */
function mail_available(): bool
{
    $transport = config('MAIL_TRANSPORT');
    return $transport === 'log'
        || ($transport === 'resend' && config('RESEND_API_KEY') !== '' && mail_sender_valid(config('MAIL_FROM')));
}

/** "no-reply@site.com" or "Itinerary <no-reply@site.com>", as Resend accepts both. */
function mail_sender_valid(string $from): bool
{
    $address = preg_match('/^[^<>]{1,60}<([^<>]+)>$/', trim($from), $m) ? $m[1] : trim($from);
    return filter_var($address, FILTER_VALIDATE_EMAIL) !== false;
}

function send_mail(string $to, string $subject, string $text): void
{
    if (!mail_available()) throw new HttpError(503, 'Email is not set up on this site.');
    if (config('MAIL_TRANSPORT') === 'log') {
        $dir = storage_path() . '/outbox';
        if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) throw new RuntimeException('Cannot create the outbox.');
        $file = $dir . '/' . date('Ymd-His') . '-' . bin2hex(random_bytes(4)) . '.json';
        file_put_contents($file, json_encode(['to' => $to, 'subject' => $subject, 'text' => $text], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT), LOCK_EX);
        @chmod($file, 0600);
        return;
    }
    $curl = curl_init('https://api.resend.com/emails');
    curl_setopt_array($curl, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . config('RESEND_API_KEY'), 'Content-Type: application/json'],
        CURLOPT_POSTFIELDS => json_encode(['from' => config('MAIL_FROM'), 'to' => [$to], 'subject' => $subject, 'text' => $text], JSON_THROW_ON_ERROR),
    ]);
    // PHP on Windows ships without trusted certificates; use the system's own store. (Set
    // on its own: unpacking an array with "..." renumbers these numeric option keys.)
    if (PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA')) {
        curl_setopt($curl, CURLOPT_SSL_OPTIONS, CURLSSLOPT_NATIVE_CA);
    }
    $result = curl_exec($curl);
    $status = (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    $failure = curl_error($curl);
    curl_close($curl);
    if ($result === false || $status < 200 || $status >= 300) {
        // The reason goes to the server log only (never the key or the message text).
        error_log('Resend email failed: ' . ($failure ?: "HTTP $status " . substr((string)$result, 0, 300)));
    }
    if ($result === false || $status < 200 || $status >= 300) throw new HttpError(503, 'The email could not be sent. Try again in a few minutes.');
}

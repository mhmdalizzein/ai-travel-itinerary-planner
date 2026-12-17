<?php
declare(strict_types=1);

/**
 * Confirming the email address of a new account. Like password resets, the link carries a
 * random 256-bit token; only its SHA-256 is stored, it works once, for 48 hours. Accounts
 * stay usable before confirming: the site only reminds the traveller.
 */
function send_verification(PDO $pdo, int $userId, string $email, string $name): void
{
    $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    $pdo->prepare('UPDATE users SET verify_token_hash = ?, verify_expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 48 HOUR) WHERE user_id = ? AND email_verified_at IS NULL')
        ->execute([hash('sha256', $token), $userId]);
    $link = rtrim(config('APP_ORIGIN'), '/') . '/verify-email#token=' . $token;
    send_mail($email, 'Confirm your Itinerary email', "Hi {$name},\n\nPlease confirm this is your email address. The link works once, for 48 hours:\n\n{$link}\n\nIf you didn't create an Itinerary account, you can ignore this email.\n");
}

/** After sign-up: send the link when email is set up. A failed send never blocks sign-up. */
function welcome_verification(PDO $pdo, array $user): void
{
    if (!mail_available()) return;
    try {
        send_verification($pdo, (int)$user['user_id'], $user['email'], $user['full_name']);
    } catch (Throwable $error) {
        error_log('Verification email not sent: ' . $error->getMessage());
    }
}

function resend_verification(PDO $pdo): array
{
    $user = require_user($pdo);
    if ($user['email_verified']) return ['message' => 'Your email is already confirmed.'];
    if (!mail_available()) throw new HttpError(503, 'Email is not set up on this site yet.');
    rate_limit('verify-send:' . $user['user_id'], 3, 3600);
    send_verification($pdo, $user['user_id'], $user['email'], $user['full_name']);
    return ['message' => "We sent a new link to {$user['email']}. It works for 48 hours."];
}

function verify_email(PDO $pdo, array $body): array
{
    rate_limit('verify-use:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 30, 3600);
    $token = field($body, 'token');
    $expired = new HttpError(410, 'This confirmation link has expired or was already used. Sign in and ask for a new one.');
    if (!preg_match('/^[A-Za-z0-9_-]{43}$/', $token)) throw $expired;
    $q = $pdo->prepare('SELECT user_id FROM users WHERE verify_token_hash = ? AND verify_expires_at > UTC_TIMESTAMP()');
    $q->execute([hash('sha256', $token)]);
    $id = $q->fetchColumn();
    if ($id === false) throw $expired;
    $pdo->prepare('UPDATE users SET email_verified_at = UTC_TIMESTAMP(), verify_token_hash = NULL, verify_expires_at = NULL WHERE user_id = ?')
        ->execute([$id]);
    return ['message' => 'Your email is confirmed. Thank you.'];
}

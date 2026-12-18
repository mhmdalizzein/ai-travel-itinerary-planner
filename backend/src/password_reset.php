<?php
declare(strict_types=1);

/**
 * Forgotten passwords. The link carries a random 256-bit token; only its SHA-256 is stored,
 * it works once, for 30 minutes, and the reply never reveals whether an account exists.
 */
const RESET_SENT = 'If there is an account for that email, we have sent a link to reset the password. It works for 30 minutes.';

function request_password_reset(PDO $pdo, array $body): array
{
    if (!mail_available()) throw new HttpError(503, 'Password reset by email is not available on this site yet.');
    $email = normalized_email($body);
    if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) throw new HttpError(422, 'Enter a valid email address.', ['email' => 'Enter a valid email address.']);
    rate_limit('reset-ip:' . ($_SERVER['REMOTE_ADDR'] ?? ''), (int)config('RESET_IP_LIMIT', '10'), 3600);
    rate_limit('reset-email:' . $email, 3, 3600);
    $q = $pdo->prepare('SELECT user_id, full_name FROM users WHERE email = ?');
    $q->execute([$email]);
    $user = $q->fetch();
    if (!$user) return ['message' => RESET_SENT];
    $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    $pdo->prepare('UPDATE users SET reset_token_hash = ?, reset_expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE) WHERE user_id = ?')
        ->execute([hash('sha256', $token), $user['user_id']]);
    $link = rtrim(config('APP_ORIGIN'), '/') . '/reset-password#token=' . $token;
    send_mail($email, 'Reset your Itinerary password', "Hi {$user['full_name']},\n\nUse this link to choose a new password. It works once, for 30 minutes:\n\n{$link}\n\nIf you didn't ask for this, you can ignore this email. Your password stays the same.\n");
    return ['message' => RESET_SENT];
}

function complete_password_reset(PDO $pdo, array $body): array
{
    rate_limit('reset-use:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 20, 3600);
    $token = field($body, 'token');
    $password = field($body, 'password');
    $expired = new HttpError(410, 'This reset link has expired or was already used. Ask for a new one.');
    if (!preg_match('/^[A-Za-z0-9_-]{43}$/', $token)) throw $expired;
    if (mb_strlen($password) < 8 || strlen($password) > 72 || str_contains($password, "\0"))
        throw new HttpError(422, 'Please check the highlighted fields.', ['password' => mb_strlen($password) < 8 ? 'Use at least 8 characters.' : 'This password is too long or contains an unsupported character. Try another phrase.']);
    $pdo->beginTransaction();
    try {
        $q = $pdo->prepare('SELECT user_id, full_name, email FROM users WHERE reset_token_hash = ? AND reset_expires_at > UTC_TIMESTAMP() FOR UPDATE');
        $q->execute([hash('sha256', $token)]);
        $user = $q->fetch();
        if (!$user) throw $expired;
        $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
        $pdo->prepare('UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE user_id = ?')
            ->execute([$hash, $user['user_id']]);
        $pdo->commit();
    } catch (Throwable $error) {
        $pdo->rollBack();
        throw $error;
    }
    authenticate((int)$user['user_id'], $hash);
    return ['user' => ['user_id' => (int)$user['user_id'], 'full_name' => $user['full_name'], 'email' => $user['email']], 'csrf_token' => $_SESSION['csrf_token']];
}

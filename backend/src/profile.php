<?php
declare(strict_types=1);

/*
 * The signed-in traveller's own profile: picture, name, password, a copy of their data and
 * deleting the account. Pictures are small files in private storage, served only through
 * /api/account/avatar, never from a public folder.
 */

const AVATAR_MAX_BYTES = 400000;
const AVATAR_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

function avatar_file(int $userId): ?string
{
    foreach (AVATAR_TYPES as $type => $extension) {
        $file = storage_path() . "/avatars/{$userId}.{$extension}";
        if (is_file($file)) return $file;
    }
    return null;
}

/** A version stamp for the picture, so the browser fetches a new one after a change. */
function avatar_version(int $userId): ?int
{
    $file = avatar_file($userId);
    return $file ? (int) filemtime($file) : null;
}

/** The type the bytes really are, whatever the upload claims. */
function image_type(string $bytes): ?string
{
    if (str_starts_with($bytes, "\xFF\xD8\xFF")) return 'image/jpeg';
    if (str_starts_with($bytes, "\x89PNG\r\n\x1A\n")) return 'image/png';
    if (strlen($bytes) > 12 && substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP') return 'image/webp';
    return null;
}

function save_avatar(PDO $pdo, array $body): array
{
    $user = require_user($pdo);
    rate_limit('avatar:' . $user['user_id'], 20, 3600);
    $data = $body['image'] ?? null;
    if (!is_string($data) || !preg_match('#^data:image/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#', $data, $match)) {
        throw new HttpError(422, 'Choose a JPEG, PNG or WebP picture.');
    }
    $bytes = base64_decode($match[1], true);
    if ($bytes === false || $bytes === '') throw new HttpError(422, 'This picture could not be read. Try another one.');
    if (strlen($bytes) > AVATAR_MAX_BYTES) throw new HttpError(422, 'This picture is too large. Choose one under 400 KB.');
    $type = image_type($bytes);
    if ($type === null) throw new HttpError(422, 'Choose a JPEG, PNG or WebP picture.');
    $size = @getimagesizefromstring($bytes);
    if ($size === false || $size[0] < 16 || $size[1] < 16 || $size[0] > 4000 || $size[1] > 4000) {
        throw new HttpError(422, 'This picture could not be read. Try another one.');
    }
    $folder = storage_path() . '/avatars';
    if (!is_dir($folder) && !mkdir($folder, 0700, true) && !is_dir($folder)) throw new RuntimeException('Cannot store pictures.');
    $old = avatar_file($user['user_id']);
    $target = "{$folder}/{$user['user_id']}." . AVATAR_TYPES[$type];
    $temporary = $target . '.' . bin2hex(random_bytes(6)) . '.tmp';
    if (file_put_contents($temporary, $bytes, LOCK_EX) === false || !rename($temporary, $target)) {
        @unlink($temporary);
        throw new RuntimeException('Cannot store the picture.');
    }
    if ($old && $old !== $target) @unlink($old);
    return ['avatar_version' => avatar_version($user['user_id'])];
}

function remove_avatar(PDO $pdo): array
{
    $user = require_user($pdo);
    $file = avatar_file($user['user_id']);
    if ($file) @unlink($file);
    return ['avatar_version' => null];
}

function send_avatar(PDO $pdo): never
{
    $user = require_user($pdo);
    $file = avatar_file($user['user_id']);
    if (!$file) throw new HttpError(404, 'No picture yet.');
    $bytes = file_get_contents($file);
    header('Content-Type: ' . image_type((string) $bytes));
    header('Content-Length: ' . strlen((string) $bytes));
    header('Cache-Control: private, max-age=31536000, immutable');
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'");
    echo $bytes;
    exit;
}

function rename_user(PDO $pdo, array $body): array
{
    $user = require_user($pdo);
    $name = trim(preg_replace('/\s+/u', ' ', field($body, 'full_name')));
    if ($name === '' || mb_strlen($name) > 100 || preg_match('/[\p{C}]/u', $name)) {
        throw new HttpError(422, 'Enter your name using 1–100 characters.', ['full_name' => 'Enter your name using 1–100 characters.']);
    }
    $pdo->prepare('UPDATE users SET full_name = ? WHERE user_id = ?')->execute([$name, $user['user_id']]);
    return ['user' => current_user($pdo)];
}

/**
 * A new password ends every other session of the account (see authenticate); this browser
 * stays signed in with the new one.
 */
function change_password(PDO $pdo, array $body): array
{
    $user = require_user($pdo);
    rate_limit('password-change:' . $user['user_id'], 10, 3600);
    $current = field($body, 'current_password');
    $next = field($body, 'new_password');
    $repeat = field($body, 'confirm_password');
    $query = $pdo->prepare('SELECT password_hash FROM users WHERE user_id = ?');
    $query->execute([$user['user_id']]);
    $hash = (string) $query->fetchColumn();
    $errors = [];
    if ($current === '' || !password_verify($current, $hash)) $errors['current_password'] = 'This is not your current password.';
    if (mb_strlen($next) < 8 || strlen($next) > 72 || str_contains($next, "\0")) {
        $errors['new_password'] = mb_strlen($next) < 8 ? 'Use at least 8 characters.' : 'This password is too long or contains an unsupported character.';
    } elseif ($next === $current) {
        $errors['new_password'] = 'Choose a password different from your current one.';
    }
    if ($repeat !== $next) $errors['confirm_password'] = 'The two new passwords do not match.';
    if ($errors) throw new HttpError(422, 'Please check the highlighted fields.', $errors);
    $newHash = password_hash($next, PASSWORD_BCRYPT, ['cost' => 12]);
    $pdo->prepare('UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL WHERE user_id = ?')->execute([$newHash, $user['user_id']]);
    authenticate($user['user_id'], $newHash);
    return ['changed' => true, 'csrf_token' => $_SESSION['csrf_token']];
}

/** Deletes the account, its trips, ratings and picture. The traveller types their email to confirm. */
function delete_account(PDO $pdo, array $body): array
{
    $user = require_user($pdo);
    if (strtolower(trim(field($body, 'confirm_email'))) !== strtolower($user['email'])) {
        throw new HttpError(422, 'Type your email address exactly to confirm.', ['confirm_email' => 'Type your email address exactly to confirm.']);
    }
    $pdo->beginTransaction();
    try {
        $query = $pdo->prepare('SELECT trip_id FROM trips WHERE user_id = ? FOR UPDATE');
        $query->execute([$user['user_id']]);
        foreach ($query->fetchAll(PDO::FETCH_COLUMN) as $trip) {
            clear_plan_days($pdo, (int) $trip);
            $pdo->prepare('DELETE FROM trips WHERE trip_id = ? AND user_id = ?')->execute([$trip, $user['user_id']]);
        }
        $pdo->prepare('DELETE FROM users WHERE user_id = ?')->execute([$user['user_id']]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    $file = avatar_file($user['user_id']);
    if ($file) @unlink($file);
    logout();
    return ['deleted' => true];
}

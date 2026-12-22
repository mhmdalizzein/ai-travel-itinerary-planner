<?php
declare(strict_types=1);

function start_session(): void
{
    $secure = config('SESSION_SECURE', 'false') === 'true';
    if (config('APP_ENV', 'development') === 'production' && !$secure) {
        throw new RuntimeException('Production sessions require HTTPS and SESSION_SECURE=true.');
    }
    $path = storage_path() . '/sessions';
    if (!is_dir($path) && !mkdir($path, 0700, true) && !is_dir($path)) {
        throw new RuntimeException('Cannot create session storage.');
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.use_trans_sid', '0');
    ini_set('session.gc_maxlifetime', config('SESSION_MAX_SECONDS', '28800'));
    session_save_path($path);
    session_name('itinerary_session');
    session_cache_limiter('');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
    if (!session_start()) {
        throw new RuntimeException('Could not start a session.');
    }
    if (isset($_SESSION['retired_at'])) {
        // An in-flight request may still carry a retired SID. Keep that ID valid
        // to the file handler, but never grant it authenticated access.
        // Replacing its cookie would race with a newer login in the same browser.
        $_SESSION = ['retired_at' => $_SESSION['retired_at'], 'csrf_token' => $_SESSION['csrf_token'] ?? bin2hex(random_bytes(32))];
        return;
    }
    $now = time();
    $expired = isset($_SESSION['user_id']) && (
        $now - ($_SESSION['last_seen'] ?? 0) >= (int) config('SESSION_IDLE_SECONDS', '1800') ||
        $now - ($_SESSION['authenticated_at'] ?? 0) >= (int) config('SESSION_MAX_SECONDS', '28800')
    );
    if ($expired) {
        renew_session([]);
    }
    if (isset($_SESSION['user_id'])) {
        $_SESSION['last_seen'] = $now;
    }
    $_SESSION['csrf_token'] ??= bin2hex(random_bytes(32));
}

function renew_session(array $state): void
{
    // PHP writes this anonymous marker to the old session before rotating.
    // No user ID or usable authentication state is copied into the retired file.
    // Native session garbage collection can remove it after its lifetime.
    $_SESSION = ['retired_at' => time()];
    if (!session_regenerate_id(false)) {
        throw new RuntimeException('Could not renew the session.');
    }
    $_SESSION = $state;
}

/**
 * Signs this browser in. The session remembers a fingerprint of the account's password hash,
 * so changing or removing the password ends every other session of that account.
 */
function authenticate(int $userId, string $passwordHash): void
{
    renew_session(['user_id' => $userId, 'credential' => credential_mark($passwordHash), 'authenticated_at' => time(), 'last_seen' => time(), 'csrf_token' => bin2hex(random_bytes(32))]);
}
function credential_mark(string $passwordHash): string
{
    return hash('sha256', $passwordHash);
}
function current_user(PDO $pdo): ?array
{
    if (!isset($_SESSION['user_id'])) {
        return null;
    }
    $query = $pdo->prepare('SELECT user_id, full_name, email, email_verified_at, password_hash, google_sub FROM users WHERE user_id = ?');
    $query->execute([$_SESSION['user_id']]);
    $user = $query->fetch();
    if (!$user || !hash_equals(credential_mark($user['password_hash']), (string)($_SESSION['credential'] ?? ''))) {
        // The account is gone, or its password changed after this session signed in.
        unset($_SESSION['user_id'], $_SESSION['credential']);
        return null;
    }
    unset($user['password_hash']);
    $user['user_id'] = (int) $user['user_id'];
    $user['email_verified'] = $user['email_verified_at'] !== null;
    unset($user['email_verified_at']);
    $user['google'] = $user['google_sub'] !== null;
    unset($user['google_sub']);
    $user['avatar_version'] = function_exists('avatar_version') ? avatar_version($user['user_id']) : null;
    return $user;
}
function require_user(PDO $pdo): array
{
    return current_user($pdo) ?? throw new HttpError(401, 'Please sign in to continue.');
}
function logout(): void
{
    $_SESSION = ['retired_at' => time()];
    // Revoke authentication immediately. Retain only the anonymous cookie so a
    // delayed logout response cannot erase a later login's replacement cookie.
    // The next explicit sign-in must supply fresh CSRF and valid credentials,
    // and receives a new SID. No retired SID points to its replacement.
    session_write_close();
}

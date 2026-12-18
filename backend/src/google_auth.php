<?php
declare(strict_types=1);

/**
 * "Continue with Google": the browser receives a signed ID token from Google Identity
 * Services and sends it here. The token is verified locally against Google's published
 * RS256 keys (signature, issuer, audience, expiry, verified email) before any account
 * is opened. Nothing from the token is trusted until all checks pass.
 */

function google_client_id(): ?string
{
    $id = trim(config('GOOGLE_CLIENT_ID'));
    return preg_match('/^[0-9A-Za-z-]{1,100}\.apps\.googleusercontent\.com$/', $id) ? $id : null;
}

function base64url_bytes(string $value): string
{
    $bytes = base64_decode(strtr($value, '-_', '+/') . str_repeat('=', (4 - strlen($value) % 4) % 4), true);
    if ($bytes === false) throw new HttpError(401, 'Google sign-in could not be verified. Try again.');
    return $bytes;
}

function der(int $tag, string $value): string
{
    $length = strlen($value);
    if ($length < 128) return chr($tag) . chr($length) . $value;
    $bytes = ltrim(pack('N', $length), "\0");
    return chr($tag) . chr(0x80 | strlen($bytes)) . $bytes . $value;
}

/** Converts an RSA JSON Web Key into a PEM public key for openssl_verify. */
function jwk_public_key(array $key): ?string
{
    if (($key['kty'] ?? '') !== 'RSA' || !is_string($key['n'] ?? null) || !is_string($key['e'] ?? null)) return null;
    $integer = fn(string $bytes) => der(0x02, (ord($bytes[0]) > 0x7f ? "\0" : '') . $bytes);
    $modulus = base64url_bytes($key['n']);
    $exponent = base64url_bytes($key['e']);
    if (strlen($modulus) < 256 || $exponent === '') return null; // at least 2048-bit keys
    $rsa = der(0x30, $integer($modulus) . $integer($exponent));
    $algorithm = der(0x30, der(0x06, "\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01") . der(0x05, ''));
    $info = der(0x30, $algorithm . der(0x03, "\0" . $rsa));
    return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($info), 64, "\n") . "-----END PUBLIC KEY-----\n";
}

/** Google's current signing keys, cached for an hour. */
function google_signing_keys(bool $refresh = false): array
{
    $source = config('GOOGLE_CERTS_URL', 'https://www.googleapis.com/oauth2/v3/certs');
    $remote = str_starts_with($source, 'https://');
    $cache = storage_path() . '/google-certs.json';
    if ($remote && !$refresh && is_file($cache) && filemtime($cache) > time() - 3600) {
        $raw = file_get_contents($cache);
    } else {
        $context = stream_context_create(['http' => ['timeout' => 5, 'follow_location' => 0, 'ignore_errors' => false]]);
        $raw = @file_get_contents($source, false, $context, 0, 100000);
        if ($raw === false) throw new HttpError(503, 'Google sign-in is unavailable right now. Try again or use your email.');
        if ($remote) @file_put_contents($cache, $raw, LOCK_EX);
    }
    try { $keys = json_decode((string)$raw, true, 8, JSON_THROW_ON_ERROR)['keys'] ?? null; }
    catch (JsonException) { $keys = null; }
    if (!is_array($keys)) throw new HttpError(503, 'Google sign-in is unavailable right now. Try again or use your email.');
    return $keys;
}

function verify_google_credential(string $credential, string $clientId): array
{
    $fail = fn() => new HttpError(401, 'Google sign-in could not be verified. Try again.');
    $parts = explode('.', $credential);
    if (count($parts) !== 3) throw $fail();
    try {
        $header = json_decode(base64url_bytes($parts[0]), true, 8, JSON_THROW_ON_ERROR);
        $claims = json_decode(base64url_bytes($parts[1]), true, 8, JSON_THROW_ON_ERROR);
    } catch (JsonException) { throw $fail(); }
    if (!is_array($header) || !is_array($claims) || ($header['alg'] ?? '') !== 'RS256' || !is_string($header['kid'] ?? null)) throw $fail();
    $find = function (array $keys) use ($header) {
        foreach ($keys as $key) if (is_array($key) && ($key['kid'] ?? null) === $header['kid']) return $key;
        return null;
    };
    // Google rotates keys; an unknown key id refreshes the cache once.
    $key = $find(google_signing_keys()) ?? $find(google_signing_keys(true));
    $pem = $key ? jwk_public_key($key) : null;
    if (!$pem || openssl_verify($parts[0] . '.' . $parts[1], base64url_bytes($parts[2]), $pem, OPENSSL_ALGO_SHA256) !== 1) throw $fail();
    $now = time();
    if (!in_array($claims['iss'] ?? '', ['accounts.google.com', 'https://accounts.google.com'], true)
        || ($claims['aud'] ?? null) !== $clientId
        || !is_int($claims['exp'] ?? null) || $claims['exp'] < $now - 60
        || !is_int($claims['iat'] ?? null) || $claims['iat'] > $now + 300
        || !is_string($claims['sub'] ?? null) || !preg_match('/^[0-9A-Za-z_-]{1,64}$/', $claims['sub'])
        || !is_string($claims['email'] ?? null) || strlen($claims['email']) > 254 || !filter_var($claims['email'], FILTER_VALIDATE_EMAIL))
        throw $fail();
    if (($claims['email_verified'] ?? false) !== true && ($claims['email_verified'] ?? '') !== 'true')
        throw new HttpError(403, 'Your Google email address is not verified yet. Verify it with Google or use your email and a password.');
    return $claims;
}

function google_sign_in(PDO $pdo, array $body): array
{
    $clientId = google_client_id();
    if ($clientId === null) throw new HttpError(503, 'Google sign-in is not available on this site yet. Use your email instead.');
    rate_limit('google-ip:' . ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), (int)config('LOGIN_IP_LIMIT', '50'), 900);
    $credential = $body['credential'] ?? null;
    if (!is_string($credential) || strlen($credential) < 20 || strlen($credential) > 4096) throw new HttpError(422, 'Google sign-in could not be completed. Try again.');
    $claims = verify_google_credential($credential, $clientId);
    $email = strtolower($claims['email']);

    $query = $pdo->prepare('SELECT user_id, full_name, email, password_hash FROM users WHERE google_sub = ?');
    $query->execute([$claims['sub']]);
    $user = $query->fetch();
    if (!$user) {
        // Google has verified this address, so an existing email account is linked to it.
        $query = $pdo->prepare('SELECT user_id, full_name, email, google_sub, password_hash, email_verified_at FROM users WHERE email = ?');
        $query->execute([$email]);
        $user = $query->fetch();
        if ($user && $user['google_sub'] !== null) throw new HttpError(409, 'This email is already linked to a different Google account.');
        if ($user) {
            if ($user['email_verified_at'] === null) {
                // Nobody ever proved they own this address, so whoever chose its password may be
                // someone else. Google has proved it now: that password stops working, which also
                // ends any session it opened. The owner can set a password later with a reset link.
                $user['password_hash'] = password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT, ['cost' => 12]);
            }
            $pdo->prepare('UPDATE users SET google_sub = ?, password_hash = ?, email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE user_id = ? AND google_sub IS NULL')->execute([$claims['sub'], $user['password_hash'], $user['user_id']]);
            unset($user['google_sub'], $user['email_verified_at']);
        } else {
            rate_limit('register:' . ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), (int)config('REGISTER_LIMIT', '10'), 3600);
            $name = is_string($claims['name'] ?? null) ? trim($claims['name']) : '';
            if ($name === '' || mb_strlen($name) > 100 || preg_match('/[\p{C}<>]/u', $name)) $name = mb_substr(strstr($email, '@', true) ?: 'Traveller', 0, 100);
            // Google-only accounts get an unusable random password; they sign in with Google.
            $unusable = password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT, ['cost' => 12]);
            try {
                $pdo->prepare('INSERT INTO users (full_name, email, password_hash, google_sub, email_verified_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())')->execute([$name, $email, $unusable, $claims['sub']]);
            } catch (PDOException $e) {
                if (($e->errorInfo[1] ?? 0) === 1062) throw new HttpError(409, 'This account was just created. Try signing in again.');
                throw $e;
            }
            $user = ['user_id' => (int)$pdo->lastInsertId(), 'full_name' => $name, 'email' => $email, 'password_hash' => $unusable];
        }
    }
    $user['user_id'] = (int)$user['user_id'];
    authenticate($user['user_id'], $user['password_hash']);
    unset($user['password_hash']);
    return $user;
}

<?php
declare(strict_types=1);

function normalized_email(array $body): string
{
    return strtolower(trim(field($body, 'email')));
}
function register_user(PDO $pdo, array $body): array
{
    $name = trim(field($body, 'full_name'));
    $email = normalized_email($body);
    $password = field($body, 'password');
    $errors = [];
    if ($name === '' || mb_strlen($name) > 100 || preg_match('/[\p{C}]/u', $name)) {
        $errors['full_name'] = 'Enter your name using 1–100 characters.';
    }
    if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $errors['email'] = 'Enter a valid email address.';
    }
    if (mb_strlen($password) < 8 || strlen($password) > 72 || str_contains($password, "\0")) {
        $errors['password'] = mb_strlen($password) < 8
            ? 'Use at least 8 characters.'
            : 'This password is too long or contains an unsupported character. Try another phrase.';
    }
    if ($errors) {
        throw new HttpError(422, 'Please check the highlighted fields.', $errors);
    }
    rate_limit('register:' . ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), (int)config('REGISTER_LIMIT', '10'), 3600);
    $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
    try {
        $query = $pdo->prepare('INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)');
        $query->execute([$name, $email, $hash]);
    } catch (PDOException $e) {
        if (($e->errorInfo[1] ?? 0) === 1062) {
            throw new HttpError(409, 'There is already an account with this email. Please sign in.', ['email' => 'This email is already registered.']);
        }
        throw $e;
    }
    $id = (int) $pdo->lastInsertId();
    authenticate($id, $hash);
    return ['user_id' => $id, 'full_name' => $name, 'email' => $email];
}
function login_user(PDO $pdo, array $body): array
{
    $email = normalized_email($body);
    $password = field($body, 'password');
    if ($email === '' || $password === '') {
        throw new HttpError(422, 'Enter your email and password.', array_filter([
            'email' => $email === '' ? 'Enter your email address.' : null,
            'password' => $password === '' ? 'Enter your password.' : null,
        ]));
    }
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    rate_limit('login-ip:' . $ip, (int)config('LOGIN_IP_LIMIT', '50'), 900);
    rate_limit('login-account:' . $ip . ':' . $email, (int)config('LOGIN_LIMIT', '8'), 900);
    $query = $pdo->prepare('SELECT user_id, full_name, email, password_hash FROM users WHERE email = ?');
    $query->execute([$email]);
    $user = $query->fetch();
    // Same password work for an unknown email. This hash is not a usable account.
    $dummy = '$2y$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi';
    $valid = strlen($password) <= 72 && !str_contains($password, "\0") && password_verify($password, $user['password_hash'] ?? $dummy);
    if (!$user || !$valid) {
        throw new HttpError(401, 'The email or password is incorrect. Please try again.');
    }
    if (password_needs_rehash($user['password_hash'], PASSWORD_BCRYPT, ['cost' => 12])) {
        $user['password_hash'] = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
        $update = $pdo->prepare('UPDATE users SET password_hash = ? WHERE user_id = ?');
        $update->execute([$user['password_hash'], $user['user_id']]);
    }
    authenticate((int) $user['user_id'], $user['password_hash']);
    unset($user['password_hash']);
    $user['user_id'] = (int) $user['user_id'];
    return $user;
}

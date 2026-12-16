<?php
declare(strict_types=1);

final class HttpError extends RuntimeException
{
    public function __construct(public readonly int $status, string $message, public readonly array $fields = [])
    {
        parent::__construct($message);
    }
}
function respond(array $body, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}
function json_body(int $limit = 16384, int $depth = 16): array
{
    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
        throw new HttpError(415, 'Send this request as JSON.');
    }
    $raw = file_get_contents('php://input', false, null, 0, $limit + 1);
    if ($raw === false || strlen($raw) > $limit) {
        throw new HttpError(413, 'This request is too large.');
    }
    try {
        $value = json_decode($raw, false, $depth, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new HttpError(400, 'This request could not be read.');
    }
    if (!$value instanceof stdClass) {
        throw new HttpError(400, 'Send a JSON object.');
    }
    return (array) $value;
}
function field(array $body, string $key): string
{
    return is_string($body[$key] ?? null) ? $body[$key] : '';
}
/** The site's own origin. On this computer, localhost and 127.0.0.1 are the same site. */
function allowed_origins(): array
{
    $origin = config('APP_ORIGIN', 'http://127.0.0.1:5173');
    $same = preg_match('#^http://(127\.0\.0\.1|localhost)(:\d+)?$#', $origin, $m)
        ? 'http://' . ($m[1] === 'localhost' ? '127.0.0.1' : 'localhost') . ($m[2] ?? '')
        : null;
    return array_values(array_filter([$origin, $same]));
}
function check_csrf(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && !in_array($origin, allowed_origins(), true)) {
        throw new HttpError(403, 'This request came from a different site.');
    }
    if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') {
        throw new HttpError(403, 'This request came from a different site.');
    }
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if ($token === '' || !hash_equals($_SESSION['csrf_token'], $token)) {
        throw new HttpError(403, 'Your session changed. Refresh the page and try again.');
    }
}

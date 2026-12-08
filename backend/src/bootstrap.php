<?php
declare(strict_types=1);

// This file is also used by the CLI installer. Never place it in the web root.
$envFile = dirname(__DIR__) . '/.env';
$fileConfig = is_file($envFile) ? parse_ini_file($envFile, false, INI_SCANNER_RAW) : [];
if ($fileConfig === false) {
    throw new RuntimeException('Could not read backend/.env.');
}
function config(string $key, string $default = ''): string
{
    global $fileConfig;
    $value = getenv($key);
    return $value !== false ? $value : (string) ($fileConfig[$key] ?? $default);
}
function storage_path(): string
{
    $path = config('STORAGE_PATH', dirname(__DIR__) . '/storage');
    if (!is_dir($path) && !mkdir($path, 0700, true) && !is_dir($path)) {
        throw new RuntimeException('Cannot create private storage.');
    }
    return $path;
}
function database(bool $withDatabase = true): PDO
{
    $name = config('DB_NAME', 'travel_planner');
    if (!preg_match('/\A[a-zA-Z0-9_]+\z/', $name)) {
        throw new RuntimeException('Invalid database name.');
    }
    $dsn = 'mysql:host=' . config('DB_HOST', '127.0.0.1') . ';port=' . config('DB_PORT', '3306');
    if ($withDatabase) {
        $dsn .= ';dbname=' . $name;
    }
    $pdo = new PDO($dsn . ';charset=utf8mb4', config('DB_USER', 'travel_app'), config('DB_PASSWORD'), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 5,
        PDO::MYSQL_ATTR_MULTI_STATEMENTS => false,
    ]);
    $pdo->exec("SET time_zone = '+00:00'");
    return $pdo;
}

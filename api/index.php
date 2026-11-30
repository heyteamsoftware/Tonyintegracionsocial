<?php
declare(strict_types=1);

define('APP', true);
require __DIR__ . '/lib/bootstrap.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

try {
    date_default_timezone_set((string)(config('timezone') ?: 'Atlantic/Canary'));
    start_session();
    $route = (string)($_GET['r'] ?? '');
    if (!in_array($route, GATE_EXEMPT, true) && !app_gate_open()) {
        throw new ApiError(GATE_LOCKED_MSG, 403);
    }
    $data = dispatch($route);
    echo json_encode(['ok' => true, 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
} catch (ApiError $e) {
    http_response_code($e->status);
    echo json_encode(['ok' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    error_log('[integracionsocial] ' . $e);
    $debug = false;
    try {
        $debug = (bool)config('debug');
    } catch (Throwable $ignored) {
    }
    $message = $e instanceof PDOException && !$debug
        ? 'No se puede conectar con la base de datos en este momento. Inténtalo de nuevo en unos segundos.'
        : ($debug ? $e->getMessage() : 'Error interno del servidor.');
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => $message], JSON_UNESCAPED_UNICODE);
}

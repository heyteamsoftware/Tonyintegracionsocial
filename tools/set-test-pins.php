<?php
/**
 * Herramienta interna de un solo uso: pone el mismo PIN a TODAS las cuentas
 * para poder probar los distintos perfiles. Bórrala del servidor tras usarla.
 */
declare(strict_types=1);

define('APP', true);
require dirname(__DIR__) . '/api/lib/bootstrap.php';

header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    exit("Usa POST con 'install_key' y 'pin' (4 dígitos).\n");
}
if (!hash_equals((string)config('install_key'), (string)($_POST['install_key'] ?? ''))) {
    http_response_code(403);
    exit("Clave incorrecta.\n");
}
$pin = (string)($_POST['pin'] ?? '');
if (!preg_match('/^\d{4}$/', $pin)) {
    http_response_code(400);
    exit("El PIN debe tener 4 dígitos.\n");
}

$hash = password_hash($pin, PASSWORD_DEFAULT);
$n = q('UPDATE users SET pin_hash = ?, must_change_pin = 0', [$hash])->rowCount();
q('DELETE FROM login_attempts');

echo "PIN «$pin» asignado a $n cuentas. Bloqueos de intentos reiniciados.\n";
foreach (rows('SELECT name, role FROM users ORDER BY role, name') as $u) {
    echo "- {$u['name']} ({$u['role']})\n";
}

<?php
/**
 * Herramienta interna de un solo uso: borra todas las tablas de la aplicación
 * para poder reinstalar con un esquema incompatible (p. ej. tras cambiar el
 * sistema de login). Pide la "install_key" de api/config.php y una confirmación
 * explícita. Bórrala del servidor en cuanto la hayas usado.
 */
declare(strict_types=1);

define('APP', true);
require dirname(__DIR__) . '/api/lib/bootstrap.php';

header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    exit("Usa POST con 'install_key' y 'confirm=BORRAR'.\n");
}
if (!hash_equals((string)config('install_key'), (string)($_POST['install_key'] ?? ''))) {
    http_response_code(403);
    exit("Clave incorrecta.\n");
}
if (($_POST['confirm'] ?? '') !== 'BORRAR') {
    http_response_code(400);
    exit("Falta confirm=BORRAR\n");
}

$schema = require API_DIR . '/lib/schema.php';
$pdo = db();
$pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
foreach (array_reverse(array_keys($schema)) as $table) {
    $pdo->exec("DROP TABLE IF EXISTS `$table`");
    echo "Eliminada: $table\n";
}
$pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
@unlink(STORAGE_DIR . '/installed.lock');
echo "\nListo. Vuelve a ejecutar install.php para recrear el esquema.\n";

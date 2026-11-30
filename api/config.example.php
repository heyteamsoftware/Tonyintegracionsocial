<?php
// Copia este archivo como config.php (en esta misma carpeta) y rellena los datos.
// config.php NO se sube al repositorio.
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

return [
    'db' => [
        'host' => 'sql100.infinityfree.com',
        'port' => 3306,
        'name' => 'if0_XXXXXXXX_integracionsocial',
        'user' => 'if0_XXXXXXXX',
        'pass' => '',
    ],
    'timezone'      => 'Europe/Madrid',
    // Clave que pide install.php para crear la cuenta de Dirección.
    'install_key'   => 'cambia-esta-clave',
    'upload_max_mb' => 6,
    // true solo mientras depuras: muestra los errores reales en la API.
    'debug'         => false,
    // Contraseña para entrar a la app, guardada como hash (password_hash). Vacío = sin contraseña.
    'app_password_hash' => '',
    // Clave de cifrado de los datos personales y de salud (32 bytes en base64).
    // Genérala una sola vez con: php -r "echo base64_encode(random_bytes(32));"
    // Si se pierde o se cambia, los datos ya cifrados no se pueden recuperar.
    'data_key' => '',
];

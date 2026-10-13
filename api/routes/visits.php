<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

/**
 * Cuenta personas distintas: cada navegador/dispositivo genera un identificador
 * aleatorio la primera vez que abre la app y lo guarda en su almacenamiento local.
 */
function route_visits_ping(): array
{
    require_post();
    $visitor = in_str('visitor', 64);
    if (!preg_match('/^[A-Za-z0-9-]{16,64}$/', $visitor)) {
        throw new ApiError('Identificador de visita no válido.', 400);
    }
    $at = now();
    q(
        'INSERT INTO visitors (id, first_seen, last_seen) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE last_seen = VALUES(last_seen)',
        [$visitor, $at, $at]
    );
    return ['count' => (int)val('SELECT COUNT(*) FROM visitors')];
}

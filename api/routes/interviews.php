<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

/** Módulo 2: protocolo de entrevista diagnóstica inicial (datos cifrados). */
function route_interviews_get(): array
{
    $u = staff();
    $id = client_for($u);
    $r = row('SELECT i.*, u.name AS updated_by_name FROM interviews i LEFT JOIN users u ON u.id = i.updated_by WHERE i.client_id = ?', [$id]);
    return [
        'client_id'       => $id,
        'status'          => $r['status'] ?? null,
        'data'            => $r ? (object)unseal_json($r['data_enc']) : (object)[],
        'updated_at'      => $r['updated_at'] ?? null,
        'updated_by_name' => $r['updated_by_name'] ?? null,
    ];
}

function route_interviews_save(): array
{
    require_post();
    $u = staff();
    $id = client_for($u);
    $status = in_enum('status', ['borrador' => 1, 'completa' => 1], 'borrador');
    q(
        'INSERT INTO interviews (client_id, data_enc, status, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE data_enc = VALUES(data_enc), status = VALUES(status), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)',
        [$id, seal_json(in_tree('data')), $status, $u['id'], now()]
    );
    return route_interviews_get();
}

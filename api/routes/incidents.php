<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function incidents_select(): string
{
    return 'SELECT i.*, u.name AS user_name, u.color AS user_color, c.name AS client_name, c.code AS client_code, r.name AS resolved_by_name
            FROM incidents i
            JOIN users u ON u.id = i.user_id
            LEFT JOIN clients c ON c.id = i.client_id
            LEFT JOIN users r ON r.id = i.resolved_by';
}

function route_incidents_list(): array
{
    $u = auth();
    $where = [];
    $params = [];
    if ($u['role'] !== 'admin') {
        $where[] = 'i.user_id = ?';
        $params[] = $u['id'];
    }
    $status = in_str('status', 12);
    if ($status === 'open') {
        $where[] = "i.status <> 'cerrada'";
    } elseif (isset(INCIDENT_STATUS[$status])) {
        $where[] = 'i.status = ?';
        $params[] = $status;
    }
    if ($from = in_date('from')) {
        $where[] = 'i.occurred_at >= ?';
        $params[] = $from . ' 00:00:00';
    }
    if ($to = in_date('to')) {
        $where[] = 'i.occurred_at <= ?';
        $params[] = $to . ' 23:59:59';
    }
    $sql = incidents_select() . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
        . " ORDER BY FIELD(i.status, 'abierta', 'en_revision', 'cerrada'), FIELD(i.severity, 'critica', 'alta', 'media', 'baja'), i.occurred_at DESC LIMIT 300";
    return rows($sql, $params);
}

function route_incidents_save(): array
{
    require_post();
    $u = auth();
    $clientId = in_int('client_id');
    if ($clientId) {
        if (!val('SELECT id FROM clients WHERE id = ?', [$clientId])) {
            throw new ApiError('El usuario seleccionado no existe.');
        }
        if (!can_access_client($u, $clientId)) {
            throw new ApiError('Ese usuario no está asignado a tu cuadrilla.', 403);
        }
    }
    $description = in_str('description', 6000);
    if (str_len($description) < 10) {
        throw new ApiError('Describe lo ocurrido con algo más de detalle.');
    }
    $occurred = in_datetime('occurred_at', now());
    if (strtotime($occurred) > time() + 300) {
        $occurred = now();
    }
    $id = insert('incidents', [
        'user_id'       => $u['id'],
        'client_id'     => $clientId ?: null,
        'severity'      => in_enum('severity', INCIDENT_SEVERITIES, 'media', 'Indica la gravedad.'),
        'category'      => in_enum('category', INCIDENT_CATEGORIES, 'otra', 'Indica la categoría.'),
        'title'         => need(in_str('title', 160), 'Pon un título breve a la incidencia.'),
        'description'   => $description,
        'actions_taken' => in_str('actions_taken', 4000),
        'occurred_at'   => $occurred,
        'status'        => 'abierta',
        'created_at'    => now(),
    ]);
    return row(incidents_select() . ' WHERE i.id = ?', [$id]);
}

function route_incidents_update(): array
{
    require_post();
    $u = admin();
    $id = (int)in_int('id', 0);
    if (!val('SELECT id FROM incidents WHERE id = ?', [$id])) {
        throw new ApiError('Incidencia no encontrada.', 404);
    }
    $status = in_enum('status', INCIDENT_STATUS, null, 'Estado no válido.');
    $closed = $status === 'cerrada';
    update('incidents', $id, [
        'status'      => $status,
        'resolution'  => in_str('resolution', 4000),
        'resolved_by' => $closed ? $u['id'] : null,
        'resolved_at' => $closed ? now() : null,
    ]);
    return row(incidents_select() . ' WHERE i.id = ?', [$id]);
}

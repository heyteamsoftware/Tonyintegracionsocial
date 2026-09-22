<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function route_teams_list(): array
{
    $u = auth();
    $sql = 'SELECT t.id, t.name, t.color, t.client_id, t.active, c.name AS client_name, c.code AS client_code
            FROM teams t LEFT JOIN clients c ON c.id = t.client_id';
    if ($u['role'] !== 'admin') {
        $sql .= ' WHERE t.active = 1 AND t.id IN (' . id_list(worker_team_ids($u['id'])) . ')';
    } elseif (!in_bool('archived')) {
        $sql .= ' WHERE t.active = 1';
    }
    $sql .= ' ORDER BY t.active DESC, t.name';

    $progress = [];
    foreach (rows('SELECT team_id, COUNT(*) AS n, AVG(progress) AS avg_progress FROM objectives WHERE week_start = ? GROUP BY team_id', [week_start()]) as $r) {
        $progress[(int)$r['team_id']] = $r;
    }
    $members = team_members_map();

    $out = [];
    foreach (rows($sql) as $t) {
        $id = (int)$t['id'];
        $out[] = [
            'id'               => $id,
            'name'             => $t['name'],
            'color'            => $t['color'],
            'active'           => (bool)$t['active'],
            'client_id'        => $t['client_id'] !== null ? (int)$t['client_id'] : null,
            'client_name'      => $t['client_name'],
            'client_code'      => $t['client_code'],
            'members'          => $members[$id] ?? [],
            'objectives_count' => isset($progress[$id]) ? (int)$progress[$id]['n'] : 0,
            'avg_progress'     => isset($progress[$id]) ? (int)round((float)$progress[$id]['avg_progress']) : null,
        ];
    }
    return $out;
}

function route_teams_save(): array
{
    require_post();
    admin();
    $id = in_int('id');
    $name = need(in_str('name', 80), 'Indica un nombre para la cuadrilla.');
    $clientId = in_int('client_id');
    if ($clientId && !val('SELECT id FROM clients WHERE id = ?', [$clientId])) {
        throw new ApiError('El usuario IFC+21 seleccionado no existe.');
    }
    $memberIds = in_ids('member_ids');
    if (!$memberIds) {
        throw new ApiError('Añade al menos una trabajadora a la cuadrilla.');
    }
    $valid = rows("SELECT id FROM users WHERE role = 'worker' AND active = 1 AND id IN (" . id_list($memberIds) . ')');
    if (count($valid) !== count($memberIds)) {
        throw new ApiError('Alguna de las personas seleccionadas no es una trabajadora activa.');
    }
    $color = in_str('color', 7);
    if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color)) {
        $color = '#1463B3';
    }
    if ($id && !val('SELECT id FROM teams WHERE id = ?', [$id])) {
        throw new ApiError('Cuadrilla no encontrada.', 404);
    }

    tx(function () use (&$id, $name, $clientId, $color, $memberIds) {
        $data = ['name' => $name, 'client_id' => $clientId ?: null, 'color' => $color];
        if ($id) {
            update('teams', $id, $data);
        } else {
            $data['active'] = 1;
            $data['created_at'] = now();
            $id = insert('teams', $data);
        }
        q('DELETE FROM team_members WHERE team_id = ?', [$id]);
        foreach ($memberIds as $uid) {
            q('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [$id, $uid]);
        }
    });
    return ['id' => $id];
}

function route_teams_toggle(): array
{
    require_post();
    admin();
    $id = (int)in_int('id', 0);
    $active = val('SELECT active FROM teams WHERE id = ?', [$id]);
    if ($active === null) {
        throw new ApiError('Cuadrilla no encontrada.', 404);
    }
    q('UPDATE teams SET active = ? WHERE id = ?', [(int)$active ? 0 : 1, $id]);
    return ['id' => $id, 'active' => !(int)$active];
}

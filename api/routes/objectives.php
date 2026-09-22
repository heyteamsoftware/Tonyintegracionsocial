<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function objective_for(array $u, int $id): array
{
    $o = row('SELECT * FROM objectives WHERE id = ?', [$id]);
    if (!$o) {
        throw new ApiError('Objetivo no encontrado.', 404);
    }
    if ($u['role'] !== 'admin' && !in_array((int)$o['team_id'], worker_team_ids($u['id']), true)) {
        throw new ApiError('Este objetivo no pertenece a tu cuadrilla.', 403);
    }
    return $o;
}

function objectives_select(): string
{
    return 'SELECT o.id, o.team_id, o.area, o.title, o.description, o.week_start, o.progress, o.status, o.updated_at,
                   t.name AS team_name, t.color AS team_color, c.id AS client_id, c.name AS client_name, uu.name AS updated_by_name
            FROM objectives o
            JOIN teams t ON t.id = o.team_id
            LEFT JOIN clients c ON c.id = t.client_id
            LEFT JOIN users uu ON uu.id = o.updated_by';
}

function route_objectives_list(): array
{
    $u = auth();
    $week = week_start(in_date('week', today()));
    $sql = objectives_select() . ' WHERE o.week_start = ?';
    $params = [$week];
    if ($u['role'] !== 'admin') {
        $sql .= ' AND o.team_id IN (' . id_list(worker_team_ids($u['id'])) . ')';
    }
    if ($teamId = in_int('team_id')) {
        $sql .= ' AND o.team_id = ?';
        $params[] = $teamId;
    }
    $sql .= ' ORDER BY t.name, o.id';
    return [
        'week_start' => $week,
        'week_end'   => date('Y-m-d', strtotime($week . ' +6 days')),
        'objectives' => rows($sql, $params),
    ];
}

function route_objectives_save(): array
{
    require_post();
    $u = admin();
    $id = in_int('id');
    $data = [
        'title'       => need(in_str('title', 200), 'Escribe el objetivo.'),
        'description' => in_str('description', 2000),
        'area'        => in_enum('area', OBJECTIVE_AREAS, 'autonomia'),
        'week_start'  => week_start(in_date('week', today())),
    ];
    if ($id) {
        if (!val('SELECT id FROM objectives WHERE id = ?', [$id])) {
            throw new ApiError('Objetivo no encontrado.', 404);
        }
        update('objectives', $id, $data);
        return ['ids' => [$id]];
    }

    $teamIds = in_ids('team_ids');
    if (!$teamIds) {
        throw new ApiError('Selecciona al menos una cuadrilla.');
    }
    if ((int)val('SELECT COUNT(*) FROM teams WHERE id IN (' . id_list($teamIds) . ')') !== count($teamIds)) {
        throw new ApiError('Alguna cuadrilla seleccionada no existe.');
    }
    $ids = tx(function () use ($teamIds, $data, $u) {
        $ids = [];
        foreach ($teamIds as $tid) {
            $ids[] = insert('objectives', $data + [
                'team_id' => $tid, 'progress' => 0, 'status' => 'pendiente',
                'created_by' => $u['id'], 'created_at' => now(),
            ]);
        }
        return $ids;
    });
    return ['ids' => $ids];
}

function route_objectives_delete(): array
{
    require_post();
    admin();
    $id = (int)in_int('id', 0);
    q('DELETE FROM objectives WHERE id = ?', [$id]);
    return ['id' => $id];
}

function route_objectives_progress(): array
{
    require_post();
    $u = auth();
    $o = objective_for($u, (int)in_int('id', 0));
    $progress = max(0, min(100, (int)in_int('progress', (int)$o['progress'])));
    $status = in_str('status', 15);
    if (!array_key_exists($status, OBJECTIVE_STATUS)) {
        $status = $progress >= 100 ? 'conseguido' : ($progress > 0 ? 'en_curso' : 'pendiente');
    }
    $note = in_str('note', 1000);

    tx(function () use ($o, $u, $progress, $status, $note) {
        update('objectives', (int)$o['id'], ['progress' => $progress, 'status' => $status, 'updated_at' => now(), 'updated_by' => $u['id']]);
        insert('objective_logs', [
            'objective_id' => (int)$o['id'], 'user_id' => $u['id'], 'progress' => $progress,
            'status' => $status, 'note' => $note, 'created_at' => now(),
        ]);
    });
    return row(objectives_select() . ' WHERE o.id = ?', [(int)$o['id']]);
}

function route_objectives_logs(): array
{
    $u = auth();
    $o = objective_for($u, (int)in_int('id', 0));
    return rows(
        'SELECT l.id, l.progress, l.status, l.note, l.created_at, u.name AS user_name, u.color AS user_color
         FROM objective_logs l LEFT JOIN users u ON u.id = l.user_id
         WHERE l.objective_id = ? ORDER BY l.id DESC LIMIT 50',
        [(int)$o['id']]
    );
}

/** Copia a esta semana los objetivos no conseguidos de la semana anterior. */
function route_objectives_carry(): array
{
    require_post();
    $u = admin();
    $week = week_start(in_date('week', today()));
    $prev = date('Y-m-d', strtotime($week . ' -7 days'));
    $copied = 0;
    tx(function () use ($week, $prev, $u, &$copied) {
        $pending = rows("SELECT o.* FROM objectives o JOIN teams t ON t.id = o.team_id WHERE t.active = 1 AND o.week_start = ? AND o.status NOT IN ('conseguido')", [$prev]);
        foreach ($pending as $o) {
            $exists = val('SELECT id FROM objectives WHERE team_id = ? AND week_start = ? AND title = ?', [$o['team_id'], $week, $o['title']]);
            if ($exists) {
                continue;
            }
            insert('objectives', [
                'team_id' => (int)$o['team_id'], 'area' => $o['area'], 'title' => $o['title'],
                'description' => $o['description'], 'week_start' => $week, 'progress' => (int)$o['progress'],
                'status' => (int)$o['progress'] > 0 ? 'en_curso' : 'pendiente',
                'created_by' => $u['id'], 'created_at' => now(),
            ]);
            $copied++;
        }
    });
    return ['copied' => $copied, 'from_week' => $prev, 'week' => $week];
}

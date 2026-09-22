<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function shift_open_for(int $uid, bool $lock = false): ?array
{
    return row("SELECT * FROM shifts WHERE user_id = ? AND status <> 'closed' ORDER BY id DESC LIMIT 1" . ($lock ? ' FOR UPDATE' : ''), [$uid]);
}

/** Estado calculado de una jornada en el instante $at (tiempos en segundos). */
function shift_view(?array $s, ?int $at = null): ?array
{
    if (!$s) {
        return null;
    }
    $at = $at ?? time();
    $in = strtotime($s['clock_in']);
    $end = $s['clock_out'] ? strtotime($s['clock_out']) : $at;
    $currentPause = ($s['status'] === 'paused' && $s['pause_started_at']) ? max(0, $at - strtotime($s['pause_started_at'])) : 0;
    $paused = (int)$s['paused_seconds'];
    $worked = ($s['status'] === 'closed' && $s['worked_seconds'] !== null)
        ? (int)$s['worked_seconds']
        : max(0, $end - $in - $paused - $currentPause);

    return [
        'id'                    => (int)$s['id'],
        'user_id'               => (int)$s['user_id'],
        'status'                => $s['status'],
        'work_date'             => $s['work_date'],
        'clock_in'              => $s['clock_in'],
        'clock_out'             => $s['clock_out'],
        'pauses_count'          => (int)$s['pauses_count'],
        'paused_seconds'        => $paused + $currentPause,
        'current_pause_seconds' => $currentPause,
        'worked_seconds'        => $worked,
        'note'                  => $s['note'],
        'closed_by_admin'       => !empty($s['closed_by']),
        'stale'                 => $s['status'] !== 'closed' && $s['work_date'] < today(),
    ];
}

function close_shift(array $s, int $at, ?int $closedBy, string $note = ''): void
{
    $paused = (int)$s['paused_seconds'];
    if ($s['status'] === 'paused' && $s['pause_started_at']) {
        $paused += max(0, $at - strtotime($s['pause_started_at']));
    }
    $worked = max(0, $at - strtotime($s['clock_in']) - $paused);
    update('shifts', (int)$s['id'], [
        'status'           => 'closed',
        'clock_out'        => date('Y-m-d H:i:s', $at),
        'pause_started_at' => null,
        'paused_seconds'   => $paused,
        'worked_seconds'   => $worked,
        'closed_by'        => $closedBy,
        'note'             => $note !== '' ? $note : (string)$s['note'],
    ]);
}

function worked_seconds_range(int $uid, string $from, string $to): int
{
    $total = (int)val("SELECT COALESCE(SUM(worked_seconds), 0) FROM shifts WHERE user_id = ? AND status = 'closed' AND work_date BETWEEN ? AND ?", [$uid, $from, $to]);
    $open = shift_open_for($uid);
    if ($open && $open['work_date'] >= $from && $open['work_date'] <= $to) {
        $total += shift_view($open)['worked_seconds'];
    }
    return $total;
}

/**
 * En un acceso por Grupos con varias personas, cada una puede fichar (o
 * consultar) por la compañera que ya ha entrado con ella en esta sesión,
 * sin tener que cambiar quién es la autora activa para ello.
 */
function shift_target_id(array $me): int
{
    $targetId = in_int('user_id');
    if (!$targetId || $targetId === $me['id']) {
        return $me['id'];
    }
    if (!in_array($targetId, session_uids(), true)) {
        throw new ApiError('Esa persona no ha entrado en esta sesión.', 403);
    }
    return $targetId;
}

function route_shifts_status(): array
{
    $u = auth();
    return route_shifts_status_for(shift_target_id($u));
}

function route_shifts_action(): array
{
    require_post();
    $u = auth();
    $uid = shift_target_id($u);
    $action = in_str('action', 10);
    if (!in_array($action, ['in', 'pause', 'resume', 'out'], true)) {
        throw new ApiError('Acción de fichaje no válida.');
    }

    tx(function () use ($uid, $action) {
        $open = shift_open_for($uid, true);
        $t = time();
        $now = date('Y-m-d H:i:s', $t);

        if ($action === 'in') {
            if ($open) {
                throw new ApiError('Ya tiene una jornada abierta. Ficha la salida antes de iniciar otra.', 409);
            }
            $shiftId = insert('shifts', [
                'user_id' => $uid, 'work_date' => date('Y-m-d', $t), 'clock_in' => $now,
                'status' => 'working', 'paused_seconds' => 0, 'pauses_count' => 0, 'note' => '',
            ]);
        } elseif ($action === 'pause') {
            if (!$open || $open['status'] !== 'working') {
                throw new ApiError('Solo se puede pausar una jornada en curso.', 409);
            }
            $shiftId = (int)$open['id'];
            update('shifts', $shiftId, ['status' => 'paused', 'pause_started_at' => $now, 'pauses_count' => (int)$open['pauses_count'] + 1]);
        } elseif ($action === 'resume') {
            if (!$open || $open['status'] !== 'paused') {
                throw new ApiError('No tiene ninguna pausa activa.', 409);
            }
            $shiftId = (int)$open['id'];
            $add = max(0, $t - strtotime((string)$open['pause_started_at']));
            update('shifts', $shiftId, ['status' => 'working', 'pause_started_at' => null, 'paused_seconds' => (int)$open['paused_seconds'] + $add]);
        } else {
            if (!$open) {
                throw new ApiError('No tiene ninguna jornada abierta.', 409);
            }
            $shiftId = (int)$open['id'];
            close_shift($open, $t, null);
        }

        insert('shift_events', [
            'shift_id' => $shiftId, 'user_id' => $uid, 'type' => $action,
            'created_at' => $now, 'ip' => client_ip(), 'note' => '',
        ]);
    });

    return route_shifts_status_for($uid);
}

function route_shifts_status_for(int $uid): array
{
    $today = today();
    return [
        'user_id'       => $uid,
        'shift'         => shift_view(shift_open_for($uid)),
        'today_seconds' => worked_seconds_range($uid, $today, $today),
        'week_seconds'  => worked_seconds_range($uid, week_start(), $today),
        'server_ts'     => time(),
    ];
}

function shifts_query(string $from, string $to, ?int $userId): array
{
    $sql = 'SELECT s.*, u.name AS user_name, u.color AS user_color FROM shifts s JOIN users u ON u.id = s.user_id WHERE s.work_date BETWEEN ? AND ?';
    $params = [$from, $to];
    if ($userId) {
        $sql .= ' AND s.user_id = ?';
        $params[] = $userId;
    }
    $sql .= ' ORDER BY s.work_date DESC, s.clock_in DESC LIMIT 2000';

    $t = time();
    $list = [];
    $totals = [];
    foreach (rows($sql, $params) as $r) {
        $v = shift_view($r, $t);
        $v['user_name'] = $r['user_name'];
        $v['user_color'] = $r['user_color'];
        $list[] = $v;

        $k = $v['user_id'];
        if (!isset($totals[$k])) {
            $totals[$k] = ['user_id' => $k, 'user_name' => $r['user_name'], 'user_color' => $r['user_color'], 'shifts' => 0, 'days' => [], 'worked_seconds' => 0, 'paused_seconds' => 0, 'open' => 0];
        }
        $totals[$k]['shifts']++;
        $totals[$k]['days'][$v['work_date']] = true;
        $totals[$k]['worked_seconds'] += $v['worked_seconds'];
        $totals[$k]['paused_seconds'] += $v['paused_seconds'];
        if ($v['status'] !== 'closed') {
            $totals[$k]['open']++;
        }
    }
    foreach ($totals as &$tot) {
        $tot['days'] = count($tot['days']);
    }
    unset($tot);
    usort($totals, function ($a, $b) { return strcmp($a['user_name'], $b['user_name']); });

    return ['from' => $from, 'to' => $to, 'shifts' => $list, 'totals' => array_values($totals), 'server_ts' => $t];
}

function route_shifts_mine(): array
{
    $u = auth();
    $from = in_date('from', date('Y-m-d', strtotime('-30 days')));
    $to = in_date('to', today());
    return shifts_query($from, $to, $u['id']);
}

function route_shifts_list(): array
{
    admin();
    $from = in_date('from', today());
    $to = in_date('to', $from);
    if ($to < $from) {
        [$from, $to] = [$to, $from];
    }
    return shifts_query($from, $to, in_int('user_id'));
}

/** Dirección cierra una jornada olvidada indicando la hora real de salida. */
function route_shifts_close(): array
{
    require_post();
    $me = admin();
    $s = row('SELECT * FROM shifts WHERE id = ?', [(int)in_int('id', 0)]);
    if (!$s) {
        throw new ApiError('Jornada no encontrada.', 404);
    }
    if ($s['status'] === 'closed') {
        throw new ApiError('Esta jornada ya está cerrada.', 409);
    }
    $out = in_datetime('clock_out', now());
    $at = strtotime($out);
    if ($at <= strtotime($s['clock_in'])) {
        throw new ApiError('La hora de salida debe ser posterior a la de entrada.');
    }
    if ($at > time() + 60) {
        throw new ApiError('La hora de salida no puede estar en el futuro.');
    }
    $note = in_str('note', 255) ?: 'Cierre realizado por Dirección';
    tx(function () use ($s, $at, $me, $note) {
        close_shift($s, $at, $me['id'], $note);
        insert('shift_events', [
            'shift_id' => (int)$s['id'], 'user_id' => (int)$s['user_id'], 'type' => 'out',
            'created_at' => now(), 'ip' => client_ip(), 'note' => $note,
        ]);
    });
    return shift_view(row('SELECT * FROM shifts WHERE id = ?', [(int)$s['id']]));
}

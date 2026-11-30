<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

/**
 * Vista de la persona usuaria (lectura fácil): su ficha básica, su preparador/a,
 * su próxima cita, los objetivos de su plan y sus logros en el taller.
 */
function route_me_summary(): array
{
    $u = require_role('user');
    $clientId = $u['client_id'];
    $c = $clientId ? row('SELECT id, name, program, workshop, active, profile_enc FROM clients WHERE id = ?', [$clientId]) : null;
    if (!$c || !(int)$c['active']) {
        return ['linked' => false, 'name' => $u['name']];
    }
    $profile = unseal_json($c['profile_enc']);

    $ipi = row('SELECT data_enc, status, next_appointment FROM ipis WHERE client_id = ?', [$clientId]);
    $phases = [];
    if ($ipi) {
        foreach ((unseal_json($ipi['data_enc'])['phases'] ?? []) as $i => $p) {
            if (!is_array($p) || trim((string)($p['objective'] ?? '')) === '') {
                continue;
            }
            $phases[] = ['n' => $i + 1, 'objective' => (string)$p['objective'], 'status' => (string)($p['status'] ?? 'pendiente')];
        }
    }

    $sessions = array_map(function ($r) {
        return ['date' => $r['intervention_date'], 'workshop' => $r['workshop'], 'autonomy' => (int)$r['autonomy']];
    }, rows(
        'SELECT intervention_date, workshop, autonomy FROM interventions WHERE client_id = ? AND autonomy IS NOT NULL ORDER BY intervention_date DESC, id DESC LIMIT 6',
        [$clientId]
    ));

    return [
        'linked'           => true,
        'name'             => $c['name'],
        'program'          => $c['program'],
        'workshop'         => $c['workshop'],
        'hobbies'          => (string)($profile['hobbies']['hobbies'] ?? ''),
        'preparers'        => rows(
            'SELECT DISTINCT u.id, u.name, u.color FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN users u ON u.id = tm.user_id
             WHERE t.client_id = ? AND t.active = 1 AND u.active = 1 ORDER BY u.name',
            [$clientId]
        ),
        'next_appointment' => $ipi['next_appointment'] ?? null,
        'plan_status'      => $ipi['status'] ?? null,
        'objectives'       => $phases,
        'sessions'         => $sessions,
    ];
}

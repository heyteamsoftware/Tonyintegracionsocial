<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

require_once __DIR__ . '/interventions.php';
require_once __DIR__ . '/clients.php';

/*
 * Apoyo natural / docente de taller: consulta las necesidades de apoyo de las
 * personas usuarias de su taller (no los datos personales, económicos ni la
 * entrevista) y deja feedback técnico sobre las sesiones.
 */

function support_user(): array
{
    $u = require_role('support');
    if (($u['workshop'] ?? '') === '') {
        throw new ApiError('Tu cuenta no tiene taller asignado. Pide a la docente que lo indique.', 409);
    }
    return $u;
}

function support_card(array $c): array
{
    $c = client_open($c);
    $profile = unseal_json($c['profile_enc']);
    $health = $profile['health'] ?? [];
    $id = (int)$c['id'];
    return [
        'id'                => $id,
        'name'              => $c['name'],
        'code'              => $c['code'],
        'program'           => $c['program'],
        'workshop'          => $c['workshop'],
        'communication'     => $c['communication'],
        'support_needs'     => $c['support_needs'],
        'job_impact'        => is_array($health) ? ($health['job_impact'] ?? '') : '',
        'technical_aids'    => is_array($health) ? ($health['technical_aids'] ?? '') : '',
        'saac'              => is_array($health) ? ($health['saac'] ?? '') : '',
        'allergies'         => $c['allergies'],
        'medication'        => $c['medication'],
        'emergency_contact' => $c['emergency_contact'],
        'crisis_signs'      => $c['crisis_signs'],
        'crisis_triggers'   => $c['crisis_triggers'],
        'crisis_protocol'   => $c['crisis_protocol'],
        'crisis_avoid'      => $c['crisis_avoid'],
        'preparers'         => array_column(rows(
            'SELECT DISTINCT u.name FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN users u ON u.id = tm.user_id
             WHERE t.client_id = ? AND t.active = 1 AND u.active = 1 ORDER BY u.name',
            [$id]
        ), 'name'),
        'last_autonomy'     => ($a = val('SELECT autonomy FROM interventions WHERE client_id = ? AND autonomy IS NOT NULL ORDER BY intervention_date DESC, id DESC LIMIT 1', [$id])) !== null ? (int)$a : null,
    ];
}

function route_support_clients(): array
{
    $u = support_user();
    return array_map('support_card', rows('SELECT * FROM clients WHERE active = 1 AND workshop = ? ORDER BY name', [$u['workshop']]));
}

function route_support_client(): array
{
    $u = support_user();
    $id = (int)in_int('id', 0);
    if (!support_can_see($u, $id)) {
        throw new ApiError('Esta persona usuaria no está en tu taller.', 403);
    }
    $card = support_card(row('SELECT * FROM clients WHERE id = ?', [$id]));
    $card['entries'] = array_map(function ($r) {
        $v = intervention_view($r);
        $v['evaluation'] = null;
        return $v;
    }, rows(intervention_select() . ' WHERE i.client_id = ? ORDER BY i.intervention_date DESC, i.id DESC LIMIT 30', [$id]));
    return $card;
}

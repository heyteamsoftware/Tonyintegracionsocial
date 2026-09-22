<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

const CLIENT_TEXT_FIELDS = [
    'general_info', 'communication', 'interests', 'support_needs',
    'allergies', 'medication', 'health_notes',
    'emergency_contact', 'crisis_signs', 'crisis_triggers', 'crisis_protocol', 'crisis_avoid',
];

function route_clients_list(): array
{
    $u = auth();
    $sql = 'SELECT id, code, name, birth_date, group_name, active, allergies, medication, support_needs FROM clients';
    if ($u['role'] !== 'admin') {
        $sql .= ' WHERE active = 1 AND id IN (' . id_list(worker_client_ids($u['id'])) . ')';
    }
    $sql .= ' ORDER BY active DESC, name';

    $members = team_members_map();
    $teamsByClient = [];
    foreach (rows('SELECT id, name, color, client_id FROM teams WHERE active = 1 AND client_id IS NOT NULL ORDER BY name') as $t) {
        $teamsByClient[(int)$t['client_id']][] = [
            'id' => (int)$t['id'], 'name' => $t['name'], 'color' => $t['color'],
            'members' => $members[(int)$t['id']] ?? [],
        ];
    }

    $out = [];
    foreach (rows($sql) as $c) {
        $out[] = [
            'id'              => (int)$c['id'],
            'code'            => $c['code'],
            'name'            => $c['name'],
            'birth_date'      => $c['birth_date'],
            'group_name'      => $c['group_name'],
            'active'          => (bool)$c['active'],
            'has_allergies'   => trim((string)$c['allergies']) !== '',
            'has_medication'  => trim((string)$c['medication']) !== '',
            'support_summary' => excerpt($c['support_needs'], 140),
            'teams'           => $teamsByClient[(int)$c['id']] ?? [],
        ];
    }
    return $out;
}

function route_clients_get(): array
{
    $u = auth();
    $id = (int)in_int('id', 0);
    $c = row('SELECT * FROM clients WHERE id = ?', [$id]);
    if (!$c) {
        throw new ApiError('Ficha no encontrada.', 404);
    }
    if (!can_access_client($u, $id) || ($u['role'] !== 'admin' && !(int)$c['active'])) {
        throw new ApiError('Este usuario no está asignado a tu cuadrilla.', 403);
    }
    $c['id'] = (int)$c['id'];
    $c['active'] = (bool)$c['active'];

    $members = team_members_map();
    $teams = rows('SELECT id, name, color FROM teams WHERE active = 1 AND client_id = ? ORDER BY name', [$id]);
    foreach ($teams as &$t) {
        $t['members'] = $members[(int)$t['id']] ?? [];
    }
    unset($t);
    $c['teams'] = $teams;

    $teamIds = array_column($teams, 'id');
    $c['objectives'] = $teamIds
        ? rows('SELECT id, team_id, title, area, progress, status FROM objectives WHERE week_start = ? AND team_id IN (' . id_list($teamIds) . ') ORDER BY id', [week_start()])
        : [];

    $c['recent'] = rows(
        'SELECT i.id, i.intervention_date AS date, i.type, i.achievement, i.highlighted, LEFT(i.description, 220) AS excerpt, u.name AS user_name, u.color AS user_color
         FROM interventions i JOIN users u ON u.id = i.user_id
         WHERE i.client_id = ? ORDER BY i.intervention_date DESC, i.id DESC LIMIT 6',
        [$id]
    );
    return $c;
}

function route_clients_save(): array
{
    require_post();
    admin();
    $id = in_int('id');
    $data = [
        'code'       => in_str('code', 20),
        'name'       => need(in_str('name', 120), 'El nombre del usuario es obligatorio.'),
        'birth_date' => in_date('birth_date'),
        'group_name' => in_str('group_name', 80),
        'updated_at' => now(),
    ];
    foreach (CLIENT_TEXT_FIELDS as $f) {
        $data[$f] = in_str($f, 6000);
    }
    if ($id) {
        if (!val('SELECT id FROM clients WHERE id = ?', [$id])) {
            throw new ApiError('Ficha no encontrada.', 404);
        }
        update('clients', $id, $data);
    } else {
        $data['active'] = 1;
        $data['created_at'] = now();
        $id = insert('clients', $data);
    }
    return ['id' => $id];
}

function route_clients_toggle(): array
{
    require_post();
    admin();
    $id = (int)in_int('id', 0);
    $active = val('SELECT active FROM clients WHERE id = ?', [$id]);
    if ($active === null) {
        throw new ApiError('Ficha no encontrada.', 404);
    }
    q('UPDATE clients SET active = ?, updated_at = ? WHERE id = ?', [(int)$active ? 0 : 1, now(), $id]);
    return ['id' => $id, 'active' => !(int)$active];
}

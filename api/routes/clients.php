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
// Datos de salud y de contacto: se guardan cifrados.
const CLIENT_SECRET_FIELDS = ['allergies', 'medication', 'health_notes', 'emergency_contact'];

function client_open(array $c): array
{
    foreach (CLIENT_SECRET_FIELDS as $f) {
        if (array_key_exists($f, $c)) {
            $c[$f] = unseal($c[$f]);
        }
    }
    return $c;
}

/** Binomios activos de cada persona usuaria: client_id => [{id, name, color, members}]. */
function client_teams_map(): array
{
    $members = team_members_map();
    $map = [];
    foreach (rows('SELECT id, name, color, client_id FROM teams WHERE active = 1 AND client_id IS NOT NULL ORDER BY name') as $t) {
        $map[(int)$t['client_id']][] = [
            'id' => (int)$t['id'], 'name' => $t['name'], 'color' => $t['color'],
            'members' => $members[(int)$t['id']] ?? [],
        ];
    }
    return $map;
}

function route_clients_list(): array
{
    $u = staff();
    $sql = 'SELECT c.id, c.code, c.name, c.birth_date, c.group_name, c.program, c.workshop, c.active, c.allergies, c.medication, c.support_needs,
                   i.status AS ipi_status, i.phases_done, iv.status AS interview_status
            FROM clients c
            LEFT JOIN ipis i ON i.client_id = c.id
            LEFT JOIN interviews iv ON iv.client_id = c.id';
    if ($u['role'] !== 'admin') {
        $sql .= ' WHERE c.active = 1 AND c.id IN (' . id_list(worker_client_ids($u['id'])) . ')';
    }
    $sql .= ' ORDER BY c.active DESC, c.name';

    $teamsByClient = client_teams_map();
    $out = [];
    foreach (rows($sql) as $c) {
        $c = client_open($c);
        $out[] = [
            'id'               => (int)$c['id'],
            'code'             => $c['code'],
            'name'             => $c['name'],
            'birth_date'       => $c['birth_date'],
            'group_name'       => $c['group_name'],
            'program'          => $c['program'],
            'workshop'         => $c['workshop'],
            'active'           => (bool)$c['active'],
            'has_allergies'    => trim($c['allergies']) !== '',
            'has_medication'   => trim($c['medication']) !== '',
            'support_summary'  => excerpt($c['support_needs'], 140),
            'ipi_status'       => $c['ipi_status'],
            'phases_done'      => (int)$c['phases_done'],
            'interview_status' => $c['interview_status'],
            'teams'            => $teamsByClient[(int)$c['id']] ?? [],
        ];
    }
    return $out;
}

function route_clients_get(): array
{
    $u = staff();
    $id = client_for($u, 'id');
    $c = client_open(row('SELECT * FROM clients WHERE id = ?', [$id]));
    $c['id'] = (int)$c['id'];
    $c['active'] = (bool)$c['active'];
    $c['profile'] = unseal_json($c['profile_enc']);
    unset($c['profile_enc']);

    $c['teams'] = client_teams_map()[$id] ?? [];
    $teamIds = array_column($c['teams'], 'id');
    $c['objectives'] = $teamIds
        ? rows('SELECT id, team_id, title, area, progress, status FROM objectives WHERE week_start = ? AND team_id IN (' . id_list($teamIds) . ') ORDER BY id', [week_start()])
        : [];
    $c['recent'] = rows(
        'SELECT i.id, i.intervention_date AS date, i.type, i.workshop, i.autonomy, i.achievement, i.highlighted, LEFT(i.description, 220) AS excerpt, u.name AS user_name, u.color AS user_color
         FROM interventions i JOIN users u ON u.id = i.user_id
         WHERE i.client_id = ? ORDER BY i.intervention_date DESC, i.id DESC LIMIT 6',
        [$id]
    );
    $c['ipi_status'] = val('SELECT status FROM ipis WHERE client_id = ?', [$id]);
    $c['interview_status'] = val('SELECT status FROM interviews WHERE client_id = ?', [$id]);
    return $c;
}

/**
 * Alta y perfilado (Módulo 1): la docente o las preparadoras. Cuando da el alta
 * una preparadora, la persona queda vinculada a su binomio.
 */
function route_clients_save(): array
{
    require_post();
    $u = staff();
    $id = in_int('id');
    if ($id) {
        $id = client_for($u, 'id');
    }
    $program = in_str('program', 10);
    $workshop = in_str('workshop', 20);
    $data = [
        'code'        => in_str('code', 20),
        'name'        => need(in_str('name', 120), 'El nombre de la persona usuaria es obligatorio.'),
        'birth_date'  => in_date('birth_date'),
        'group_name'  => in_str('group_name', 80),
        'program'     => isset(PROGRAMS[$program]) ? $program : 'IFC+21',
        'workshop'    => isset(WORKSHOPS[$workshop]) ? $workshop : '',
        'profile_enc' => seal_json(in_tree('profile')),
        'updated_at'  => now(),
    ];
    foreach (CLIENT_TEXT_FIELDS as $f) {
        $v = in_str($f, 6000);
        $data[$f] = in_array($f, CLIENT_SECRET_FIELDS, true) ? seal($v) : $v;
    }
    if ($id) {
        update('clients', $id, $data);
    } else {
        $data['active'] = 1;
        $data['created_at'] = now();
        $id = tx(function () use ($data, $u) {
            $id = insert('clients', $data);
            if ($u['role'] === 'worker') {
                link_client_to_worker($u['id'], $id, $data['name']);
            }
            return $id;
        });
    }
    return ['id' => $id];
}

/**
 * Binomio de la preparadora sin persona asignada, o uno nuevo con ella y sus
 * compañeras de binomio. La docente puede reorganizarlo después en «Binomios».
 */
function link_client_to_worker(int $uid, int $clientId, string $name): void
{
    $free = val(
        'SELECT t.id FROM teams t JOIN team_members tm ON tm.team_id = t.id
         WHERE tm.user_id = ? AND t.active = 1 AND t.client_id IS NULL ORDER BY t.id LIMIT 1',
        [$uid]
    );
    if ($free) {
        q('UPDATE teams SET client_id = ? WHERE id = ?', [$clientId, (int)$free]);
        return;
    }
    $mates = array_map('intval', array_column(rows(
        'SELECT DISTINCT tm2.user_id FROM team_members tm
         JOIN teams t ON t.id = tm.team_id AND t.active = 1
         JOIN team_members tm2 ON tm2.team_id = t.id
         JOIN users u ON u.id = tm2.user_id AND u.active = 1
         WHERE tm.user_id = ?',
        [$uid]
    ), 'user_id'));
    $teamName = 'Binomio · ' . $name;
    $teamId = insert('teams', [
        'name'       => function_exists('mb_substr') ? mb_substr($teamName, 0, 80) : substr($teamName, 0, 80),
        'client_id'  => $clientId,
        'color'      => USER_COLORS[(int)val('SELECT COUNT(*) FROM teams') % count(USER_COLORS)],
        'active'     => 1,
        'created_at' => now(),
    ]);
    foreach (array_unique(array_merge([$uid], $mates)) as $m) {
        insert('team_members', ['team_id' => $teamId, 'user_id' => $m]);
    }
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

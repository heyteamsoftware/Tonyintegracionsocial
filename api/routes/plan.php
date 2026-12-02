<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

/*
 * Plan de acción del curso (lo redacta el binomio): grado de empleabilidad,
 * objetivos y actividades detalladas, del preparador/a o derivadas a una
 * entidad externa. Se guarda cifrado.
 */

const PLAN_ACTIVITY_TYPES = ['prep', 'ext'];
const PLAN_LEVELS = ['bajo', 'medio_bajo', 'medio_alto', 'alto'];

function plan_view(int $clientId): array
{
    $r = row('SELECT p.*, u.name AS updated_by_name FROM action_plans p LEFT JOIN users u ON u.id = p.updated_by WHERE p.client_id = ?', [$clientId]);
    return [
        'client_id'       => $clientId,
        'exists'          => (bool)$r,
        'data'            => (object)($r ? unseal_json($r['data_enc']) : []),
        'updated_at'      => $r['updated_at'] ?? null,
        'updated_by_name' => $r['updated_by_name'] ?? null,
    ];
}

function route_plan_get(): array
{
    $u = staff();
    return plan_view(client_for($u));
}

function route_plan_save(): array
{
    require_post();
    $u = staff();
    $id = client_for($u);
    $data = in_tree('data', 400000);

    $emp = is_array($data['employability'] ?? null) ? $data['employability'] : [];
    if (isset($emp['level']) && !in_array($emp['level'], PLAN_LEVELS, true)) {
        unset($emp['level']);
    }
    $objectives = [];
    foreach (is_array($data['objectives'] ?? null) ? $data['objectives'] : [] as $o) {
        if (is_array($o) && trim((string)($o['text'] ?? '')) !== '' && is_string($o['id'] ?? null)) {
            $objectives[] = $o;
        }
    }
    $ids = array_column($objectives, 'id');
    $activities = [];
    foreach (is_array($data['activities'] ?? null) ? $data['activities'] : [] as $a) {
        if (!is_array($a)) {
            continue;
        }
        $a['type'] = in_array($a['type'] ?? '', PLAN_ACTIVITY_TYPES, true) ? $a['type'] : 'prep';
        if (trim((string)($a['name'] ?? '')) === '') {
            throw new ApiError('Cada actividad necesita un nombre o título.');
        }
        if ($a['type'] === 'ext' && trim((string)($a['entity'] ?? '')) === '') {
            throw new ApiError('Indica el nombre de la entidad en cada derivación.');
        }
        $a['objectives'] = array_values(array_intersect(is_array($a['objectives'] ?? null) ? $a['objectives'] : [], $ids));
        $activities[] = $a;
    }

    $clean = ['employability' => $emp, 'objectives' => $objectives, 'activities' => $activities];
    q(
        'INSERT INTO action_plans (client_id, data_enc, updated_by, updated_at) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE data_enc = VALUES(data_enc), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)',
        [$id, seal_json($clean), $u['id'], now()]
    );
    return plan_view($id);
}

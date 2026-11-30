<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function intervention_select(): string
{
    return 'SELECT i.*, u.name AS user_name, u.color AS user_color, c.name AS client_name, c.code AS client_code,
                   t.name AS team_name, o.title AS objective_title,
                   e.id AS eval_id, e.c_objectivity, e.c_relevance, e.c_language, e.c_completeness, e.score, e.feedback,
                   e.created_at AS evaluated_at, e.updated_at AS eval_updated_at, ev.name AS evaluator_name
            FROM interventions i
            JOIN users u ON u.id = i.user_id
            JOIN clients c ON c.id = i.client_id
            LEFT JOIN teams t ON t.id = i.team_id
            LEFT JOIN objectives o ON o.id = i.objective_id
            LEFT JOIN evaluations e ON e.intervention_id = i.id
            LEFT JOIN users ev ON ev.id = e.evaluator_id';
}

function json_list(?string $json): array
{
    $v = json_decode((string)$json, true);
    return is_array($v) ? $v : [];
}

function intervention_view(array $r): array
{
    return [
        'id'              => (int)$r['id'],
        'user_id'         => (int)$r['user_id'],
        'user_name'       => $r['user_name'],
        'user_color'      => $r['user_color'],
        'client_id'       => (int)$r['client_id'],
        'client_name'     => $r['client_name'],
        'client_code'     => $r['client_code'],
        'team_id'         => $r['team_id'] !== null ? (int)$r['team_id'] : null,
        'team_name'       => $r['team_name'],
        'objective_id'    => $r['objective_id'] !== null ? (int)$r['objective_id'] : null,
        'objective_title' => $r['objective_title'],
        'date'            => $r['intervention_date'],
        'type'            => $r['type'],
        'duration_min'    => $r['duration_min'] !== null ? (int)$r['duration_min'] : null,
        'description'     => $r['description'],
        'achievement'     => (int)$r['achievement'],
        'workshop'        => $r['workshop'],
        'indicators'      => (object)json_list($r['indicators']),
        'autonomy'        => $r['autonomy'] !== null ? (int)$r['autonomy'] : null,
        'supports'        => json_list($r['supports']),
        'highlighted'     => (bool)$r['highlighted'],
        'has_image'       => !empty($r['image_path']),
        'created_at'      => $r['created_at'],
        'updated_at'      => $r['updated_at'],
        'evaluation'      => $r['eval_id'] ? [
            'objectivity'    => (int)$r['c_objectivity'],
            'relevance'      => (int)$r['c_relevance'],
            'language'       => (int)$r['c_language'],
            'completeness'   => (int)$r['c_completeness'],
            'score'          => (float)$r['score'],
            'feedback'       => $r['feedback'],
            'evaluator_name' => $r['evaluator_name'],
            'evaluated_at'   => $r['eval_updated_at'] ?: $r['evaluated_at'],
        ] : null,
    ];
}

function intervention_by_id(int $id): ?array
{
    $r = row(intervention_select() . ' WHERE i.id = ?', [$id]);
    return $r ? intervention_view($r) : null;
}

function route_interventions_list(): array
{
    $u = auth();
    $where = [];
    $params = [];
    $clientFilter = in_int('client_id');
    if ($u['role'] !== 'admin') {
        // Con persona usuaria indicada: todo su cuaderno (también lo que escribe
        // la compañera de binomio), sin las evaluaciones ajenas.
        if (!$clientFilter || !can_access_client($u, $clientFilter)) {
            $where[] = 'i.user_id = ?';
            $params[] = $u['id'];
        }
    } elseif ($x = in_int('user_id')) {
        $where[] = 'i.user_id = ?';
        $params[] = $x;
    }
    foreach (['client_id' => 'i.client_id', 'team_id' => 'i.team_id'] as $key => $col) {
        if ($x = in_int($key)) {
            $where[] = "$col = ?";
            $params[] = $x;
        }
    }
    $type = in_str('type', 15);
    if (isset(INTERVENTION_TYPES[$type])) {
        $where[] = 'i.type = ?';
        $params[] = $type;
    }
    if ($from = in_date('from')) {
        $where[] = 'i.intervention_date >= ?';
        $params[] = $from;
    }
    if ($to = in_date('to')) {
        $where[] = 'i.intervention_date <= ?';
        $params[] = $to;
    }
    if (in_bool('highlighted')) {
        $where[] = 'i.highlighted = 1';
    }
    $eval = in_str('eval', 10);
    if ($eval === 'pending') {
        $where[] = 'e.id IS NULL';
    } elseif ($eval === 'done') {
        $where[] = 'e.id IS NOT NULL';
    }
    $asc = in_str('order', 4) === 'asc';
    if ($x = in_int('cursor')) {
        $where[] = $asc ? 'i.id > ?' : 'i.id < ?';
        $params[] = $x;
    }
    $limit = min(200, max(1, (int)in_int('limit', 30)));

    $sql = intervention_select()
        . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
        . ' ORDER BY i.id ' . ($asc ? 'ASC' : 'DESC') . ' LIMIT ' . ($limit + 1);
    $list = rows($sql, $params);
    $more = count($list) > $limit;
    if ($more) {
        array_pop($list);
    }
    $items = array_map(function ($r) use ($u) {
        $v = intervention_view($r);
        if ($u['role'] !== 'admin' && $v['user_id'] !== $u['id']) {
            $v['evaluation'] = null;
        }
        return $v;
    }, $list);
    return ['items' => $items, 'has_more' => $more, 'next_cursor' => $more ? end($items)['id'] : null];
}

function route_interventions_get(): array
{
    $u = auth();
    $v = intervention_by_id((int)in_int('id', 0));
    if (!$v) {
        throw new ApiError('Registro no encontrado.', 404);
    }
    if ($u['role'] !== 'admin' && $v['user_id'] !== $u['id']) {
        if (!can_access_client($u, $v['client_id'])) {
            throw new ApiError('No tienes acceso a este registro.', 403);
        }
        // Compañeras de binomio: ven el registro, no la evaluación.
        $v['evaluation'] = null;
    }
    $v['feedback'] = feedback_for_intervention($v['id']);
    return $v;
}

function feedback_for_intervention(int $id): array
{
    return rows(
        'SELECT f.id, f.body, f.created_at, u.name AS author_name, u.workshop AS author_workshop
         FROM feedback f LEFT JOIN users u ON u.id = f.author_id WHERE f.intervention_id = ? ORDER BY f.id',
        [$id]
    );
}

/** Indicadores operativos de la sesión: solo claves y valores conocidos. */
function in_indicators(): string
{
    $out = [];
    foreach (in_tree('indicators') as $k => $v) {
        if (in_array($k, SESSION_INDICATORS, true) && in_array($v, INDICATOR_VALUES, true)) {
            $out[$k] = $v;
        }
    }
    return $out ? (string)json_encode($out) : '';
}

function in_supports(): string
{
    $out = array_values(array_unique(array_filter(in_tree('supports'), function ($s) {
        return is_string($s) && isset(SUPPORT_TECHNIQUES[$s]);
    })));
    return $out ? (string)json_encode($out) : '';
}

function route_interventions_save(): array
{
    require_post();
    $u = auth();
    $id = in_int('id');
    $existing = null;
    if ($id) {
        $existing = row('SELECT i.*, e.id AS eval_id FROM interventions i LEFT JOIN evaluations e ON e.intervention_id = i.id WHERE i.id = ?', [$id]);
        if (!$existing) {
            throw new ApiError('Registro no encontrado.', 404);
        }
        if ((int)$existing['user_id'] !== $u['id']) {
            throw new ApiError('Solo quien redactó el registro puede modificarlo.', 403);
        }
        if ($existing['eval_id']) {
            throw new ApiError('Este registro ya ha sido evaluado y no se puede modificar.', 409);
        }
    }

    $clientId = (int)in_int('client_id', 0);
    if (!$clientId || !val('SELECT id FROM clients WHERE id = ?', [$clientId])) {
        throw new ApiError('Selecciona el usuario atendido.');
    }
    if (!can_access_client($u, $clientId)) {
        throw new ApiError('Ese usuario no está asignado a tu cuadrilla.', 403);
    }
    $date = in_date('date');
    if ($date === null) {
        throw new ApiError('Indica la fecha de la intervención.');
    }
    if ($date > today()) {
        throw new ApiError('La fecha no puede ser posterior a hoy.');
    }
    $type = in_enum('type', INTERVENTION_TYPES, null, 'Selecciona el tipo de intervención.');
    $description = in_str('description', 8000);
    if (str_len($description) < 30) {
        throw new ApiError('La descripción es demasiado breve: detalla la intervención (mínimo 30 caracteres).');
    }
    $achievement = (int)in_int('achievement', 0);
    if (!isset(ACHIEVEMENT_LEVELS[$achievement])) {
        throw new ApiError('Selecciona el nivel de logro.');
    }
    $duration = in_int('duration_min');
    if ($duration !== null && ($duration < 1 || $duration > 720)) {
        $duration = null;
    }
    $autonomy = in_int('autonomy');
    if ($autonomy !== null && !isset(AUTONOMY_LEVELS[$autonomy])) {
        throw new ApiError('El nivel de autonomía no es válido.');
    }
    if ($type === 'taller' && $autonomy === null) {
        throw new ApiError('En una sesión de taller indica el nivel de autonomía.');
    }
    $workshop = in_str('workshop', 20);
    if ($workshop !== '' && !isset(WORKSHOPS[$workshop])) {
        throw new ApiError('Selecciona un taller válido.');
    }
    if ($type === 'taller' && $workshop === '') {
        throw new ApiError('En una sesión de taller indica el taller.');
    }

    $teamId = $u['role'] === 'admin'
        ? val('SELECT id FROM teams WHERE client_id = ? AND active = 1 ORDER BY id LIMIT 1', [$clientId])
        : val('SELECT t.id FROM teams t JOIN team_members tm ON tm.team_id = t.id WHERE tm.user_id = ? AND t.client_id = ? AND t.active = 1 ORDER BY t.id LIMIT 1', [$u['id'], $clientId]);
    $objectiveId = in_int('objective_id');
    if ($objectiveId && !val('SELECT o.id FROM objectives o JOIN teams t ON t.id = o.team_id WHERE o.id = ? AND t.client_id = ?', [$objectiveId, $clientId])) {
        $objectiveId = null;
    }

    $data = [
        'client_id'         => $clientId,
        'team_id'           => $teamId !== null ? (int)$teamId : null,
        'objective_id'      => $objectiveId ?: null,
        'intervention_date' => $date,
        'type'              => $type,
        'duration_min'      => $duration,
        'description'       => $description,
        'achievement'       => $achievement,
        'workshop'          => $workshop,
        'indicators'        => in_indicators(),
        'autonomy'          => $autonomy,
        'supports'          => in_supports(),
        'highlighted'       => in_bool('highlighted') ? 1 : 0,
    ];

    $file = $_FILES['image'] ?? null;
    $newImage = ($file && (int)($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) ? store_image($file) : null;
    if ($newImage) {
        $data['image_path'] = $newImage;
    } elseif ($existing && in_bool('remove_image')) {
        $data['image_path'] = null;
    }

    if ($existing) {
        $data['updated_at'] = now();
        update('interventions', $id, $data);
        if (array_key_exists('image_path', $data) && $existing['image_path']) {
            delete_image($existing['image_path']);
        }
    } else {
        $data['user_id'] = $u['id'];
        $data['created_at'] = now();
        $id = insert('interventions', $data);
    }
    return intervention_by_id($id);
}

function route_interventions_delete(): array
{
    require_post();
    $u = auth();
    $r = row('SELECT i.id, i.user_id, i.image_path, e.id AS eval_id FROM interventions i LEFT JOIN evaluations e ON e.intervention_id = i.id WHERE i.id = ?', [(int)in_int('id', 0)]);
    if (!$r) {
        throw new ApiError('Registro no encontrado.', 404);
    }
    if ($u['role'] !== 'admin') {
        if ((int)$r['user_id'] !== $u['id']) {
            throw new ApiError('Solo quien redactó el registro puede eliminarlo.', 403);
        }
        if ($r['eval_id']) {
            throw new ApiError('Un registro evaluado no se puede eliminar.', 409);
        }
    }
    q('DELETE FROM interventions WHERE id = ?', [(int)$r['id']]);
    delete_image($r['image_path']);
    return ['id' => (int)$r['id']];
}

function route_interventions_image(): void
{
    $u = auth();
    $r = row('SELECT user_id, client_id, image_path FROM interventions WHERE id = ?', [(int)in_int('id', 0)]);
    if (!$r || !$r['image_path']) {
        throw new ApiError('Imagen no encontrada.', 404);
    }
    if ($u['role'] !== 'admin' && (int)$r['user_id'] !== $u['id'] && !can_access_client($u, (int)$r['client_id'])) {
        throw new ApiError('No tienes acceso a esta imagen.', 403);
    }
    send_file(STORAGE_DIR . '/uploads/' . $r['image_path']);
}

/** Rúbrica: cuatro criterios de 1 a 4. Nota = suma / 16 × 10. */
function route_interventions_evaluate(): array
{
    require_post();
    $u = admin();
    $id = (int)in_int('intervention_id', 0);
    if (!val('SELECT id FROM interventions WHERE id = ?', [$id])) {
        throw new ApiError('Registro no encontrado.', 404);
    }
    $scores = [];
    foreach (RUBRIC_CRITERIA as $k) {
        $v = (int)in_int($k, 0);
        if ($v < 1 || $v > 4) {
            throw new ApiError('Puntúa los cuatro criterios de la rúbrica.');
        }
        $scores[$k] = $v;
    }
    $data = [
        'evaluator_id'   => $u['id'],
        'c_objectivity'  => $scores['objectivity'],
        'c_relevance'    => $scores['relevance'],
        'c_language'     => $scores['language'],
        'c_completeness' => $scores['completeness'],
        'score'          => round(array_sum($scores) / 16 * 10, 2),
        'feedback'       => in_str('feedback', 3000),
    ];
    $existing = val('SELECT id FROM evaluations WHERE intervention_id = ?', [$id]);
    if ($existing) {
        $data['updated_at'] = now();
        update('evaluations', (int)$existing, $data);
    } else {
        $data['intervention_id'] = $id;
        $data['created_at'] = now();
        insert('evaluations', $data);
    }
    return intervention_by_id($id);
}

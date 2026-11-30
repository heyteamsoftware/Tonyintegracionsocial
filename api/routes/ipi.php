<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

/*
 * Módulo 3: Plan de Acción / Itinerario Personalizado de Inserción.
 * El contenido (pacto, matriz de 5 fases y firmas) va cifrado en data_enc;
 * estado, fases conseguidas y próxima cita quedan en claro para el panel.
 */

const IPI_SIGNATURE_MAX = 400000;

function ipi_row(int $clientId): ?array
{
    return row(
        'SELECT i.*, v.name AS validated_by_name, u.name AS updated_by_name
         FROM ipis i LEFT JOIN users v ON v.id = i.validated_by LEFT JOIN users u ON u.id = i.updated_by
         WHERE i.client_id = ?',
        [$clientId]
    );
}

function ipi_view(int $clientId): array
{
    $r = ipi_row($clientId);
    $data = $r ? unseal_json($r['data_enc']) : [];
    $team = client_teams_map_for($clientId);
    return [
        'client_id'         => $clientId,
        'client_name'       => (string)val('SELECT name FROM clients WHERE id = ?', [$clientId]),
        'exists'            => (bool)$r,
        'status'            => $r['status'] ?? 'borrador',
        'review_note'       => $r['review_note'] ?? null,
        'pact'              => (object)($data['pact'] ?? []),
        'phases'            => $data['phases'] ?? [],
        'signature_user'    => $data['signature_user'] ?? '',
        'signature_prep'    => $data['signature_prep'] ?? '',
        'signed_at'         => $data['signed_at'] ?? null,
        'phases_done'       => (int)($r['phases_done'] ?? 0),
        'next_appointment'  => $r['next_appointment'] ?? null,
        'submitted_at'      => $r['submitted_at'] ?? null,
        'validated_at'      => $r['validated_at'] ?? null,
        'validated_by_name' => $r['validated_by_name'] ?? null,
        'updated_at'        => $r['updated_at'] ?? null,
        'updated_by_name'   => $r['updated_by_name'] ?? null,
        'preparers'         => $team,
    ];
}

/** Nombres de las preparadoras de los binomios de una persona usuaria. */
function client_teams_map_for(int $clientId): array
{
    return array_column(rows(
        'SELECT DISTINCT u.name FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN users u ON u.id = tm.user_id
         WHERE t.client_id = ? AND t.active = 1 AND u.active = 1 ORDER BY u.name',
        [$clientId]
    ), 'name');
}

function in_signature(string $key): string
{
    $v = input()[$key] ?? '';
    if (!is_string($v) || $v === '') {
        return '';
    }
    if (strlen($v) > IPI_SIGNATURE_MAX || !preg_match('#^data:image/png;base64,[A-Za-z0-9+/=]+$#', $v)) {
        throw new ApiError('La firma no es válida. Vuelve a firmar.');
    }
    return $v;
}

function route_ipi_get(): array
{
    $u = staff();
    return ipi_view(client_for($u));
}

function route_ipi_save(): array
{
    require_post();
    $u = staff();
    $id = client_for($u);
    $current = ipi_row($id);
    $status = $current['status'] ?? 'borrador';
    if ($u['role'] !== 'admin' && in_array($status, ['enviado', 'validado'], true)) {
        throw new ApiError('El plan está ' . ($status === 'enviado' ? 'enviado a validar' : 'validado') . ': pide a la docente que lo devuelva para poder editarlo.', 409);
    }

    $pact = in_tree('pact');
    $phases = array_slice(array_values(in_tree('phases', 131072)), 0, 5);
    $done = 0;
    foreach ($phases as &$p) {
        $p = is_array($p) ? $p : [];
        if (!in_array($p['status'] ?? '', IPI_PHASE_STATUS, true)) {
            $p['status'] = 'pendiente';
        }
        if ($p['status'] === 'conseguido') {
            $done++;
        }
    }
    unset($p);

    $previous = $current ? unseal_json($current['data_enc']) : [];
    $sigUser = in_signature('signature_user');
    $sigPrep = in_signature('signature_prep');
    $signedAt = ($sigUser !== '' && $sigPrep !== '') ? ($previous['signed_at'] ?? now()) : null;
    if ($signedAt && ($sigUser !== ($previous['signature_user'] ?? '') || $sigPrep !== ($previous['signature_prep'] ?? ''))) {
        $signedAt = now();
    }

    $next = $pact['next_appointment'] ?? '';
    $next = is_string($next) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $next) ? $next : null;
    $data = seal_json(['pact' => $pact, 'phases' => $phases, 'signature_user' => $sigUser, 'signature_prep' => $sigPrep, 'signed_at' => $signedAt]);
    $newStatus = $u['role'] === 'admin' ? $status : 'borrador';

    q(
        'INSERT INTO ipis (client_id, data_enc, status, phases_done, next_appointment, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE data_enc = VALUES(data_enc), status = VALUES(status), phases_done = VALUES(phases_done),
           next_appointment = VALUES(next_appointment), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)',
        [$id, $data, $newStatus, $done, $next, $u['id'], now()]
    );
    return ipi_view($id);
}

/** La preparadora envía el plan firmado a la docente para su validación. */
function route_ipi_submit(): array
{
    require_post();
    $u = staff();
    $id = client_for($u);
    $r = ipi_row($id);
    if (!$r) {
        throw new ApiError('Guarda el plan antes de enviarlo.');
    }
    if (in_array($r['status'], ['enviado', 'validado'], true)) {
        throw new ApiError('El plan ya está enviado o validado.', 409);
    }
    $data = unseal_json($r['data_enc']);
    if (empty($data['pact']['start_date'])) {
        throw new ApiError('Indica la fecha de inicio en el pacto antes de enviarlo.');
    }
    if (empty($data['signature_user']) || empty($data['signature_prep'])) {
        throw new ApiError('Faltan las firmas del pacto de inicio (persona usuaria y preparador/a).');
    }
    q("UPDATE ipis SET status = 'enviado', submitted_at = ?, review_note = NULL WHERE client_id = ?", [now(), $id]);
    return ipi_view($id);
}

function route_ipi_review(): array
{
    require_post();
    $u = admin();
    $id = client_for($u);
    $decision = in_enum('decision', ['validar' => 1, 'devolver' => 1], null, 'Indica si validas o devuelves el plan.');
    $note = in_str('note', 2000);
    if (!ipi_row($id)) {
        throw new ApiError('Esta persona usuaria aún no tiene plan.', 404);
    }
    if ($decision === 'devolver' && $note === '') {
        throw new ApiError('Explica qué hay que revisar al devolver el plan.');
    }
    if ($decision === 'validar') {
        q("UPDATE ipis SET status = 'validado', validated_by = ?, validated_at = ?, review_note = ? WHERE client_id = ?", [$u['id'], now(), $note ?: null, $id]);
    } else {
        q("UPDATE ipis SET status = 'devuelto', validated_by = NULL, validated_at = NULL, review_note = ? WHERE client_id = ?", [$note, $id]);
    }
    return ipi_view($id);
}

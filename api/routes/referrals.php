<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

/** Protocolo de derivación externa (4.3). El motivo técnico va cifrado. */
function referral_view(array $r): array
{
    return [
        'id'            => (int)$r['id'],
        'client_id'     => (int)$r['client_id'],
        'origin_center' => $r['origin_center'],
        'technician'    => $r['technician'],
        'target_center' => $r['target_center'],
        'contact'       => $r['contact'],
        'reason'        => unseal($r['reason_enc']),
        'review_date'   => $r['review_date'],
        'status'        => $r['status'],
        'created_by'    => $r['created_by'] !== null ? (int)$r['created_by'] : null,
        'author_name'   => $r['author_name'] ?? null,
        'created_at'    => $r['created_at'],
    ];
}

function referrals_for(int $clientId): array
{
    return array_map('referral_view', rows(
        'SELECT r.*, u.name AS author_name FROM referrals r LEFT JOIN users u ON u.id = r.created_by WHERE r.client_id = ? ORDER BY r.created_at DESC',
        [$clientId]
    ));
}

function route_referrals_list(): array
{
    $u = staff();
    return referrals_for(client_for($u));
}

function route_referrals_save(): array
{
    require_post();
    $u = staff();
    $clientId = client_for($u);
    $id = in_int('id');
    $data = [
        'origin_center' => in_str('origin_center', 160),
        'technician'    => in_str('technician', 120),
        'target_center' => need(in_str('target_center', 160), 'Indica el centro o servicio al que se deriva.'),
        'contact'       => in_str('contact', 200),
        'reason_enc'    => seal(need(in_str('reason', 4000), 'Explica el motivo técnico de la derivación.')),
        'review_date'   => in_date('review_date'),
        'status'        => in_enum('status', REFERRAL_STATUS, 'abierta'),
        'updated_at'    => now(),
    ];
    if ($id) {
        if (!val('SELECT id FROM referrals WHERE id = ? AND client_id = ?', [$id, $clientId])) {
            throw new ApiError('Derivación no encontrada.', 404);
        }
        update('referrals', $id, $data);
    } else {
        $data['client_id'] = $clientId;
        $data['created_by'] = $u['id'];
        $data['created_at'] = now();
        insert('referrals', $data);
    }
    return referrals_for($clientId);
}

function route_referrals_delete(): array
{
    require_post();
    $u = staff();
    $r = row('SELECT id, client_id, created_by FROM referrals WHERE id = ?', [(int)in_int('id', 0)]);
    if (!$r || !can_access_client($u, (int)$r['client_id'])) {
        throw new ApiError('Derivación no encontrada.', 404);
    }
    if ($u['role'] !== 'admin' && (int)$r['created_by'] !== $u['id']) {
        throw new ApiError('Solo quien registró la derivación (o la docente) puede eliminarla.', 403);
    }
    q('DELETE FROM referrals WHERE id = ?', [(int)$r['id']]);
    return referrals_for((int)$r['client_id']);
}

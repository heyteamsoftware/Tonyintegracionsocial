<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

/** Feedback técnico cualitativo del apoyo natural / docente de taller (y de la docente). */
function feedback_access(array $u, int $clientId): void
{
    if ($u['role'] === 'support' ? !support_can_see($u, $clientId) : !can_access_client($u, $clientId)) {
        throw new ApiError('No tienes acceso a esta persona usuaria.', 403);
    }
}

function feedback_list_for(int $clientId): array
{
    return array_map(function ($r) {
        $r['id'] = (int)$r['id'];
        $r['author_id'] = $r['author_id'] !== null ? (int)$r['author_id'] : null;
        $r['intervention_id'] = $r['intervention_id'] !== null ? (int)$r['intervention_id'] : null;
        return $r;
    }, rows(
        'SELECT f.id, f.intervention_id, f.body, f.created_at, f.author_id, u.name AS author_name, u.role AS author_role, u.workshop AS author_workshop,
                i.intervention_date
         FROM feedback f LEFT JOIN users u ON u.id = f.author_id LEFT JOIN interventions i ON i.id = f.intervention_id
         WHERE f.client_id = ? ORDER BY f.created_at DESC',
        [$clientId]
    ));
}

function route_feedback_list(): array
{
    $u = require_role('admin', 'worker', 'support');
    $clientId = (int)in_int('client_id', 0);
    feedback_access($u, $clientId);
    return feedback_list_for($clientId);
}

function route_feedback_add(): array
{
    require_post();
    $u = require_role('admin', 'support');
    $clientId = (int)in_int('client_id', 0);
    feedback_access($u, $clientId);
    $interventionId = in_int('intervention_id');
    if ($interventionId && !val('SELECT id FROM interventions WHERE id = ? AND client_id = ?', [$interventionId, $clientId])) {
        throw new ApiError('Ese registro del cuaderno no corresponde a esta persona usuaria.');
    }
    $body = in_str('body', 3000);
    if (str_len($body) < 5) {
        throw new ApiError('Escribe tu valoración (mínimo 5 caracteres).');
    }
    insert('feedback', [
        'client_id'       => $clientId,
        'intervention_id' => $interventionId ?: null,
        'author_id'       => $u['id'],
        'body'            => $body,
        'created_at'      => now(),
    ]);
    return feedback_list_for($clientId);
}

function route_feedback_delete(): array
{
    require_post();
    $u = require_role('admin', 'support');
    $r = row('SELECT id, client_id, author_id FROM feedback WHERE id = ?', [(int)in_int('id', 0)]);
    if (!$r) {
        throw new ApiError('Valoración no encontrada.', 404);
    }
    if ($u['role'] !== 'admin' && (int)$r['author_id'] !== $u['id']) {
        throw new ApiError('Solo puedes eliminar tus propias valoraciones.', 403);
    }
    q('DELETE FROM feedback WHERE id = ?', [(int)$r['id']]);
    return feedback_list_for((int)$r['client_id']);
}

<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

require_once __DIR__ . '/shifts.php';
require_once __DIR__ . '/announcements.php';

/** Todo lo que necesita la pantalla de inicio de una trabajadora, en una sola llamada. */
function route_worker_home(): array
{
    $u = auth();
    $uid = $u['id'];
    $ws = week_start();
    $teamIds = worker_team_ids($uid);
    $members = team_members_map();

    $teams = [];
    if ($teamIds) {
        $sql = 'SELECT t.id, t.name, t.color, c.id AS client_id, c.name AS client_name, c.code AS client_code, c.group_name, c.allergies, c.medication
                FROM teams t LEFT JOIN clients c ON c.id = t.client_id AND c.active = 1
                WHERE t.id IN (' . id_list($teamIds) . ') ORDER BY t.name';
        foreach (rows($sql) as $t) {
            $teams[] = [
                'id'             => (int)$t['id'],
                'name'           => $t['name'],
                'color'          => $t['color'],
                'client_id'      => $t['client_id'] !== null ? (int)$t['client_id'] : null,
                'client_name'    => $t['client_name'],
                'client_code'    => $t['client_code'],
                'group_name'     => $t['group_name'],
                'has_allergies'  => trim((string)$t['allergies']) !== '',
                'has_medication' => trim((string)$t['medication']) !== '',
                'members'        => $members[(int)$t['id']] ?? [],
            ];
        }
    }

    $objectives = $teamIds ? rows(
        "SELECT o.id, o.title, o.area, o.progress, o.status, o.team_id, t.name AS team_name, c.name AS client_name
         FROM objectives o JOIN teams t ON t.id = o.team_id LEFT JOIN clients c ON c.id = t.client_id
         WHERE o.week_start = ? AND o.team_id IN (" . id_list($teamIds) . ")
         ORDER BY o.status = 'conseguido', o.progress, o.id",
        [$ws]
    ) : [];

    $announcement = row(
        'SELECT a.id, a.title, a.body, a.category, a.pinned, a.created_at FROM announcements a
         WHERE NOT EXISTS (SELECT 1 FROM announcement_reads r WHERE r.announcement_id = a.id AND r.user_id = ?)
         ORDER BY a.pinned DESC, a.created_at DESC LIMIT 1',
        [$uid]
    );

    $avg = val('SELECT AVG(e.score) FROM evaluations e JOIN interventions i ON i.id = e.intervention_id WHERE i.user_id = ?', [$uid]);
    $stats = [
        'today_interventions' => (int)val('SELECT COUNT(*) FROM interventions WHERE user_id = ? AND intervention_date = ?', [$uid, today()]),
        'week_interventions'  => (int)val('SELECT COUNT(*) FROM interventions WHERE user_id = ? AND intervention_date >= ?', [$uid, $ws]),
        'evaluated'           => (int)val('SELECT COUNT(*) FROM evaluations e JOIN interventions i ON i.id = e.intervention_id WHERE i.user_id = ?', [$uid]),
        'avg_score'           => $avg !== null ? round((float)$avg, 2) : null,
        'open_incidents'      => (int)val("SELECT COUNT(*) FROM incidents WHERE user_id = ? AND status <> 'cerrada'", [$uid]),
    ];

    return [
        'clock'        => route_shifts_status(),
        'teams'        => $teams,
        'objectives'   => $objectives,
        'announcement' => $announcement,
        'unread'       => unread_announcements($uid),
        'stats'        => $stats,
        'week_start'   => $ws,
    ];
}

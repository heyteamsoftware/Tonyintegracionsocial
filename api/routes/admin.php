<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

require_once __DIR__ . '/shifts.php';
require_once __DIR__ . '/interventions.php';

/** Panel de supervisión: se consulta cada pocos segundos desde el navegador de Dirección. */
function route_admin_live(): array
{
    admin();
    $t = time();
    $today = date('Y-m-d', $t);

    $closedToday = [];
    foreach (rows("SELECT user_id, SUM(worked_seconds) AS s FROM shifts WHERE status = 'closed' AND work_date = ? GROUP BY user_id", [$today]) as $r) {
        $closedToday[(int)$r['user_id']] = (int)$r['s'];
    }
    $open = [];
    foreach (rows("SELECT * FROM shifts WHERE status <> 'closed' ORDER BY id") as $s) {
        $open[(int)$s['user_id']] = $s;
    }
    $teams = [];
    foreach (rows('SELECT tm.user_id, t.name FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.active = 1 ORDER BY t.name') as $r) {
        $teams[(int)$r['user_id']][] = $r['name'];
    }

    $staff = [];
    $kpis = ['workers_total' => 0, 'working' => 0, 'paused' => 0, 'online' => 0, 'seconds_today' => 0];
    foreach (rows("SELECT id, name, color, position, last_seen_at FROM users WHERE role = 'worker' AND active = 1 ORDER BY name") as $w) {
        $id = (int)$w['id'];
        $shift = isset($open[$id]) ? shift_view($open[$id], $t) : null;
        $seen = $w['last_seen_at'] ? strtotime($w['last_seen_at']) : null;
        $todaySeconds = ($closedToday[$id] ?? 0) + ($shift && $shift['work_date'] === $today ? $shift['worked_seconds'] : 0);
        $item = [
            'id'            => $id,
            'name'          => $w['name'],
            'color'         => $w['color'],
            'teams'         => $teams[$id] ?? [],
            'status'        => $shift ? $shift['status'] : 'offline',
            'shift'         => $shift,
            'today_seconds' => $todaySeconds,
            'online'        => $seen !== null && $t - $seen <= 150,
            'last_seen_at'  => $w['last_seen_at'],
        ];
        $staff[] = $item;
        $kpis['workers_total']++;
        $kpis['seconds_today'] += $todaySeconds;
        if ($item['status'] === 'working') {
            $kpis['working']++;
        } elseif ($item['status'] === 'paused') {
            $kpis['paused']++;
        }
        if ($item['online']) {
            $kpis['online']++;
        }
    }

    $tomorrow = date('Y-m-d', strtotime($today . ' +1 day'));
    $kpis['interventions_today'] = (int)val('SELECT COUNT(*) FROM interventions WHERE created_at >= ? AND created_at < ?', [$today . ' 00:00:00', $tomorrow . ' 00:00:00']);
    $kpis['pending_evaluation'] = (int)val('SELECT COUNT(*) FROM interventions i LEFT JOIN evaluations e ON e.intervention_id = i.id WHERE e.id IS NULL');
    $kpis['open_incidents'] = (int)val("SELECT COUNT(*) FROM incidents WHERE status <> 'cerrada'");
    $kpis['highlighted_week'] = (int)val('SELECT COUNT(*) FROM interventions WHERE highlighted = 1 AND intervention_date >= ?', [date('Y-m-d', strtotime('-6 days', $t))]);

    $feed = array_map('intervention_view', rows(intervention_select() . ' ORDER BY i.id DESC LIMIT 15'));

    $incidents = rows(
        "SELECT i.id, i.title, i.severity, i.category, i.status, i.occurred_at, i.created_at, u.name AS user_name, c.name AS client_name
         FROM incidents i JOIN users u ON u.id = i.user_id LEFT JOIN clients c ON c.id = i.client_id
         WHERE i.status <> 'cerrada'
         ORDER BY FIELD(i.severity, 'critica', 'alta', 'media', 'baja'), i.created_at DESC LIMIT 8"
    );

    $teamProgress = [];
    $sql = "SELECT t.id, t.name, t.color, c.name AS client_name, COUNT(o.id) AS objectives,
                   COALESCE(AVG(o.progress), 0) AS avg_progress, COALESCE(SUM(o.status = 'conseguido'), 0) AS achieved
            FROM teams t
            LEFT JOIN clients c ON c.id = t.client_id
            LEFT JOIN objectives o ON o.team_id = t.id AND o.week_start = ?
            WHERE t.active = 1
            GROUP BY t.id, t.name, t.color, c.name
            ORDER BY t.name";
    foreach (rows($sql, [week_start()]) as $r) {
        $teamProgress[] = [
            'id' => (int)$r['id'], 'name' => $r['name'], 'color' => $r['color'], 'client_name' => $r['client_name'],
            'objectives' => (int)$r['objectives'], 'avg_progress' => (int)round((float)$r['avg_progress']), 'achieved' => (int)$r['achieved'],
        ];
    }

    $activity = rows(
        'SELECT l.id, l.progress, l.status, l.note, l.created_at, u.name AS user_name, o.title, t.name AS team_name
         FROM objective_logs l
         JOIN objectives o ON o.id = l.objective_id
         JOIN teams t ON t.id = o.team_id
         LEFT JOIN users u ON u.id = l.user_id
         ORDER BY l.id DESC LIMIT 8'
    );

    return [
        'server_ts' => $t,
        'kpis'      => $kpis,
        'staff'     => $staff,
        'feed'      => $feed,
        'incidents' => $incidents,
        'teams'     => $teamProgress,
        'activity'  => $activity,
    ];
}

function hours_decimal(int $seconds): string
{
    return number_format($seconds / 3600, 2, ',', '');
}

function hours_clock(int $seconds): string
{
    return sprintf('%d:%02d', intdiv($seconds, 3600), intdiv($seconds % 3600, 60));
}

function csv_cell($v): string
{
    $v = (string)$v;
    // Evita que Excel interprete celdas como fórmulas.
    return ($v !== '' && strpos('=+-@', $v[0]) !== false) ? "'" . $v : $v;
}

function csv_string(array $head, array $data): string
{
    $out = fopen('php://temp', 'r+');
    fputcsv($out, $head, ';', '"', '');
    foreach ($data as $r) {
        fputcsv($out, array_map('csv_cell', $r), ';', '"', '');
    }
    rewind($out);
    $csv = stream_get_contents($out);
    fclose($out);
    return $csv;
}

function csv_output(string $filename, array $head, array $data): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    echo "\xEF\xBB\xBF" . csv_string($head, $data);
    exit;
}

/** Cabecera + filas de un tipo de exportación. Lo comparten el CSV suelto y la copia de seguridad completa. */
function export_rows(string $type, string $from, string $to, ?int $userId): array
{
    $head = [];
    $data = [];

    if ($type === 'interventions') {
        $head = ['ID', 'Fecha', 'Preparador/a', 'Persona usuaria', 'Código', 'Binomio', 'Tipo', 'Taller', 'Puntualidad', 'Asistencia', 'Uniforme / EPIs', 'Herramientas y orden', 'Autonomía (1-4)', 'Apoyos / SAAC', 'Objetivo vinculado', 'Duración (min)', 'Nivel de logro', 'Incidencia destacada', 'Observaciones', 'Imagen', 'Objetividad (1-4)', 'Adecuación (1-4)', 'Lenguaje profesional (1-4)', 'Registro completo (1-4)', 'Nota (0-10)', 'Retroalimentación', 'Evaluado por', 'Registrado el'];
        $sql = intervention_select() . ' WHERE i.intervention_date BETWEEN ? AND ?' . ($userId ? ' AND i.user_id = ?' : '') . ' ORDER BY i.intervention_date, i.id';
        foreach (rows($sql, $userId ? [$from, $to, $userId] : [$from, $to]) as $r) {
            $v = intervention_view($r);
            $e = $v['evaluation'];
            $ind = (array)$v['indicators'];
            $data[] = [
                $v['id'], $v['date'], $v['user_name'], $v['client_name'], $v['client_code'], $v['team_name'],
                INTERVENTION_TYPES[$v['type']] ?? $v['type'], WORKSHOPS[$v['workshop']] ?? '',
                $ind['puntualidad'] ?? '', $ind['asistencia'] ?? '', $ind['uniforme_epis'] ?? '', $ind['herramientas_orden'] ?? '',
                $v['autonomy'] ?? '', implode(', ', array_map(function ($k) { return SUPPORT_TECHNIQUES[$k] ?? $k; }, $v['supports'])),
                $v['objective_title'], $v['duration_min'],
                ACHIEVEMENT_LEVELS[$v['achievement']] ?? '', $v['highlighted'] ? 'Sí' : 'No', $v['description'], $v['has_image'] ? 'Sí' : 'No',
                $e['objectivity'] ?? '', $e['relevance'] ?? '', $e['language'] ?? '', $e['completeness'] ?? '',
                $e ? number_format($e['score'], 2, ',', '') : '', $e['feedback'] ?? '', $e['evaluator_name'] ?? '', $v['created_at'],
            ];
        }
    } elseif ($type === 'shifts') {
        $head = ['ID', 'Fecha', 'Trabajadora', 'Entrada', 'Salida', 'Nº pausas', 'Pausas (h:mm)', 'Horas efectivas (h:mm)', 'Horas efectivas (decimal)', 'Estado', 'Observaciones'];
        $labels = ['working' => 'Trabajando', 'paused' => 'En pausa', 'closed' => 'Cerrada'];
        foreach (shifts_query($from, $to, $userId)['shifts'] as $s) {
            $data[] = [
                $s['id'], $s['work_date'], $s['user_name'], $s['clock_in'], $s['clock_out'] ?? '', $s['pauses_count'],
                hours_clock($s['paused_seconds']), hours_clock($s['worked_seconds']), hours_decimal($s['worked_seconds']),
                $labels[$s['status']] ?? $s['status'], $s['note'],
            ];
        }
    } elseif ($type === 'incidents') {
        $head = ['ID', 'Fecha y hora', 'Trabajadora', 'Usuario IFC+21', 'Gravedad', 'Categoría', 'Título', 'Descripción', 'Actuación realizada', 'Estado', 'Resolución', 'Cerrada por', 'Cerrada el'];
        require_once __DIR__ . '/incidents.php';
        $sql = incidents_select() . ' WHERE i.occurred_at BETWEEN ? AND ?' . ($userId ? ' AND i.user_id = ?' : '') . ' ORDER BY i.occurred_at';
        $params = [$from . ' 00:00:00', $to . ' 23:59:59'];
        if ($userId) {
            $params[] = $userId;
        }
        foreach (rows($sql, $params) as $r) {
            $data[] = [
                $r['id'], $r['occurred_at'], $r['user_name'], $r['client_name'] ?? '', INCIDENT_SEVERITIES[$r['severity']] ?? $r['severity'],
                INCIDENT_CATEGORIES[$r['category']] ?? $r['category'], $r['title'], $r['description'], $r['actions_taken'] ?? '',
                INCIDENT_STATUS[$r['status']] ?? $r['status'], $r['resolution'] ?? '', $r['resolved_by_name'] ?? '', $r['resolved_at'] ?? '',
            ];
        }
    } elseif ($type === 'objectives') {
        $head = ['ID', 'Semana (lunes)', 'Binomio', 'Persona usuaria', 'Área', 'Objetivo', 'Descripción', 'Progreso (%)', 'Estado', 'Última actualización', 'Actualizado por'];
        require_once __DIR__ . '/objectives.php';
        $sql = objectives_select() . ' WHERE o.week_start BETWEEN ? AND ? ORDER BY o.week_start, t.name, o.id';
        foreach (rows($sql, [week_start($from), $to]) as $r) {
            $data[] = [
                $r['id'], $r['week_start'], $r['team_name'], $r['client_name'] ?? '', OBJECTIVE_AREAS[$r['area']] ?? $r['area'], $r['title'],
                $r['description'] ?? '', $r['progress'], OBJECTIVE_STATUS[$r['status']] ?? $r['status'], $r['updated_at'] ?? '', $r['updated_by_name'] ?? '',
            ];
        }
    } elseif ($type === 'companies') {
        $head = ['ID', 'Nombre comercial', 'Razón social', 'CIF', 'Dirección', 'CP', 'Teléfono', 'Email', 'Web', 'Sector', 'Tipo de entidad', 'Nº empleados', 'Gerente / responsable', 'Estado', 'Observación del estado', 'Prospector/a', 'Contactos registrados', 'Último contacto'];
        $sql = 'SELECT c.*, u.name AS prospector_name, (SELECT COUNT(*) FROM company_contacts cc WHERE cc.company_id = c.id) AS n,
                       (SELECT MAX(contact_date) FROM company_contacts cc WHERE cc.company_id = c.id) AS last_contact
                FROM companies c LEFT JOIN users u ON u.id = c.prospector_id ORDER BY c.trade_name';
        foreach (rows($sql) as $c) {
            $data[] = [
                $c['id'], $c['trade_name'], $c['legal_name'], $c['cif'], $c['address'], $c['postal_code'], $c['phone'], $c['email'], $c['web'], $c['sector'],
                ENTITY_TYPES[$c['entity_type']] ?? $c['entity_type'], $c['employees'] ?? '', $c['manager'], COMPANY_STATUS[$c['status']] ?? $c['status'],
                $c['status_note'], $c['prospector_name'] ?? '', $c['n'], $c['last_contact'] ?? '',
            ];
        }
    } else {
        throw new ApiError('Tipo de exportación no válido.');
    }

    return [$head, $data];
}

const EXPORT_TYPES = ['interventions' => 'cuaderno-campo', 'shifts' => 'fichajes', 'incidents' => 'incidencias', 'objectives' => 'objetivos', 'companies' => 'empresas'];

function route_admin_export(): void
{
    admin();
    $type = in_str('type', 20);
    if (!isset(EXPORT_TYPES[$type])) {
        throw new ApiError('Tipo de exportación no válido.');
    }
    $from = in_date('from', date('Y-m-d', strtotime('-30 days')));
    $to = in_date('to', today());
    [$head, $data] = export_rows($type, $from, $to, in_int('user_id'));
    csv_output('alma-talent_' . EXPORT_TYPES[$type] . "_{$from}_{$to}.csv", $head, $data);
}

/** Copia de seguridad completa: un ZIP con los cuatro CSV de todo el histórico. */
function route_admin_backup(): void
{
    admin();
    if (!class_exists('ZipArchive')) {
        throw new ApiError('El servidor no tiene disponible la extensión ZIP.', 500);
    }
    $from = '2000-01-01';
    $to = today();
    $path = tempnam(sys_get_temp_dir(), 'isbk');
    $zip = new ZipArchive();
    if ($zip->open($path, ZipArchive::OVERWRITE) !== true) {
        throw new ApiError('No se ha podido preparar la copia de seguridad.', 500);
    }
    foreach (EXPORT_TYPES as $type => $label) {
        [$head, $data] = export_rows($type, $from, $to, null);
        $csv = "\xEF\xBB\xBF" . csv_string($head, $data);
        $zip->addFromString("{$label}.csv", $csv);
    }
    $zip->close();

    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="alma-talent_copia-seguridad_' . $to . '.zip"');
    readfile($path);
    @unlink($path);
    exit;
}

/** Datos para el informe imprimible (PDF desde el navegador). */
function route_admin_report(): array
{
    admin();
    $from = in_date('from', date('Y-m-d', strtotime('-30 days')));
    $to = in_date('to', today());
    if ($to < $from) {
        [$from, $to] = [$to, $from];
    }
    $userId = in_int('user_id');
    $userFilter = $userId ? ' AND u.id = ' . (int)$userId : '';
    // Sin curso indicado: solo la alumnada activa (comportamiento de siempre).
    // Con curso indicado: esa promoción exacta, esté o no ya archivada.
    $year = in_str('year', 9);
    $yearFilter = $year !== '' ? ' AND u.academic_year = ' . db()->quote($year) : ' AND u.active = 1';

    $summary = [];
    foreach (rows("SELECT u.id, u.name, u.position, u.employee_code FROM users u WHERE u.role = 'worker' $yearFilter $userFilter ORDER BY u.name") as $w) {
        $summary[(int)$w['id']] = $w + [
            'worked_seconds' => 0, 'shifts' => 0, 'days' => 0, 'interventions' => 0, 'highlighted' => 0, 'avg_achievement' => null,
            'evaluated' => 0, 'avg_score' => null, 'incidents' => 0, 'objective_updates' => 0, 'by_type' => array_fill_keys(array_keys(INTERVENTION_TYPES), 0),
        ];
    }
    if (!$summary) {
        return ['from' => $from, 'to' => $to, 'generated_at' => now(), 'summary' => [], 'detail' => null];
    }
    $ids = id_list(array_keys($summary));

    foreach (shifts_query($from, $to, $userId)['totals'] as $tot) {
        if (isset($summary[$tot['user_id']])) {
            $summary[$tot['user_id']]['worked_seconds'] = $tot['worked_seconds'];
            $summary[$tot['user_id']]['shifts'] = $tot['shifts'];
            $summary[$tot['user_id']]['days'] = $tot['days'];
        }
    }
    foreach (rows("SELECT user_id, COUNT(*) AS n, SUM(highlighted) AS h, AVG(achievement) AS a FROM interventions WHERE user_id IN ($ids) AND intervention_date BETWEEN ? AND ? GROUP BY user_id", [$from, $to]) as $r) {
        $s = &$summary[(int)$r['user_id']];
        $s['interventions'] = (int)$r['n'];
        $s['highlighted'] = (int)$r['h'];
        $s['avg_achievement'] = round((float)$r['a'], 2);
        unset($s);
    }
    foreach (rows("SELECT user_id, type, COUNT(*) AS n FROM interventions WHERE user_id IN ($ids) AND intervention_date BETWEEN ? AND ? GROUP BY user_id, type", [$from, $to]) as $r) {
        if (isset($summary[(int)$r['user_id']]['by_type'][$r['type']])) {
            $summary[(int)$r['user_id']]['by_type'][$r['type']] = (int)$r['n'];
        }
    }
    foreach (rows("SELECT i.user_id, COUNT(*) AS n, AVG(e.score) AS s FROM evaluations e JOIN interventions i ON i.id = e.intervention_id WHERE i.user_id IN ($ids) AND i.intervention_date BETWEEN ? AND ? GROUP BY i.user_id", [$from, $to]) as $r) {
        $summary[(int)$r['user_id']]['evaluated'] = (int)$r['n'];
        $summary[(int)$r['user_id']]['avg_score'] = round((float)$r['s'], 2);
    }
    foreach (rows("SELECT user_id, COUNT(*) AS n FROM incidents WHERE user_id IN ($ids) AND occurred_at BETWEEN ? AND ? GROUP BY user_id", [$from . ' 00:00:00', $to . ' 23:59:59']) as $r) {
        $summary[(int)$r['user_id']]['incidents'] = (int)$r['n'];
    }
    foreach (rows("SELECT user_id, COUNT(*) AS n FROM objective_logs WHERE user_id IN ($ids) AND created_at BETWEEN ? AND ? GROUP BY user_id", [$from . ' 00:00:00', $to . ' 23:59:59']) as $r) {
        $summary[(int)$r['user_id']]['objective_updates'] = (int)$r['n'];
    }

    $detail = null;
    if ($userId) {
        $detail = [
            'interventions' => array_map('intervention_view', rows(intervention_select() . ' WHERE i.user_id = ? AND i.intervention_date BETWEEN ? AND ? ORDER BY i.intervention_date, i.id', [$userId, $from, $to])),
            'shifts'        => array_reverse(shifts_query($from, $to, $userId)['shifts']),
        ];
    }

    return ['from' => $from, 'to' => $to, 'generated_at' => now(), 'summary' => array_values($summary), 'detail' => $detail];
}

/** Serie diaria (horas efectivas y registros del diario) para el gráfico del panel. */
function route_admin_trend(): array
{
    admin();
    $days = max(7, min(60, (int)in_int('days', 14)));
    $from = date('Y-m-d', strtotime("-" . ($days - 1) . " days"));
    $to = today();

    $bySeconds = [];
    foreach (rows("SELECT work_date, SUM(worked_seconds) AS s FROM shifts WHERE status = 'closed' AND work_date BETWEEN ? AND ? GROUP BY work_date", [$from, $to]) as $r) {
        $bySeconds[$r['work_date']] = (int)$r['s'];
    }
    $byInterventions = [];
    foreach (rows('SELECT intervention_date, COUNT(*) AS n FROM interventions WHERE intervention_date BETWEEN ? AND ? GROUP BY intervention_date', [$from, $to]) as $r) {
        $byInterventions[$r['intervention_date']] = (int)$r['n'];
    }

    $points = [];
    for ($d = $from; $d <= $to; $d = date('Y-m-d', strtotime($d . ' +1 day'))) {
        $points[] = ['date' => $d, 'worked_seconds' => $bySeconds[$d] ?? 0, 'interventions' => $byInterventions[$d] ?? 0];
    }
    return ['from' => $from, 'to' => $to, 'points' => $points];
}

/**
 * Cuadro de mando de la Agencia: progreso de IPIs por persona usuaria, empresas
 * contactadas y alertas de seguimiento pendientes.
 */
function route_admin_agency(): array
{
    admin();
    $today = today();
    $clients = rows(
        "SELECT c.id, c.name, c.code, c.program, c.workshop, i.status AS ipi_status, i.phases_done, i.next_appointment, iv.status AS interview_status
         FROM clients c LEFT JOIN ipis i ON i.client_id = c.id LEFT JOIN interviews iv ON iv.client_id = c.id
         WHERE c.active = 1 ORDER BY c.name"
    );
    $alerts = [];
    $validated = 0;
    $pending = 0;
    foreach ($clients as &$c) {
        $c['id'] = (int)$c['id'];
        $c['phases_done'] = (int)$c['phases_done'];
        if ($c['ipi_status'] === 'validado') {
            $validated++;
        } elseif ($c['ipi_status'] === 'enviado') {
            $pending++;
            $alerts[] = ['kind' => 'ipi', 'level' => 'amber', 'text' => "Plan de acción de {$c['name']} pendiente de validar", 'href' => "#/usuarios/{$c['id']}?tab=ipi"];
        }
        if ($c['interview_status'] !== 'completa') {
            $alerts[] = ['kind' => 'interview', 'level' => 'gray', 'text' => "Falta completar la entrevista diagnóstica de {$c['name']}", 'href' => "#/usuarios/{$c['id']}?tab=entrevista"];
        }
        if ($c['next_appointment'] && $c['next_appointment'] >= $today && $c['next_appointment'] <= date('Y-m-d', strtotime('+7 days'))) {
            $alerts[] = ['kind' => 'appointment', 'level' => 'blue', 'text' => "Cita con {$c['name']} el " . date('d/m', strtotime($c['next_appointment'])), 'href' => "#/usuarios/{$c['id']}?tab=ipi"];
        }
    }
    unset($c);

    foreach (rows(
        "SELECT r.id, r.client_id, r.target_center, r.review_date, c.name FROM referrals r JOIN clients c ON c.id = r.client_id
         WHERE r.status = 'abierta' AND r.review_date IS NOT NULL AND r.review_date <= ? AND c.active = 1 ORDER BY r.review_date",
        [$today]
    ) as $r) {
        $alerts[] = ['kind' => 'referral', 'level' => 'red', 'text' => "Revisar la derivación de {$r['name']} a {$r['target_center']}", 'href' => "#/usuarios/{$r['client_id']}?tab=derivaciones"];
    }
    foreach (rows(
        "SELECT co.id, co.trade_name, cc.follow_up_date FROM company_contacts cc
         JOIN (SELECT company_id, MAX(id) AS id FROM company_contacts GROUP BY company_id) m ON m.id = cc.id
         JOIN companies co ON co.id = cc.company_id
         WHERE cc.follow_up_date IS NOT NULL AND cc.follow_up_date <= ? AND co.status NOT IN ('no_colabora') ORDER BY cc.follow_up_date",
        [$today]
    ) as $r) {
        $alerts[] = ['kind' => 'company', 'level' => 'red', 'text' => "Seguimiento pendiente con {$r['trade_name']} (" . date('d/m', strtotime($r['follow_up_date'])) . ')', 'href' => "#/empresas/{$r['id']}"];
    }

    $order = ['red' => 0, 'amber' => 1, 'blue' => 2, 'gray' => 3];
    usort($alerts, function ($a, $b) use ($order) { return $order[$a['level']] <=> $order[$b['level']]; });

    $companies = row("SELECT COUNT(*) AS total, SUM(status <> 'en_espera') AS contacted, SUM(status = 'colabora') AS collab FROM companies");
    $total = count($clients);
    return [
        'kpis' => [
            'clients'             => $total,
            'ipi_validated'       => $validated,
            'ipi_pct'             => $total ? (int)round($validated / $total * 100) : 0,
            'ipi_pending'         => $pending,
            'companies'           => (int)$companies['total'],
            'companies_contacted' => (int)$companies['contacted'],
            'companies_collab'    => (int)$companies['collab'],
        ],
        'clients' => $clients,
        'alerts'  => array_slice($alerts, 0, 40),
    ];
}

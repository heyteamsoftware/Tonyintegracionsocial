<?php
/**
 * Prueba de humo en el servidor real. NO se publica de forma permanente.
 * Solo responde si existe api/storage/selftest.enabled.
 * Crea el esquema (idempotente) y ejecuta la API dentro de una transacción
 * que se deshace al final: no deja datos en la base.
 */
declare(strict_types=1);

define('APP', true);
define('TEST_MODE', true);
require dirname(__DIR__) . '/api/lib/bootstrap.php';

header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');

if (!is_file(STORAGE_DIR . '/selftest.enabled')) {
    http_response_code(404);
    exit("Not found\n");
}
date_default_timezone_set((string)(config('timezone') ?: 'Europe/Madrid'));

$lines = [];
$failures = 0;

function check(string $label, callable $fn): void
{
    global $lines, $failures;
    try {
        $r = $fn();
        $lines[] = "[OK]   $label" . ($r !== null && $r !== '' ? " -> $r" : '');
    } catch (Throwable $e) {
        $failures++;
        $lines[] = "[FAIL] $label -> " . get_class($e) . ': ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine();
    }
}

/** $uid admite 'KEEP' para no tocar la sesión (probar flujos de varios pasos: Grupos). */
function call(string $route, array $input = [], string $method = 'GET', $uid = null)
{
    $GLOBALS['__TEST_INPUT'] = $input;
    $GLOBALS['__TEST_METHOD'] = $method;
    if ($uid !== 'KEEP') {
        $_SESSION = $uid ? ['uid' => $uid, 'seen' => time()] : [];
    }
    unset($GLOBALS['__user']);
    return dispatch($route);
}

function expect_error(callable $fn, int $status): string
{
    try {
        $fn();
    } catch (ApiError $e) {
        if ($e->status !== $status) {
            throw new RuntimeException("estado {$e->status} en lugar de $status: " . $e->getMessage());
        }
        return "$status «" . $e->getMessage() . '»';
    }
    throw new RuntimeException("se esperaba un error $status");
}

function must(bool $cond, string $msg): void
{
    if (!$cond) {
        throw new RuntimeException($msg);
    }
}

$lines[] = 'PHP ' . PHP_VERSION . ' · ' . date('Y-m-d H:i:s T');

// 1. Sintaxis de todos los PHP
check('Sintaxis PHP', function () {
    $root = dirname(__DIR__);
    $files = array_merge([$root . '/install.php'], glob($root . '/api/*.php'), glob($root . '/api/lib/*.php'), glob($root . '/api/routes/*.php'));
    foreach ($files as $f) {
        token_get_all((string)file_get_contents($f), TOKEN_PARSE);
    }
    foreach (glob($root . '/api/routes/*.php') as $f) {
        require_once $f;
    }
    return count($files) . ' ficheros';
});

// 2. Base de datos y esquema
check('Conexión MySQL', function () {
    $v = val('SELECT VERSION()');
    $diff = abs(strtotime((string)val('SELECT NOW()')) - time());
    return "MySQL $v · desfase de reloj {$diff}s";
});
check('Esquema (CREATE TABLE IF NOT EXISTS)', function () {
    $schema = require API_DIR . '/lib/schema.php';
    foreach ($schema as $sql) {
        db()->exec($sql);
    }
    return count($schema) . ' tablas';
});
check('Storage escribible', function () {
    must(is_writable(STORAGE_DIR), 'api/storage no es escribible');
    return null;
});

// 3. Flujo funcional completo dentro de una transacción
db()->beginTransaction();
try {
    $ids = [];
    check('Crear Dirección y entrar confirmando «¿Eres…?»', function () use (&$ids) {
        $ids['admin'] = insert('users', [
            'role' => 'admin', 'name' => 'Test Dirección', 'position' => 'Dirección / RRHH',
            'employee_code' => '', 'color' => '#15803D', 'active' => 1, 'created_at' => now(),
        ]);
        // La base ya puede tener otras cuentas reales: buscamos la nuestra, sin exigir que sea la única.
        $roster = call('auth.roster', [], 'GET');
        must(in_array($ids['admin'], array_column($roster['admins'], 'id'), true), 'roster sin la nueva Dirección');
        $r = call('auth.enter', ['user_id' => $ids['admin']], 'POST');
        must($r['user']['role'] === 'admin' && strlen($r['csrf']) === 40, 'entrada incorrecta');
        return 'uid ' . $r['user']['id'];
    });
    check('Entrar con una cuenta inexistente', function () {
        return expect_error(function () { call('auth.enter', ['user_id' => 999999], 'POST'); }, 404);
    });
    check('Alta de trabajadoras (individual y múltiple)', function () use (&$ids) {
        $a = call('users.save', ['name' => 'Test Uno', 'role' => 'worker'], 'POST', $ids['admin']);
        $b = call('users.save', ['name' => 'Test Dos'], 'POST', $ids['admin']);
        $c = call('users.bulk', ['lines' => "Test Tres\nA"], 'POST', $ids['admin']);
        must(count($c['created']) === 1 && count($c['errors']) === 1, 'bulk inesperado');
        $ids['w1'] = $a['id'];
        $ids['w2'] = $b['id'];
        $ids['w3'] = $c['created'][0]['id'];
        return "w1={$a['id']} w2={$b['id']}";
    });
    check('Permisos: trabajadora no ve la plantilla', function () use (&$ids) {
        return expect_error(function () use ($ids) { call('users.list', [], 'GET', $ids['w1']); }, 403);
    });
    check('Ficha IFC+21 y cuadrilla', function () use (&$ids) {
        $ids['client'] = call('clients.save', ['name' => 'Test Usuario', 'code' => 'T-1', 'allergies' => 'Polen', 'crisis_protocol' => "Paso 1\nPaso 2", 'birth_date' => '2004-01-01'], 'POST', $ids['admin'])['id'];
        $ids['team'] = call('teams.save', ['name' => 'Test Cuadrilla', 'client_id' => $ids['client'], 'member_ids' => [$ids['w1'], $ids['w2']], 'color' => '#0E9384'], 'POST', $ids['admin'])['id'];
        $list = call('clients.list', [], 'GET', $ids['w1']);
        must(count($list) === 1 && $list[0]['has_allergies'], 'la trabajadora no ve su usuario');
        $full = call('clients.get', ['id' => $ids['client']], 'GET', $ids['w1']);
        must(count($full['teams'][0]['members']) === 2, 'integrantes incorrectas');
        return 'cliente ' . $ids['client'] . ' · cuadrilla ' . $ids['team'];
    });
    check('Permisos: ficha de un usuario no asignado', function () use (&$ids) {
        return expect_error(function () use ($ids) { call('clients.get', ['id' => $ids['client']], 'GET', $ids['w3']); }, 403);
    });
    check('Objetivos: alta, progreso, historial y arrastre', function () use (&$ids) {
        $r = call('objectives.save', ['team_ids' => [$ids['team']], 'title' => 'Uso del dinero', 'area' => 'autonomia'], 'POST', $ids['admin']);
        $ids['objective'] = $r['ids'][0];
        $list = call('objectives.list', [], 'GET', $ids['w1']);
        must(count($list['objectives']) === 1, 'objetivo no visible');
        $p = call('objectives.progress', ['id' => $ids['objective'], 'progress' => 50, 'note' => 'Avanza'], 'POST', $ids['w1']);
        must($p['status'] === 'en_curso' && (int)$p['progress'] === 50, 'progreso incorrecto');
        must(count(call('objectives.logs', ['id' => $ids['objective']], 'GET', $ids['w2'])) === 1, 'historial vacío');
        $prev = date('Y-m-d', strtotime(week_start() . ' -7 days'));
        call('objectives.save', ['team_ids' => [$ids['team']], 'title' => 'Pendiente anterior', 'week' => $prev], 'POST', $ids['admin']);
        $c = call('objectives.carry', [], 'POST', $ids['admin']);
        must($c['copied'] >= 1, 'no se copió el pendiente');
        return "copiados {$c['copied']}";
    });
    check('Fichaje: entrada, pausa, reanudar, salida', function () use (&$ids) {
        $s = call('shifts.action', ['action' => 'in'], 'POST', $ids['w1']);
        must($s['shift']['status'] === 'working', 'no está trabajando');
        expect_error(function () use ($ids) { call('shifts.action', ['action' => 'in'], 'POST', $ids['w1']); }, 409);
        must(call('shifts.action', ['action' => 'pause'], 'POST', $ids['w1'])['shift']['status'] === 'paused', 'no pausó');
        must(call('shifts.action', ['action' => 'resume'], 'POST', $ids['w1'])['shift']['status'] === 'working', 'no reanudó');
        $out = call('shifts.action', ['action' => 'out'], 'POST', $ids['w1']);
        must($out['shift'] === null, 'jornada sigue abierta');
        expect_error(function () use ($ids) { call('shifts.action', ['action' => 'out'], 'POST', $ids['w1']); }, 409);
        $mine = call('shifts.mine', [], 'GET', $ids['w1']);
        must(count($mine['shifts']) === 1 && $mine['shifts'][0]['status'] === 'closed', 'historial incorrecto');
        return 'eventos ' . val('SELECT COUNT(*) FROM shift_events WHERE user_id = ?', [$ids['w1']]);
    });
    check('Fichaje: cierre de jornada olvidada por Dirección', function () use (&$ids) {
        call('shifts.action', ['action' => 'in'], 'POST', $ids['w2']);
        $open = call('shifts.list', [], 'GET', $ids['admin']);
        $shift = array_values(array_filter($open['shifts'], function ($s) use ($ids) { return $s['user_id'] === $ids['w2']; }))[0];
        // +1 minuto de margen: clock_in lleva segundos y este valor los trunca al minuto.
        $r = call('shifts.close', ['id' => $shift['id'], 'clock_out' => date('Y-m-d\TH:i', strtotime('+1 minute'))], 'POST', $ids['admin']);
        must($r['status'] === 'closed' && $r['closed_by_admin'], 'no se cerró');
        return null;
    });
    check('Grupos: entrada conjunta, cambio de persona activa y salida', function () use (&$ids) {
        $p1 = call('users.save', ['name' => 'Grupo Uno'], 'POST', $ids['admin'])['id'];
        $p2 = call('users.save', ['name' => 'Grupo Dos'], 'POST', $ids['admin'])['id'];

        $r1 = call('auth.enter', ['user_id' => $p1], 'POST');
        must($r1['user']['id'] === $p1 && $r1['user']['session_mates'] === [], 'la primera entrada no debería tener compañeras');

        $r2 = call('auth.enter', ['user_id' => $p2, 'mode' => 'join'], 'POST', 'KEEP');
        must($r2['user']['id'] === $p1, 'la persona activa no debería cambiar al unirse otra');
        must(count($r2['user']['session_mates']) === 1 && $r2['user']['session_mates'][0]['id'] === $p2, 'no aparece la compañera recién unida');

        $sw = call('auth.switch', ['user_id' => $p2], 'POST', 'KEEP');
        must($sw['user']['id'] === $p2 && $sw['user']['session_mates'][0]['id'] === $p1, 'no cambió correctamente quién está activa');

        $s1 = call('shifts.action', ['action' => 'in', 'user_id' => $p1], 'POST', 'KEEP');
        must($s1['user_id'] === $p1 && $s1['shift']['status'] === 'working', 'no se pudo fichar por la compañera de sesión');
        must(call('auth.me', [], 'GET', 'KEEP')['user']['id'] === $p2, 'fichar por otra persona no debería cambiar quién está activa');
        expect_error(function () use ($ids) { call('shifts.action', ['action' => 'in', 'user_id' => $ids['w3']], 'POST', 'KEEP'); }, 403);

        $left = call('auth.leave', ['user_id' => $p1], 'POST', 'KEEP');
        must($left['user']['id'] === $p2 && $left['user']['session_mates'] === [], 'no salió bien del grupo quien se fue');
        $end = call('auth.leave', ['user_id' => $p2], 'POST', 'KEEP');
        must($end['user'] === null, 'la sesión debería cerrarse al no quedar nadie');

        return "p1=$p1 p2=$p2";
    });
    check('Comunicados y confirmación de lectura', function () use (&$ids) {
        $a = call('announcements.save', ['title' => 'Aviso', 'body' => 'Texto', 'category' => 'protocolo', 'pinned' => true], 'POST', $ids['admin']);
        $before = call('announcements.list', [], 'GET', $ids['w1'])['unread'];
        $after = call('announcements.read', ['id' => $a['id']], 'POST', $ids['w1'])['unread'];
        must($after === $before - 1, 'no bajó el contador');
        $readers = call('announcements.readers', ['id' => $a['id']], 'GET', $ids['admin']);
        must(count(array_filter($readers, function ($r) { return $r['read_at']; })) === 1, 'lectores incorrectos');
        return "sin leer $before -> $after";
    });
    check('Diario: registro, validación, evaluación y bloqueo', function () use (&$ids) {
        expect_error(function () use ($ids) {
            call('interventions.save', ['client_id' => $ids['client'], 'date' => today(), 'type' => 'ocio', 'description' => 'corto', 'achievement' => 3], 'POST', $ids['w1']);
        }, 400);
        expect_error(function () use ($ids) {
            call('interventions.save', ['client_id' => $ids['client'], 'date' => today(), 'type' => 'ocio', 'description' => str_repeat('texto ', 10), 'achievement' => 3], 'POST', $ids['w3']);
        }, 403);
        $it = call('interventions.save', [
            'client_id' => $ids['client'], 'date' => today(), 'type' => 'autonomia', 'objective_id' => $ids['objective'],
            'duration_min' => 45, 'description' => 'Contexto: cafetería. Actuación: apoyo verbal para pagar con monedas.', 'achievement' => 3, 'highlighted' => '1',
        ], 'POST', $ids['w1']);
        must($it['highlighted'] && $it['team_id'] === $ids['team'] && $it['objective_id'] === $ids['objective'], 'registro incompleto');
        $edited = call('interventions.save', ['id' => $it['id'], 'client_id' => $ids['client'], 'date' => today(), 'type' => 'autonomia', 'description' => $it['description'] . ' Editado.', 'achievement' => 4], 'POST', $ids['w1']);
        must($edited['achievement'] === 4 && !$edited['highlighted'], 'edición incorrecta');
        $mate = call('interventions.get', ['id' => $it['id']], 'GET', $ids['w2']);
        must($mate['evaluation'] === null, 'compañera ve evaluación');
        $ev = call('interventions.evaluate', ['intervention_id' => $it['id'], 'objectivity' => 4, 'relevance' => 3, 'language' => 3, 'completeness' => 2, 'feedback' => 'Bien'], 'POST', $ids['admin']);
        must(abs($ev['evaluation']['score'] - 7.5) < 0.001, 'nota incorrecta: ' . $ev['evaluation']['score']);
        expect_error(function () use ($ids, $it) {
            call('interventions.save', ['id' => $it['id'], 'client_id' => $ids['client'], 'date' => today(), 'type' => 'ocio', 'description' => str_repeat('texto ', 10), 'achievement' => 2], 'POST', $ids['w1']);
        }, 409);
        expect_error(function () use ($ids, $it) { call('interventions.delete', ['id' => $it['id']], 'POST', $ids['w1']); }, 409);
        $pending = call('interventions.list', ['eval' => 'pending'], 'GET', $ids['admin']);
        $done = call('interventions.list', ['eval' => 'done', 'user_id' => $ids['w1']], 'GET', $ids['admin']);
        must(count($done['items']) === 1, 'filtro evaluadas');
        $ids['intervention'] = $it['id'];
        return 'nota ' . $ev['evaluation']['score'] . ' · pendientes ' . count($pending['items']);
    });
    check('Incidencias: alta y cierre', function () use (&$ids) {
        $i = call('incidents.save', ['client_id' => $ids['client'], 'severity' => 'alta', 'category' => 'conducta', 'title' => 'Crisis', 'description' => 'Descripción suficiente', 'occurred_at' => date('Y-m-d\TH:i')], 'POST', $ids['w1']);
        must($i['status'] === 'abierta', 'estado inicial');
        $u = call('incidents.update', ['id' => $i['id'], 'status' => 'cerrada', 'resolution' => 'Resuelto'], 'POST', $ids['admin']);
        must($u['status'] === 'cerrada' && $u['resolved_by'] !== null, 'no se cerró');
        must(count(call('incidents.list', [], 'GET', $ids['w1'])) === 1, 'lista trabajadora');
        return null;
    });
    check('Pantallas agregadas (inicio, panel, informe, listados)', function () use (&$ids) {
        $home = call('worker.home', [], 'GET', $ids['w1']);
        must(count($home['teams']) === 1 && $home['stats']['avg_score'] == 7.5, 'inicio trabajadora');
        $live = call('admin.live', [], 'GET', $ids['admin']);
        must($live['kpis']['workers_total'] >= 3 && count($live['feed']) >= 1, 'panel');
        $rep = call('admin.report', ['user_id' => $ids['w1'], 'from' => date('Y-m-d', strtotime('-7 days'))], 'GET', $ids['admin']);
        must(count($rep['detail']['interventions']) === 1 && $rep['summary'][0]['worked_seconds'] >= 0, 'informe');
        call('teams.list', [], 'GET', $ids['admin']);
        call('users.list', [], 'GET', $ids['admin']);
        call('clients.list', [], 'GET', $ids['admin']);
        call('auth.me', [], 'GET', $ids['w1']);
        return 'en turno ' . $live['kpis']['working'];
    });
    check('Curso académico: se asigna solo y aparece en el listado', function () use (&$ids) {
        $year = current_academic_year();
        $list = call('users.list', [], 'GET', $ids['admin']);
        $w1 = array_values(array_filter($list, function ($u) use ($ids) { return $u['id'] === $ids['w1']; }))[0];
        must($w1['academic_year'] === $year, 'curso no asignado al crear: ' . $w1['academic_year']);
        $years = call('users.years', [], 'GET', $ids['admin']);
        must(in_array($year, $years, true), 'el curso no aparece en users.years');
        return $year;
    });
    check('Gráfico de tendencia (admin.trend)', function () use (&$ids) {
        $t = call('admin.trend', ['days' => 7], 'GET', $ids['admin']);
        must(count($t['points']) === 7, 'no devuelve 7 puntos: ' . count($t['points']));
        must(array_key_exists('worked_seconds', $t['points'][0]) && array_key_exists('interventions', $t['points'][0]), 'faltan campos en el punto');
        $today = end($t['points']);
        must($today['interventions'] >= 1, 'no cuenta el registro de hoy en la tendencia');
        return count($t['points']) . ' puntos';
    });
    check('Roster público expone grupos y trabajadoras sin datos sensibles', function () use (&$ids) {
        // La base ya puede tener otros grupos/trabajadoras reales: buscamos los nuestros entre el resto.
        $roster = call('auth.roster', [], 'GET');
        $ourGroup = null;
        foreach ($roster['groups'] as $g) {
            if ($g['id'] === $ids['team']) {
                $ourGroup = $g;
            }
        }
        must($ourGroup && count($ourGroup['members']) === 2, 'grupo incorrecto en el roster');
        must(count(array_filter($roster['workers'], function ($w) use ($ids) { return $w['id'] === $ids['w1']; })) === 1, 'trabajadora ausente del roster');
        must(!isset($ourGroup['client_name']), 'el roster no debe exponer el nombre del usuario IFC+21');
        return count($roster['workers']) . ' trabajadoras · ' . count($roster['groups']) . ' grupo(s)';
    });
    // Última comprobación: desactiva a todo el alumnado activo, así que va al final.
    check('Archivar curso: desactiva a la alumnada activa de golpe', function () use (&$ids) {
        $before = count(array_filter(call('users.list', [], 'GET', $ids['admin']), function ($u) { return $u['role'] === 'worker' && $u['active']; }));
        must($before > 0, 'no hay alumnado activo que archivar');
        $r = call('users.archive_year', [], 'POST', $ids['admin']);
        must($r['archived'] === $before, "archivadas {$r['archived']} de $before esperadas");
        $after = count(array_filter(call('users.list', [], 'GET', $ids['admin']), function ($u) { return $u['role'] === 'worker' && $u['active']; }));
        must($after === 0, 'sigue quedando alumnado activo tras archivar');
        // El historial no desaparece: el informe filtrado por curso sigue viendo a w1.
        $rep = call('admin.report', ['year' => current_academic_year(), 'user_id' => $ids['w1']], 'GET', $ids['admin']);
        must(count($rep['summary']) === 1, 'el informe no encuentra a la alumna archivada filtrando por curso');
        return "{$r['archived']} archivadas";
    });
} finally {
    db()->rollBack();
    $lines[] = '— Transacción deshecha: no queda ningún dato de prueba —';
}

$lines[] = $failures ? "RESULTADO: $failures fallo(s)" : 'RESULTADO: todo correcto';
echo implode("\n", $lines), "\n";

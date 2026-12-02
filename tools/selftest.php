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
date_default_timezone_set((string)(config('timezone') ?: 'Atlantic/Canary'));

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
        $ids['admin_pin'] = set_new_pin($ids['admin']);
        // La base ya puede tener otras cuentas reales: buscamos la nuestra, sin exigir que sea la única.
        $roster = call('auth.roster', [], 'GET');
        must(in_array($ids['admin'], array_column($roster['admins'], 'id'), true), 'roster sin la nueva Dirección');
        $r = call('auth.enter', ['user_id' => $ids['admin'], 'pin' => $ids['admin_pin']], 'POST');
        must($r['user']['role'] === 'admin' && strlen($r['csrf']) === 40, 'entrada incorrecta');
        return 'uid ' . $r['user']['id'];
    });
    check('La contraseña general sobrevive a entrar y salir', function () use (&$ids) {
        $_SESSION = ['gate' => 1];
        call('auth.enter', ['user_id' => $ids['admin'], 'pin' => $ids['admin_pin']], 'POST', 'KEEP');
        must(!empty($_SESSION['gate']), 'entrar borra la contraseña general de la sesión');
        call('auth.logout', [], 'POST', 'KEEP');
        must(!empty($_SESSION['gate']), 'salir borra la contraseña general de la sesión');
        $_SESSION = [];
        return null;
    });
    check('Código de 4 cifras: incorrecto, bloqueo tras 5 fallos y código nuevo', function () use (&$ids) {
        $v = call('users.save', ['name' => 'Test Código'], 'POST', $ids['admin']);
        must(preg_match('/^\d{4}$/', $v['pin']) === 1, 'el alta no devuelve un código de 4 cifras');
        expect_error(function () use ($v) { call('auth.enter', ['user_id' => $v['id']], 'POST'); }, 403);
        $wrong = $v['pin'] === '9999' ? '9998' : '9999';
        for ($i = 1; $i <= 3; $i++) {
            expect_error(function () use ($v, $wrong) { call('auth.enter', ['user_id' => $v['id'], 'pin' => $wrong], 'POST'); }, 403);
        }
        // Sin código + 3 incorrectos = 4 fallos; el 5.º bloquea.
        expect_error(function () use ($v, $wrong) { call('auth.enter', ['user_id' => $v['id'], 'pin' => $wrong], 'POST'); }, 429);
        // Bloqueada: ni el código bueno entra.
        expect_error(function () use ($v) { call('auth.enter', ['user_id' => $v['id'], 'pin' => $v['pin']], 'POST'); }, 429);
        $n = call('users.pin', ['id' => $v['id']], 'POST', $ids['admin']);
        must($n['pin'] !== '' && call('auth.enter', ['user_id' => $v['id'], 'pin' => $n['pin']], 'POST')['user']['id'] === $v['id'], 'el código nuevo no desbloquea');
        must((int)val('SELECT COUNT(*) FROM auth_log WHERE user_id = ? AND ok = 0', [$v['id']]) >= 6, 'no se registran los fallos');
        must(count(call('users.access_log', [], 'GET', $ids['admin'])) > 0, 'registro de accesos vacío');
        expect_error(function () use ($ids) { call('users.access_log', [], 'GET', null); }, 401);
        $list = call('users.list', [], 'GET', $ids['admin']);
        must(count(array_filter($list, function ($u) use ($v) { return $u['id'] === $v['id'] && $u['has_pin']; })) === 1, 'has_pin');
        return 'bloqueo tras 5 fallos';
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
        $g1 = call('users.save', ['name' => 'Grupo Uno'], 'POST', $ids['admin']);
        $g2 = call('users.save', ['name' => 'Grupo Dos'], 'POST', $ids['admin']);
        $p1 = $g1['id'];
        $p2 = $g2['id'];

        $r1 = call('auth.enter', ['user_id' => $p1, 'pin' => $g1['pin']], 'POST');
        must($r1['user']['id'] === $p1 && $r1['user']['session_mates'] === [], 'la primera entrada no debería tener compañeras');

        expect_error(function () use ($p2) { call('auth.enter', ['user_id' => $p2, 'mode' => 'join', 'pin' => '0000'], 'POST', 'KEEP'); }, 403);
        $r2 = call('auth.enter', ['user_id' => $p2, 'mode' => 'join', 'pin' => $g2['pin']], 'POST', 'KEEP');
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
            call('interventions.save', ['client_id' => $ids['client'], 'date' => today(), 'type' => 'acogida', 'description' => 'corto', 'achievement' => 3], 'POST', $ids['w1']);
        }, 400);
        expect_error(function () use ($ids) {
            call('interventions.save', ['client_id' => $ids['client'], 'date' => today(), 'type' => 'acogida', 'description' => str_repeat('texto ', 10), 'achievement' => 3], 'POST', $ids['w3']);
        }, 403);
        // Sesión de taller sin taller ni autonomía: se rechaza.
        expect_error(function () use ($ids) {
            call('interventions.save', ['client_id' => $ids['client'], 'date' => today(), 'type' => 'taller', 'description' => str_repeat('texto ', 10), 'achievement' => 3], 'POST', $ids['w1']);
        }, 400);
        $it = call('interventions.save', [
            'client_id' => $ids['client'], 'date' => today(), 'type' => 'taller', 'objective_id' => $ids['objective'],
            'duration_min' => 45, 'description' => 'Contexto: almacén. Actuación: modelado para etiquetar cajas con pictogramas.', 'achievement' => 3, 'highlighted' => '1',
            'workshop' => 'almacen', 'autonomy' => 2,
            'indicators' => json_encode(['puntualidad' => 'si', 'asistencia' => 'parcial', 'inventado' => 'si', 'uniforme_epis' => 'raro']),
            'supports' => json_encode(['modelado', 'pictogramas_qr', 'otra_cosa']),
        ], 'POST', $ids['w1']);
        must($it['highlighted'] && $it['team_id'] === $ids['team'] && $it['objective_id'] === $ids['objective'], 'registro incompleto');
        must($it['workshop'] === 'almacen' && $it['autonomy'] === 2, 'taller o autonomía no guardados');
        must((array)$it['indicators'] === ['puntualidad' => 'si', 'asistencia' => 'parcial'], 'indicadores mal filtrados: ' . json_encode($it['indicators']));
        must($it['supports'] === ['modelado', 'pictogramas_qr'], 'apoyos mal filtrados: ' . json_encode($it['supports']));
        $edited = call('interventions.save', ['id' => $it['id'], 'client_id' => $ids['client'], 'date' => today(), 'type' => 'taller', 'workshop' => 'almacen', 'autonomy' => 2, 'description' => $it['description'] . ' Editado.', 'achievement' => 4], 'POST', $ids['w1']);
        must($edited['achievement'] === 4 && !$edited['highlighted'], 'edición incorrecta');
        $mate = call('interventions.get', ['id' => $it['id']], 'GET', $ids['w2']);
        must($mate['evaluation'] === null, 'compañera ve evaluación');
        $ev = call('interventions.evaluate', ['intervention_id' => $it['id'], 'objectivity' => 4, 'relevance' => 3, 'language' => 3, 'completeness' => 2, 'feedback' => 'Bien'], 'POST', $ids['admin']);
        must(abs($ev['evaluation']['score'] - 7.5) < 0.001, 'nota incorrecta: ' . $ev['evaluation']['score']);
        expect_error(function () use ($ids, $it) {
            call('interventions.save', ['id' => $it['id'], 'client_id' => $ids['client'], 'date' => today(), 'type' => 'acogida', 'description' => str_repeat('texto ', 10), 'achievement' => 2], 'POST', $ids['w1']);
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
    check('Cifrado: salud y perfil se guardan cifrados y se leen en claro', function () use (&$ids) {
        $raw = row('SELECT allergies, profile_enc FROM clients WHERE id = ?', [$ids['client']]);
        must(strpos((string)$raw['allergies'], SEAL_PREFIX) === 0, 'las alergias no están cifradas en la base');
        $c = call('clients.get', ['id' => $ids['client']], 'GET', $ids['w1']);
        must($c['allergies'] === 'Polen', 'no se descifran las alergias');
        // El perfilado lo completa la preparadora del binomio (no otra).
        $payload = ['id' => $ids['client'], 'name' => 'Test Usuario', 'code' => 'T-1', 'allergies' => 'Polen', 'crisis_protocol' => "Paso 1\nPaso 2",
            'program' => 'IFC+21', 'workshop' => 'almacen', 'profile' => ['health' => ['job_impact' => 'Necesita pausas cortas', 'types' => ['intelectual']], 'personal' => ['nif' => '00000000T'], 'Mala-Clave' => 'x']];
        call('clients.save', $payload, 'POST', $ids['w1']);
        expect_error(function () use ($ids, $payload) { call('clients.save', $payload, 'POST', $ids['w3']); }, 403);
        $raw = row('SELECT profile_enc, workshop FROM clients WHERE id = ?', [$ids['client']]);
        must(strpos((string)$raw['profile_enc'], SEAL_PREFIX) === 0 && strpos((string)$raw['profile_enc'], '00000000T') === false, 'el perfil no está cifrado');
        $c = call('clients.get', ['id' => $ids['client']], 'GET', $ids['admin']);
        must($c['profile']['health']['job_impact'] === 'Necesita pausas cortas' && $raw['workshop'] === 'almacen', 'perfil no guardado');
        must(!isset($c['profile']['Mala-Clave']), 'se aceptó una clave no válida en el perfil');
        return 'AES-256-GCM';
    });
    check('Entrevista diagnóstica: guardar, completar y permisos', function () use (&$ids) {
        $r = call('interviews.save', ['client_id' => $ids['client'], 'status' => 'completa', 'data' => ['competencies' => ['bae' => ['score' => 3, 'note' => 'Envía CV con apoyo']], 'bae' => ['means' => ['cv' => ['used' => 'si', 'result' => '2 respuestas']]]]], 'POST', $ids['w1']);
        must($r['status'] === 'completa' && $r['data']->competencies['bae']['score'] === 3, 'entrevista no guardada');
        must(strpos((string)val('SELECT data_enc FROM interviews WHERE client_id = ?', [$ids['client']]), SEAL_PREFIX) === 0, 'entrevista sin cifrar');
        expect_error(function () use ($ids) { call('interviews.get', ['client_id' => $ids['client']], 'GET', $ids['w3']); }, 403);
        return null;
    });
    check('Alta por la preparadora: queda vinculada a su binomio', function () use (&$ids) {
        $new = call('clients.save', ['name' => 'Test Alta Alumna', 'program' => 'CFGB', 'workshop' => 'carpinteria'], 'POST', $ids['w1'])['id'];
        $see = function ($uid) use ($new) { return in_array($new, array_column(call('clients.list', [], 'GET', $uid), 'id'), true); };
        must($see($ids['w1']) && $see($ids['w2']), 'la persona dada de alta no la ven las dos del binomio');
        must(!$see($ids['w3']), 'la ve alguien de fuera del binomio');
        $team = row('SELECT t.id, t.name FROM teams t WHERE t.client_id = ?', [$new]);
        must($team && (int)val('SELECT COUNT(*) FROM team_members WHERE team_id = ?', [$team['id']]) === 2, 'binomio nuevo incorrecto');
        $solo = call('users.save', ['name' => 'Test Sin Binomio'], 'POST', $ids['admin'])['id'];
        $own = call('clients.save', ['name' => 'Test Alta Solitaria'], 'POST', $solo)['id'];
        must(in_array($own, array_column(call('clients.list', [], 'GET', $solo), 'id'), true), 'sin binomio previo no ve su alta');
        return $team['name'];
    });
    check('Plan de acción: empleabilidad, objetivos y actividades', function () use (&$ids) {
        $data = [
            'employability' => ['level' => 'medio_bajo', 'strengths' => 'Puntual', 'justification' => str_repeat('Texto largo. ', 600)],
            'objectives' => [['id' => 'o1', 'text' => 'Elaborar su CV', 'indicator' => 'CV impreso'], ['id' => 'o2', 'text' => 'Visitar una empresa'], ['id' => 'o3', 'text' => '']],
            'activities' => [
                ['id' => 'a1', 'type' => 'prep', 'name' => 'Taller de CV', 'objectives' => ['o1', 'o9'], 'steps' => "1. Recoger datos
2. Redactar", 'place' => 'Aula'],
                ['id' => 'a2', 'type' => 'ext', 'entity' => 'Servicio Canario de Empleo', 'contact' => 'Orientadora', 'name' => 'Inscripción', 'objectives' => ['o2']],
                ['id' => 'a3', 'type' => 'raro', 'name' => 'Visita'],
            ],
        ];
        $r = call('plan.save', ['client_id' => $ids['client'], 'data' => $data], 'POST', $ids['w1']);
        $d = (array)$r['data'];
        must(count($d['objectives']) === 2, 'debe descartar objetivos vacíos');
        must($d['activities'][0]['objectives'] === ['o1'], 'debe quitar objetivos inexistentes de las actividades');
        must($d['activities'][2]['type'] === 'prep', 'tipo de actividad no válido aceptado');
        must(strlen($d['employability']['justification']) > 7000, 'recorta textos largos');
        expect_error(function () use ($ids, $data) { $data['activities'][1]['entity'] = ''; call('plan.save', ['client_id' => $ids['client'], 'data' => $data], 'POST', $ids['w1']); }, 400);
        expect_error(function () use ($ids) { call('plan.get', ['client_id' => $ids['client']], 'GET', $ids['w3']); }, 403);
        must(strpos((string)val('SELECT data_enc FROM action_plans WHERE client_id = ?', [$ids['client']]), SEAL_PREFIX) === 0, 'plan sin cifrar');
        must(call('plan.get', ['client_id' => $ids['client']], 'GET', $ids['w2'])['exists'], 'la compañera no ve el plan');
        return count($d['activities']) . ' actividades';
    });
    check('IPI: pacto, firmas, envío, bloqueo, devolución y validación', function () use (&$ids) {
        $sig = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
        $phases = [];
        foreach (['conseguido', 'conseguido', 'en_curso', 'pendiente', 'inventado'] as $i => $st) {
            $phases[] = ['objective' => "Objetivo fase " . ($i + 1), 'action' => 'Acción', 'status' => $st];
        }
        $base = ['client_id' => $ids['client'], 'pact' => ['start_date' => today(), 'next_appointment' => date('Y-m-d', strtotime('+3 days')), 'eca' => 'si'], 'phases' => $phases];
        $r = call('ipi.save', $base, 'POST', $ids['w1']);
        must($r['phases_done'] === 2 && $r['phases'][4]['status'] === 'pendiente', 'fases mal contadas o estado inválido aceptado');
        expect_error(function () use ($ids) { call('ipi.submit', ['client_id' => $ids['client']], 'POST', $ids['w1']); }, 400);
        expect_error(function () use ($ids, $base) { call('ipi.save', $base + ['signature_user' => 'data:image/png;base64,<script>'], 'POST', $ids['w1']); }, 400);
        call('ipi.save', $base + ['signature_user' => $sig, 'signature_prep' => $sig], 'POST', $ids['w1']);
        must(call('ipi.submit', ['client_id' => $ids['client']], 'POST', $ids['w1'])['status'] === 'enviado', 'no se envió');
        expect_error(function () use ($ids, $base) { call('ipi.save', $base, 'POST', $ids['w1']); }, 409);
        expect_error(function () use ($ids) { call('ipi.review', ['client_id' => $ids['client'], 'decision' => 'validar'], 'POST', $ids['w1']); }, 403);
        expect_error(function () use ($ids) { call('ipi.review', ['client_id' => $ids['client'], 'decision' => 'devolver'], 'POST', $ids['admin']); }, 400);
        must(call('ipi.review', ['client_id' => $ids['client'], 'decision' => 'devolver', 'note' => 'Concreta la fase 3'], 'POST', $ids['admin'])['status'] === 'devuelto', 'no se devolvió');
        $again = call('ipi.save', $base + ['signature_user' => $sig, 'signature_prep' => $sig], 'POST', $ids['w2']);
        must($again['status'] === 'borrador' && $again['signed_at'] !== null, 'la compañera de binomio no pudo corregirlo');
        call('ipi.submit', ['client_id' => $ids['client']], 'POST', $ids['w2']);
        $v = call('ipi.review', ['client_id' => $ids['client'], 'decision' => 'validar'], 'POST', $ids['admin']);
        must($v['status'] === 'validado' && $v['validated_by_name'] === 'Test Dirección', 'no se validó');
        must(strpos((string)val('SELECT data_enc FROM ipis WHERE client_id = ?', [$ids['client']]), SEAL_PREFIX) === 0, 'IPI sin cifrar');
        return "fases conseguidas {$v['phases_done']}/5";
    });
    check('Derivaciones externas (motivo cifrado)', function () use (&$ids) {
        $list = call('referrals.save', ['client_id' => $ids['client'], 'target_center' => 'Salud Mental', 'reason' => 'Valoración especializada', 'review_date' => date('Y-m-d', strtotime('-1 day'))], 'POST', $ids['w1']);
        must(count($list) === 1 && $list[0]['reason'] === 'Valoración especializada', 'derivación no guardada');
        must(strpos((string)val('SELECT reason_enc FROM referrals WHERE id = ?', [$list[0]['id']]), SEAL_PREFIX) === 0, 'motivo sin cifrar');
        expect_error(function () use ($ids) { call('referrals.list', ['client_id' => $ids['client']], 'GET', $ids['w3']); }, 403);
        expect_error(function () use ($ids) { call('referrals.save', ['client_id' => $ids['client'], 'target_center' => 'X'], 'POST', $ids['w1']); }, 400);
        return null;
    });
    check('Empresas: ficha, análisis de puesto, bitácora y estado', function () use (&$ids) {
        $c = call('companies.save', ['trade_name' => 'Test Empresa Isleta', 'entity_type' => 'cee', 'status' => 'en_espera', 'job' => ['physical' => '0-2', 'pace' => 'media'], 'env' => ['noise' => '3']], 'POST', $ids['w1']);
        must($c['prospector_id'] === $ids['w1'] && $c['job']->physical === '0-2', 'empresa mal guardada');
        expect_error(function () use ($c) { call('companies.save', ['id' => $c['id'], 'trade_name' => 'X', 'status' => 'no_colabora'], 'POST', $c['prospector_id']); }, 400);
        expect_error(function () use ($ids) { call('companies.save', ['trade_name' => 'X', 'email' => 'no-es-correo'], 'POST', $ids['admin']); }, 400);
        $d = call('companies.contact', ['company_id' => $c['id'], 'contact_date' => date('Y-m-d', strtotime('-2 days')), 'kind' => 'visita', 'summary' => 'Presentación de la agencia', 'follow_up_date' => date('Y-m-d', strtotime('-1 day'))], 'POST', $ids['w1']);
        must($d['status'] === 'contactada' && count($d['contacts']) === 1, 'bitácora o cambio de estado');
        expect_error(function () use ($c, $ids) { call('companies.delete', ['id' => $c['id']], 'POST', $ids['w1']); }, 403);
        $ids['company'] = $c['id'];
        must(count(array_filter(call('companies.list', [], 'GET', $ids['w2']), function ($x) use ($c) { return $x['id'] === $c['id'] && $x['follow_up_date']; })) === 1, 'no aparece en el directorio común');
        return null;
    });
    check('Roles: docente de taller y persona usuaria', function () use (&$ids) {
        expect_error(function () use ($ids) { call('users.save', ['name' => 'Taller sin taller', 'role' => 'support'], 'POST', $ids['admin']); }, 400);
        expect_error(function () use ($ids) { call('users.save', ['name' => 'Usuaria sin ficha', 'role' => 'user'], 'POST', $ids['admin']); }, 400);
        $sup = call('users.save', ['name' => 'Test Taller Almacén', 'role' => 'support', 'workshop' => 'almacen'], 'POST', $ids['admin'])['id'];
        $sup2 = call('users.save', ['name' => 'Test Taller Madera', 'role' => 'support', 'workshop' => 'carpinteria'], 'POST', $ids['admin'])['id'];
        $usr = call('users.save', ['name' => 'Test Persona', 'role' => 'user', 'client_id' => $ids['client']], 'POST', $ids['admin'])['id'];
        $roster = call('auth.roster', [], 'GET');
        must(in_array($sup, array_column($roster['supports'], 'id'), true) && in_array($usr, array_column($roster['persons'], 'id'), true), 'roles nuevos ausentes del acceso');

        $cards = call('support.clients', [], 'GET', $sup);
        $mine = array_values(array_filter($cards, function ($x) use ($ids) { return $x['id'] === $ids['client']; }));
        must(count($mine) === 1 && $mine[0]['job_impact'] === 'Necesita pausas cortas' && !isset($mine[0]['profile']), 'el taller no ve las necesidades de apoyo');
        $detail = call('support.client', ['id' => $ids['client']], 'GET', $sup);
        must(count($detail['entries']) >= 1 && $detail['entries'][0]['evaluation'] === null, 'el taller no debe ver evaluaciones');
        expect_error(function () use ($ids, $sup2) { call('support.client', ['id' => $ids['client']], 'GET', $sup2); }, 403);
        expect_error(function () use ($sup) { call('clients.list', [], 'GET', $sup); }, 403);
        expect_error(function () use ($sup) { call('interventions.list', [], 'GET', $sup); }, 403);
        $fb = call('feedback.add', ['client_id' => $ids['client'], 'intervention_id' => $ids['intervention'], 'body' => 'Buen uso de los EPIs hoy'], 'POST', $sup);
        must(count($fb) === 1, 'feedback no guardado');
        expect_error(function () use ($ids) { call('feedback.add', ['client_id' => $ids['client'], 'body' => 'Hola hola'], 'POST', $ids['w1']); }, 403);
        must(count(call('interventions.get', ['id' => $ids['intervention']], 'GET', $ids['w1'])['feedback']) === 1, 'la preparadora no ve el feedback del taller');

        $me = call('me.summary', [], 'GET', $usr);
        must($me['linked'] && count($me['objectives']) === 5 && $me['sessions'][0]['autonomy'] === 2 && $me['next_appointment'] !== null, 'vista de la persona usuaria incompleta');
        must(!isset($me['profile']) && !isset($me['nif']), 'la vista de la persona usuaria no debe exponer el perfil');
        expect_error(function () use ($usr) { call('clients.list', [], 'GET', $usr); }, 403);
        expect_error(function () use ($usr) { call('support.clients', [], 'GET', $usr); }, 403);
        expect_error(function () use ($ids) { call('me.summary', [], 'GET', $ids['w1']); }, 403);
        return "taller=$sup persona=$usr";
    });
    check('Cuadro de mando de la agencia (admin.agency)', function () use (&$ids) {
        $a = call('admin.agency', [], 'GET', $ids['admin']);
        must($a['kpis']['ipi_validated'] >= 1 && $a['kpis']['companies_contacted'] >= 1, 'kpis');
        $kinds = array_column($a['alerts'], 'kind');
        must(in_array('company', $kinds, true) && in_array('referral', $kinds, true) && in_array('appointment', $kinds, true), 'faltan alertas: ' . implode(',', $kinds));
        expect_error(function () use ($ids) { call('admin.agency', [], 'GET', $ids['w1']); }, 403);
        $csv = export_rows('companies', '2000-01-01', today(), null);
        must(count($csv[1]) >= 1, 'exportación de empresas vacía');
        return count($a['alerts']) . ' alertas';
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

<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function route_auth_me(): array
{
    $locked = !app_gate_open();
    $u = $locked ? null : current_user();
    return ['user' => $u, 'csrf' => $u ? csrf_token() : null, 'gate' => $locked, 'server_ts' => time()];
}

/** Contraseña general de la aplicación (antes de cualquier acceso de personal). */
function route_auth_gate(): array
{
    require_post();
    $hash = (string)config('app_password_hash');
    if ($hash === '') {
        return ['open' => true];
    }
    usleep(700000);
    if (!password_verify(in_str('password', 100), $hash)) {
        throw new ApiError('Contraseña incorrecta.', 403);
    }
    session_regenerate_id(true);
    $_SESSION['gate'] = 1;
    return ['open' => true];
}

/**
 * Listado para la pantalla de acceso (tras la contraseña general de la app).
 * Solo nombre, color y puesto/taller de cada cuenta: nunca datos de las fichas.
 */
function route_auth_roster(): array
{
    $admins = rows("SELECT id, name, color FROM users WHERE role = 'admin' AND active = 1 ORDER BY name");
    $workers = rows("SELECT id, name, color, position FROM users WHERE role = 'worker' AND active = 1 ORDER BY name");

    $members = team_members_map();
    $groups = [];
    foreach (rows('SELECT id, name, color FROM teams WHERE active = 1 ORDER BY name') as $t) {
        $mem = $members[(int)$t['id']] ?? [];
        if (!$mem) {
            continue;
        }
        $groups[] = ['id' => (int)$t['id'], 'name' => $t['name'], 'color' => $t['color'], 'members' => $mem];
    }

    $supports = rows("SELECT id, name, color, workshop FROM users WHERE role = 'support' AND active = 1 ORDER BY name");
    $persons = rows("SELECT id, name, color FROM users WHERE role = 'user' AND active = 1 ORDER BY name");

    return ['admins' => $admins, 'groups' => $groups, 'workers' => $workers, 'supports' => $supports, 'persons' => $persons];
}

/** Al reiniciar la sesión se conserva la contraseña general ya introducida en este dispositivo. */
function gate_kept(): array
{
    return empty($_SESSION['gate']) ? [] : ['gate' => 1];
}

const PIN_MAX_FAILS = 5;
const PIN_LOCK_MINUTES = 15;

function auth_log(?int $userId, bool $ok, string $note = ''): void
{
    insert('auth_log', ['user_id' => $userId, 'ok' => $ok ? 1 : 0, 'ip' => client_ip(), 'note' => mb_substr($note, 0, 120), 'created_at' => now()]);
}

/**
 * Entrar: elegir el nombre y escribir su código personal de 4 cifras. Tras
 * 5 fallos seguidos la cuenta se bloquea 15 minutos (no se puede adivinar).
 */
function route_auth_enter(): array
{
    require_post();
    $userId = (int)in_int('user_id', 0);
    if (!$userId) {
        throw new ApiError('Selecciona tu nombre.');
    }
    // "join": se suma a la sesión ya abierta (acceso por Binomios con varias
    // personas). Sin sesión previa no tiene sentido: se comporta como entrada normal.
    $join = in_str('mode') === 'join' && session_uids();

    $u = row('SELECT id, active, pin_hash, pin_failed, pin_locked_until, auth_version FROM users WHERE id = ?', [$userId]);
    if (!$u) {
        throw new ApiError('Esa cuenta ya no existe. Recarga la pantalla de acceso.', 404);
    }
    if ((int)$u['active'] !== 1) {
        throw new ApiError('Esta cuenta está desactivada. Habla con la docente.', 403);
    }
    if (!$u['pin_hash']) {
        throw new ApiError('Tu cuenta aún no tiene código. Pídeselo a la docente.', 403);
    }
    if ($u['pin_locked_until'] && $u['pin_locked_until'] > now()) {
        auth_log($userId, false, 'bloqueada');
        throw new ApiError('Demasiados intentos fallidos. Espera hasta las ' . date('H:i', strtotime($u['pin_locked_until'])) . ' o pide a la docente un código nuevo.', 429);
    }
    if (!defined('TEST_MODE')) {
        usleep(400000);
    }
    $pin = in_str('pin', 8);
    if (!preg_match('/^\d{4}$/', $pin) || !password_verify($pin, $u['pin_hash'])) {
        $fails = (int)$u['pin_failed'] + 1;
        if ($fails >= PIN_MAX_FAILS) {
            q('UPDATE users SET pin_failed = 0, pin_locked_until = ? WHERE id = ?', [date('Y-m-d H:i:s', time() + PIN_LOCK_MINUTES * 60), $userId]);
            auth_log($userId, false, 'código incorrecto · bloqueo');
            throw new ApiError('Código incorrecto. La cuenta queda bloqueada ' . PIN_LOCK_MINUTES . ' minutos.', 429);
        }
        q('UPDATE users SET pin_failed = ? WHERE id = ?', [$fails, $userId]);
        auth_log($userId, false, 'código incorrecto');
        $left = PIN_MAX_FAILS - $fails;
        throw new ApiError('Código incorrecto. ' . ($left === 1 ? 'Te queda 1 intento.' : "Te quedan $left intentos."), 403);
    }
    q('UPDATE users SET last_login_at = ?, last_seen_at = ?, pin_failed = 0, pin_locked_until = NULL WHERE id = ?', [now(), now(), $u['id']]);
    auth_log($userId, true, $join ? 'entrada en binomio' : '');

    if ($join) {
        // Se añade a quienes ya han entrado; la persona activa no cambia.
        $_SESSION['uids'] = array_values(array_unique(array_merge(session_uids(), [(int)$u['id']])));
    } else {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
        $_SESSION = gate_kept() + ['uids' => [(int)$u['id']], 'active' => (int)$u['id'], 'seen' => time()];
    }
    $_SESSION['av'][(int)$u['id']] = (int)$u['auth_version'];
    unset($GLOBALS['__user']);

    return ['user' => current_user(), 'csrf' => csrf_token(), 'server_ts' => time()];
}

/** Cambia quién es la autora activa, entre quienes ya han entrado juntas. */
function route_auth_switch(): array
{
    require_post();
    auth();
    $target = (int)in_int('user_id', 0);
    if (!in_array($target, session_uids(), true)) {
        throw new ApiError('Esa persona no ha entrado en esta sesión.', 403);
    }
    $_SESSION['active'] = $target;
    unset($GLOBALS['__user']);
    return ['user' => current_user()];
}

/** Una persona del grupo se va del turno; el resto sigue con la sesión abierta. */
function route_auth_leave(): array
{
    require_post();
    $me = auth();
    $target = (int)in_int('user_id', $me['id']);
    if (!in_array($target, session_uids(), true)) {
        throw new ApiError('Esa persona no ha entrado en esta sesión.', 404);
    }
    session_remove_uid($target);
    unset($GLOBALS['__user']);
    if (!session_uids()) {
        $_SESSION = gate_kept();
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
        return ['user' => null];
    }
    return ['user' => current_user()];
}

function route_auth_logout(): array
{
    require_post();
    $_SESSION = gate_kept();
    unset($GLOBALS['__user']);
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_regenerate_id(true);
    }
    return ['user' => null];
}

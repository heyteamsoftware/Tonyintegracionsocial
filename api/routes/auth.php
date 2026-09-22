<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function route_auth_me(): array
{
    $u = current_user();
    return ['user' => $u, 'csrf' => $u ? csrf_token() : null, 'server_ts' => time()];
}

/**
 * Listado público para la pantalla de acceso (Administración / Grupos / Individual).
 * No expone PIN ni ningún dato de los usuarios IFC+21: solo nombre, color y puesto
 * del personal, para poder elegir con quién se entra antes de teclear el PIN.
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

    return ['admins' => $admins, 'groups' => $groups, 'workers' => $workers];
}

function route_auth_pinlogin(): array
{
    require_post();
    $userId = (int)in_int('user_id', 0);
    $pin = (string)(input()['pin'] ?? '');
    if (!$userId || !preg_match('/^\d{4}$/', $pin)) {
        throw new ApiError('Selecciona tu nombre e introduce el PIN de 4 dígitos.');
    }
    // "join": se suma a la sesión ya abierta (acceso por Grupos con varias
    // personas). Sin sesión previa no tiene sentido: se comporta como entrada normal.
    $join = in_str('mode') === 'join' && session_uids();

    // Una tablet de aula comparte IP entre toda la clase: el límite fuerte va por cuenta.
    $since = date('Y-m-d H:i:s', time() - 900);
    $failsUser = (int)val('SELECT COUNT(*) FROM login_attempts WHERE user_id = ? AND created_at > ?', [$userId, $since]);
    $failsIp = (int)val('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND created_at > ?', [client_ip(), $since]);
    if ($failsUser >= 6 || $failsIp >= 100) {
        throw new ApiError('Demasiados intentos fallidos. Espera 15 minutos antes de volver a intentarlo.', 429);
    }

    $u = row('SELECT id, pin_hash, active FROM users WHERE id = ?', [$userId]);
    if (!$u || !password_verify($pin, $u['pin_hash'])) {
        insert('login_attempts', ['user_id' => $userId, 'ip' => client_ip(), 'created_at' => now()]);
        if (random_int(1, 50) === 1) {
            q('DELETE FROM login_attempts WHERE created_at < ?', [date('Y-m-d H:i:s', time() - 86400)]);
        }
        throw new ApiError('El PIN no es correcto.', 400);
    }
    if ((int)$u['active'] !== 1) {
        throw new ApiError('Esta cuenta está desactivada. Contacta con Dirección.', 403);
    }
    if (password_needs_rehash($u['pin_hash'], PASSWORD_DEFAULT)) {
        q('UPDATE users SET pin_hash = ? WHERE id = ?', [password_hash($pin, PASSWORD_DEFAULT), $u['id']]);
    }
    q('DELETE FROM login_attempts WHERE user_id = ?', [$userId]);
    q('UPDATE users SET last_login_at = ?, last_seen_at = ? WHERE id = ?', [now(), now(), $u['id']]);

    if ($join) {
        // Se añade a quienes ya han entrado; la persona activa no cambia.
        $_SESSION['uids'] = array_values(array_unique(array_merge(session_uids(), [(int)$u['id']])));
    } else {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
        $_SESSION = ['uids' => [(int)$u['id']], 'active' => (int)$u['id'], 'seen' => time()];
    }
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
        $_SESSION = [];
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
    $_SESSION = [];
    unset($GLOBALS['__user']);
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_regenerate_id(true);
    }
    return ['user' => null];
}

function route_auth_pin(): array
{
    require_post();
    $u = auth();
    $current = (string)(input()['current'] ?? '');
    $new = (string)(input()['new'] ?? '');
    $hash = (string)val('SELECT pin_hash FROM users WHERE id = ?', [$u['id']]);
    if (!password_verify($current, $hash)) {
        throw new ApiError('El PIN actual no es correcto.');
    }
    validate_pin($new);
    if (hash_equals($current, $new)) {
        throw new ApiError('El nuevo PIN debe ser distinto del actual.');
    }
    q('UPDATE users SET pin_hash = ?, must_change_pin = 0 WHERE id = ?', [password_hash($new, PASSWORD_DEFAULT), $u['id']]);
    unset($GLOBALS['__user']);
    return ['user' => current_user()];
}

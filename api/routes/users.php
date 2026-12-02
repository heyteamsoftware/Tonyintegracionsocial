<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function route_users_list(): array
{
    admin();
    $teams = [];
    foreach (rows('SELECT tm.user_id, t.id, t.name, t.color FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.active = 1 ORDER BY t.name') as $r) {
        $teams[(int)$r['user_id']][] = ['id' => (int)$r['id'], 'name' => $r['name'], 'color' => $r['color']];
    }
    $out = [];
    foreach (rows('SELECT u.id, u.role, u.name, u.position, u.employee_code, u.color, u.academic_year, u.client_id, c.name AS client_name, u.workshop, u.active, u.last_login_at, u.last_seen_at, u.created_at, (u.pin_hash IS NOT NULL) AS has_pin, (u.pin_locked_until > NOW()) AS locked
                   FROM users u LEFT JOIN clients c ON c.id = u.client_id ORDER BY u.role, u.active DESC, u.name') as $x) {
        $x['id'] = (int)$x['id'];
        $x['client_id'] = $x['client_id'] !== null ? (int)$x['client_id'] : null;
        $x['active'] = (bool)$x['active'];
        $x['has_pin'] = (bool)$x['has_pin'];
        $x['locked'] = (bool)$x['locked'];
        $x['teams'] = $teams[$x['id']] ?? [];
        $out[] = $x;
    }
    return $out;
}

/** Cursos académicos que ya tienen alguna cuenta, del más reciente al más antiguo. */
function route_users_years(): array
{
    admin();
    return array_column(
        rows("SELECT DISTINCT academic_year AS y FROM users WHERE academic_year <> '' ORDER BY y DESC"),
        'y'
    );
}

function next_user_color(): string
{
    $n = (int)val('SELECT COUNT(*) FROM users');
    return USER_COLORS[$n % count(USER_COLORS)];
}

const DEFAULT_POSITIONS = [
    'admin'   => 'Docente / Profesorado IBR',
    'worker'  => 'Preparador/a laboral',
    'support' => 'Docente de taller',
    'user'    => 'Persona usuaria',
];

function create_user(string $name, string $role, string $position, string $code, array $extra = []): array
{
    $id = insert('users', [
        'role'          => $role,
        'name'          => $name,
        'position'      => $position !== '' ? $position : DEFAULT_POSITIONS[$role],
        'employee_code' => $code,
        'color'         => next_user_color(),
        'academic_year' => current_academic_year(),
        'client_id'     => $extra['client_id'] ?? null,
        'workshop'      => $extra['workshop'] ?? '',
        'active'        => 1,
        'created_at'    => now(),
    ]);
    return ['id' => $id, 'name' => $name, 'pin' => set_new_pin($id)];
}

/** Taller (docente de taller) o ficha vinculada (persona usuaria) según el rol. */
function role_extra(string $role): array
{
    if ($role === 'support') {
        $w = in_str('workshop', 20);
        if (!isset(WORKSHOPS[$w])) {
            throw new ApiError('Indica el taller de esta cuenta de apoyo.');
        }
        return ['workshop' => $w, 'client_id' => null];
    }
    if ($role === 'user') {
        $cid = (int)in_int('client_id', 0);
        if (!$cid || !val('SELECT id FROM clients WHERE id = ?', [$cid])) {
            throw new ApiError('Vincula la cuenta con la ficha de la persona usuaria.');
        }
        return ['client_id' => $cid, 'workshop' => ''];
    }
    return ['client_id' => null, 'workshop' => ''];
}

function route_users_save(): array
{
    require_post();
    $me = admin();
    $id = in_int('id');
    $name = need(in_str('name', 120), 'El nombre es obligatorio.');
    $role = in_enum('role', ROLES, 'worker');
    $position = in_str('position', 120);
    $code = in_str('employee_code', 30);
    $extra = role_extra($role);

    if (!$id) {
        return create_user($name, $role, $position, $code, $extra);
    }

    if (!val('SELECT id FROM users WHERE id = ?', [$id])) {
        throw new ApiError('Cuenta no encontrada.', 404);
    }
    if ($id === $me['id'] && $role !== 'admin') {
        throw new ApiError('No puedes retirar el rol de docente a tu propia cuenta.');
    }
    update('users', $id, ['name' => $name, 'role' => $role, 'position' => $position, 'employee_code' => $code] + $extra);
    return ['id' => $id];
}

/** Alta múltiple: un nombre y apellidos por línea. */
function route_users_bulk(): array
{
    require_post();
    admin();
    $lines = preg_split('/\R/u', (string)(input()['lines'] ?? ''));
    $created = [];
    $errors = [];
    foreach ($lines as $n => $line) {
        $line = trim($line);
        if ($line === '') {
            continue;
        }
        if (str_len($line) < 2) {
            $errors[] = 'Línea ' . ($n + 1) . ': el nombre es demasiado corto.';
            continue;
        }
        try {
            $created[] = create_user(substr($line, 0, 120), 'worker', '', '');
        } catch (ApiError $e) {
            $errors[] = 'Línea ' . ($n + 1) . ': ' . $e->getMessage();
        }
    }
    if (!$created && !$errors) {
        throw new ApiError('Escribe al menos un nombre.');
    }
    return ['created' => $created, 'errors' => $errors];
}

function route_users_toggle(): array
{
    require_post();
    $me = admin();
    $id = (int)in_int('id', 0);
    if ($id === $me['id']) {
        throw new ApiError('No puedes desactivar tu propia cuenta.');
    }
    $active = val('SELECT active FROM users WHERE id = ?', [$id]);
    if ($active === null) {
        throw new ApiError('Cuenta no encontrada.', 404);
    }
    q('UPDATE users SET active = ? WHERE id = ?', [(int)$active ? 0 : 1, $id]);
    return ['id' => $id, 'active' => !(int)$active];
}

/**
 * Cierra el curso actual: desactiva de golpe a toda la alumnada activa (su
 * historial de fichajes, diario y objetivos queda intacto y consultable
 * desde Informes). No toca cuentas de Dirección ni a quien ejecuta la acción.
 */
function route_users_archive_year(): array
{
    require_post();
    admin();
    $n = q("UPDATE users SET active = 0 WHERE role = 'worker' AND active = 1")->rowCount();
    return ['archived' => $n, 'next_year' => current_academic_year()];
}

/** Código nuevo para una cuenta: se muestra una sola vez y cierra sus sesiones. */
function route_users_pin(): array
{
    require_post();
    admin();
    $u = row('SELECT id, name, role FROM users WHERE id = ?', [(int)in_int('id', 0)]);
    if (!$u) {
        throw new ApiError('Cuenta no encontrada.', 404);
    }
    return ['id' => (int)$u['id'], 'name' => $u['name'], 'role' => $u['role'], 'pin' => set_new_pin((int)$u['id'])];
}

/** Códigos para varias cuentas activas: solo las que no tienen, o todas (invalida los anteriores). */
function route_users_pins(): array
{
    require_post();
    $me = admin();
    $all = in_str('scope', 10) === 'all';
    $sql = "SELECT id, name, role FROM users WHERE active = 1" . ($all ? ' AND id <> ?' : ' AND pin_hash IS NULL') . ' ORDER BY role, name';
    $out = [];
    foreach (rows($sql, $all ? [$me['id']] : []) as $u) {
        $out[] = ['id' => (int)$u['id'], 'name' => $u['name'], 'role' => $u['role'], 'pin' => set_new_pin((int)$u['id'])];
    }
    return $out;
}

/** Registro de accesos: aciertos, fallos y bloqueos, con IP. */
function route_users_access_log(): array
{
    admin();
    return array_map(function ($r) {
        $r['id'] = (int)$r['id'];
        $r['ok'] = (bool)$r['ok'];
        return $r;
    }, rows(
        'SELECT l.id, l.ok, l.ip, l.note, l.created_at, u.name, u.role FROM auth_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 200'
    ));
}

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
    foreach (rows('SELECT id, role, name, position, employee_code, color, active, must_change_pin, last_login_at, last_seen_at, created_at FROM users ORDER BY role, active DESC, name') as $x) {
        $x['id'] = (int)$x['id'];
        $x['active'] = (bool)$x['active'];
        $x['must_change_pin'] = (bool)$x['must_change_pin'];
        $x['teams'] = $teams[$x['id']] ?? [];
        $out[] = $x;
    }
    return $out;
}

function next_user_color(): string
{
    $n = (int)val('SELECT COUNT(*) FROM users');
    return USER_COLORS[$n % count(USER_COLORS)];
}

function create_user(string $name, string $role, string $position, string $code, ?string $pin): array
{
    $generated = null;
    if ($pin === null || $pin === '') {
        $pin = $generated = generate_pin();
    } else {
        validate_pin($pin);
    }
    $id = insert('users', [
        'role'           => $role,
        'name'           => $name,
        'pin_hash'       => password_hash($pin, PASSWORD_DEFAULT),
        'position'       => $position !== '' ? $position : ($role === 'admin' ? 'Dirección / RRHH' : 'Técnica en Integración Social'),
        'employee_code'  => $code,
        'color'          => next_user_color(),
        'active'         => 1,
        'must_change_pin' => $generated !== null ? 1 : 0,
        'created_at'     => now(),
    ]);
    return ['id' => $id, 'name' => $name, 'generated_pin' => $generated];
}

function route_users_save(): array
{
    require_post();
    $me = admin();
    $id = in_int('id');
    $name = need(in_str('name', 120), 'El nombre es obligatorio.');
    $role = in_enum('role', ['admin' => 1, 'worker' => 1], 'worker');
    $position = in_str('position', 120);
    $code = in_str('employee_code', 30);
    $pin = (string)(input()['pin'] ?? '');

    if (!$id) {
        return create_user($name, $role, $position, $code, $pin);
    }

    if (!val('SELECT id FROM users WHERE id = ?', [$id])) {
        throw new ApiError('Cuenta no encontrada.', 404);
    }
    if ($id === $me['id'] && $role !== 'admin') {
        throw new ApiError('No puedes retirar el rol de Dirección a tu propia cuenta.');
    }
    $data = ['name' => $name, 'role' => $role, 'position' => $position, 'employee_code' => $code];
    if ($pin !== '') {
        validate_pin($pin);
        $data['pin_hash'] = password_hash($pin, PASSWORD_DEFAULT);
        $data['must_change_pin'] = 0;
    }
    update('users', $id, $data);
    return ['id' => $id, 'generated_pin' => null];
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
            $created[] = create_user(substr($line, 0, 120), 'worker', '', '', null);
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

function route_users_reset(): array
{
    require_post();
    admin();
    $id = (int)in_int('id', 0);
    if (!val('SELECT id FROM users WHERE id = ?', [$id])) {
        throw new ApiError('Cuenta no encontrada.', 404);
    }
    $pin = generate_pin();
    q('UPDATE users SET pin_hash = ?, must_change_pin = 1 WHERE id = ?', [password_hash($pin, PASSWORD_DEFAULT), $id]);
    return ['id' => $id, 'generated_pin' => $pin];
}

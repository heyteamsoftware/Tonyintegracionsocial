<?php
/**
 * Instalador: crea las tablas, la cuenta de Dirección y (opcional) datos de demostración.
 * Pide la clave "install_key" de api/config.php y se bloquea tras usarse.
 */
declare(strict_types=1);

define('APP', true);
require __DIR__ . '/api/lib/bootstrap.php';

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');

$lock = STORAGE_DIR . '/installed.lock';
$checks = [];
$dbOk = false;
$error = '';
$done = null;

try {
    date_default_timezone_set((string)(config('timezone') ?: 'Atlantic/Canary'));
    $checks[] = [true, 'Archivo api/config.php'];
    $configOk = true;
} catch (Throwable $e) {
    $checks[] = [false, $e->getMessage()];
    $configOk = false;
}
$checks[] = [version_compare(PHP_VERSION, '7.4', '>='), 'PHP ' . PHP_VERSION . ' (mínimo 7.4)'];
$checks[] = [extension_loaded('pdo_mysql'), 'Extensión pdo_mysql'];
$checks[] = [is_dir(STORAGE_DIR) && is_writable(STORAGE_DIR), 'Permisos de escritura en api/storage'];
if ($configOk && extension_loaded('pdo_mysql')) {
    try {
        db()->query('SELECT 1');
        $dbOk = true;
        $checks[] = [true, 'Conexión con MySQL (' . config('db')['name'] . ')'];
    } catch (Throwable $e) {
        $checks[] = [false, 'Conexión con MySQL: ' . $e->getMessage()];
    }
}

$installed = is_file($lock);
if (!$installed && $dbOk) {
    try {
        if ((int)val("SELECT COUNT(*) FROM users WHERE role = 'admin'") > 0) {
            @file_put_contents($lock, date('c'));
            $installed = true;
        }
    } catch (Throwable $e) {
        // Las tablas todavía no existen.
    }
}

/** Alumnado real de 1.º de Integración Social (las «trabajadoras» de la simulación). */
const STUDENTS = [
    'Alba María Arce Hernández',
    'Taidia Barreto Cruz',
    'Dickson Benson Carmona',
    'Michell Castañeda Gaitan',
    'Airon Derek Fontanillo Rosario',
    'Marta Freissinier Barrameda',
    'Paula del Pino García Bolaños',
    'Ariadna Gómez Fernández',
    'María González Melián',
    'Candela Jorge Rodríguez',
    'Ainara Luján Vázquez',
    'Romeo Mera Sánchez',
    'Dirk Morales Janssen',
    'Carla Naranjo Rodríguez',
    'Daniel Nieto Martín',
    "Victoria Yvonne O'Shanahan Chanque",
    'Inés Pérez Trujillo',
    'Anxelicna Quesada Medina',
    'Camila Robles Gaitán',
    'Lucía Romero Perdomo',
    'Aisha Roque del Rosario',
    'Cristina del Carmen Sánchez Plaza',
    'Elena Santana Parra',
    'Yurima Socorro Melián',
    'Evelyn Suárez Álamo',
    'Brenda Maria Ventura Camino',
];

function seed_students(int $adminId): array
{
    $now = now();
    $created = [];
    foreach (STUDENTS as $i => $name) {
        $id = insert('users', [
            'role' => 'worker', 'name' => $name,
            'position' => 'Técnica en Integración Social', 'employee_code' => sprintf('IS-%03d', $i + 1),
            'color' => USER_COLORS[$i % count(USER_COLORS)], 'active' => 1, 'created_at' => $now,
        ]);
        $created[] = ['id' => $id, 'name' => $name];
    }

    $annId = insert('announcements', [
        'title' => 'Bienvenida a la aplicación de trabajo',
        'body' => "Desde hoy, esta aplicación es vuestra herramienta de trabajo en el servicio:\n\n• Fichad la entrada al comenzar la jornada y la salida al terminar. Las pausas no computan como tiempo efectivo.\n• Consultad la ficha de vuestro usuario antes de cada intervención, en especial su protocolo de emergencia.\n• Registrad en el diario cada intervención de forma objetiva y profesional.\n• Comunicad cualquier incidencia en cuanto sea posible.\n\nToda la información de la aplicación es confidencial.\n\nDirección",
        'category' => 'noticia', 'pinned' => 1, 'author_id' => $adminId, 'created_at' => $now,
    ]);
    q('INSERT INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)', [$annId, $adminId, $now]);

    return $created;
}

if (!$installed && $dbOk && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    try {
        if (!hash_equals((string)config('install_key'), (string)($_POST['install_key'] ?? ''))) {
            sleep(2);
            throw new ApiError('La clave de instalación no es correcta.');
        }
        $name = trim((string)($_POST['name'] ?? ''));
        if ($name === '') {
            throw new ApiError('Indica el nombre de la persona responsable.');
        }

        foreach (require API_DIR . '/lib/schema.php' as $sql) {
            db()->exec($sql);
        }
        if ((int)val("SELECT COUNT(*) FROM users WHERE role = 'admin'") > 0) {
            throw new ApiError('Ya existe una cuenta de Dirección: la aplicación ya estaba instalada.');
        }

        $students = tx(function () use ($name) {
            $adminId = insert('users', [
                'role' => 'admin', 'name' => $name,
                'position' => 'Dirección / RRHH', 'employee_code' => '', 'color' => '#15803D',
                'active' => 1, 'created_at' => now(),
            ]);
            return !empty($_POST['students']) ? seed_students($adminId) : [];
        });

        @file_put_contents($lock, date('c'));
        $installed = true;
        $done = ['name' => $name, 'students' => $students];
    } catch (ApiError $e) {
        $error = $e->getMessage();
    } catch (Throwable $e) {
        $error = 'Error durante la instalación: ' . $e->getMessage();
    }
}

$allOk = !in_array(false, array_column($checks, 0), true);
$h = function ($v): string { return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8'); };
?><!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Instalación · Integración Social</title>
<link rel="icon" href="assets/icons/icon.svg" type="image/svg+xml">
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #0f1e33; background: #f2f5f9; }
  .top { background: #14532d; color: #fff; padding: 28px 20px 70px; }
  .top div { max-width: 640px; margin: 0 auto; display: flex; gap: 14px; align-items: center; }
  .top img { width: 48px; height: 48px; }
  .top h1 { margin: 0; font-size: 22px; }
  .top p { margin: 2px 0 0; color: #b9d0e8; }
  main { max-width: 640px; margin: -48px auto 40px; padding: 0 16px; }
  .card { background: #fff; border: 1px solid #e3e8ef; border-radius: 16px; padding: 22px; box-shadow: 0 6px 20px rgba(15,30,51,.08); margin-bottom: 16px; }
  h2 { font-size: 17px; margin: 0 0 12px; }
  ul.checks { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
  ul.checks li { display: flex; gap: 10px; align-items: flex-start; }
  .ok { color: #15803d; font-weight: 700; } .ko { color: #b91c1c; font-weight: 700; }
  label { display: block; font-weight: 600; font-size: 14px; margin: 14px 0 6px; color: #334155; }
  input[type=text], input[type=password] { width: 100%; min-height: 46px; padding: 10px 12px; border: 1px solid #cbd4e1; border-radius: 10px; font: inherit; font-size: 16px; }
  input:focus { outline: none; border-color: #2b7fd4; box-shadow: 0 0 0 3px rgba(43,127,212,.2); }
  .check { display: flex; gap: 10px; align-items: flex-start; font-weight: 500; margin-top: 16px; }
  .check input { width: 20px; height: 20px; margin-top: 2px; }
  .hint { font-size: 13px; color: #5f6f84; margin-top: 4px; }
  button, .btn { display: inline-flex; justify-content: center; align-items: center; min-height: 48px; padding: 0 22px; margin-top: 20px; border: 0; border-radius: 12px; background: #0b4f8a; color: #fff; font: inherit; font-weight: 700; cursor: pointer; text-decoration: none; width: 100%; }
  .error { background: #fef2f2; border: 1px solid #fbcaca; color: #b91c1c; padding: 12px 14px; border-radius: 10px; margin-bottom: 14px; }
  .success { background: #dcfce7; border: 1px solid #b7ebc6; color: #15803d; padding: 12px 14px; border-radius: 10px; margin-bottom: 14px; }
  .warn { background: #fef3c7; border: 1px solid #f6d58a; color: #7c3e06; padding: 12px 14px; border-radius: 10px; margin-top: 14px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; padding: 8px; border-bottom: 1px solid #e3e8ef; }
  td code { font-size: 14px; background: #f2f5f9; padding: 2px 6px; border-radius: 6px; }
  .table { overflow-x: auto; }
</style>
</head>
<body>
<header class="top"><div><img src="assets/icons/icon.svg" alt=""><section><h1>Integración Social</h1><p>Instalación de la aplicación de trabajo</p></section></div></header>
<main>
<?php if ($done): ?>
  <section class="card">
    <div class="success"><strong>Instalación completada.</strong> La cuenta de Dirección <strong><?= $h($done['name']) ?></strong> ya puede entrar (Administración → <?= $h($done['name']) ?> → «¿Eres…?» → Entrar).</div>
    <?php if ($done['students']): ?>
      <h2>Alumnado dado de alta (<?= count($done['students']) ?>)</h2>
      <p class="hint">Entrarán por Individual (o por Grupos, si les asignas una cuadrilla), eligiendo su nombre y confirmando. No necesitan contraseña.</p>
      <div class="table"><table>
        <thead><tr><th>Nombre</th></tr></thead>
        <tbody>
        <?php foreach ($done['students'] as $c): ?>
          <tr><td><?= $h($c['name']) ?></td></tr>
        <?php endforeach; ?>
        </tbody>
      </table></div>
    <?php endif; ?>
    <div class="warn">Por seguridad, <strong>elimina el archivo install.php del servidor</strong>. El instalador ya ha quedado bloqueado.</div>
    <a class="btn" href="./">Abrir la aplicación</a>
  </section>
<?php elseif ($installed): ?>
  <section class="card">
    <div class="success"><strong>La aplicación ya está instalada.</strong></div>
    <p>Por seguridad, elimina <code>install.php</code> del servidor si todavía no lo has hecho.</p>
    <a class="btn" href="./">Ir a la aplicación</a>
  </section>
<?php else: ?>
  <section class="card">
    <h2>1. Comprobaciones del servidor</h2>
    <ul class="checks">
      <?php foreach ($checks as [$ok, $label]): ?>
        <li><span class="<?= $ok ? 'ok' : 'ko' ?>"><?= $ok ? '✓' : '✗' ?></span><span><?= $h($label) ?></span></li>
      <?php endforeach; ?>
    </ul>
  </section>
  <?php if ($allOk): ?>
  <section class="card">
    <h2>2. Cuenta de Dirección / RRHH</h2>
    <?php if ($error): ?><div class="error"><?= $h($error) ?></div><?php endif; ?>
    <form method="post" autocomplete="off">
      <label for="install_key">Clave de instalación</label>
      <input type="password" id="install_key" name="install_key" required>
      <p class="hint">Es el valor <code>install_key</code> de <code>api/config.php</code>.</p>

      <label for="name">Nombre y apellidos</label>
      <input type="text" id="name" name="name" value="<?= $h($_POST['name'] ?? '') ?>" required>
      <p class="hint">En la pantalla de acceso entrarás por Administración, eligiendo tu nombre y confirmando «¿Eres…?». No hace falta contraseña.</p>

      <label class="check"><input type="checkbox" name="students" value="1" <?= !empty($_POST['students']) || $_SERVER['REQUEST_METHOD'] !== 'POST' ? 'checked' : '' ?>>
        <span>Dar de alta al alumnado de 1.º de Integración Social (26 cuentas)</span></label>

      <button type="submit">Instalar la aplicación</button>
    </form>
  </section>
  <?php else: ?>
  <section class="card"><div class="error">Corrige los puntos marcados en rojo y recarga esta página.</div></section>
  <?php endif; ?>
<?php endif; ?>
</main>
</body>
</html>

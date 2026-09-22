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
    date_default_timezone_set((string)(config('timezone') ?: 'Europe/Madrid'));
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

function seed_demo(int $adminId): array
{
    $now = now();
    $clients = [
        [
            'code' => 'IFC-01', 'name' => 'Álex R. (ficticio)', 'birth_date' => '2004-03-15', 'group_name' => 'IFC+21 · 1.º',
            'general_info' => "Joven de 22 años. Le gusta seguir una rutina estable y anticipar los cambios con antelación.\nParticipa con agrado en actividades de grupo pequeño.",
            'communication' => 'Lenguaje oral funcional con frases cortas. Comprende mejor las instrucciones con apoyo visual (pictogramas o fotos). Conviene hablarle de frente y comprobar que ha entendido.',
            'interests' => 'Música, fútbol y el transporte (trenes y autobuses).',
            'support_needs' => "Apoyo intermitente en el uso del dinero y en desplazamientos por zonas nuevas.\nNecesita anticipación ante cambios de horario.",
            'allergies' => 'Frutos secos (reacción moderada).', 'medication' => '', 'health_notes' => '',
            'emergency_contact' => "Familia (madre): 600 000 001\nTutor del grupo: 900 000 000",
            'crisis_signs' => "Se tapa los oídos\nRepite preguntas sobre el horario\nSe balancea",
            'crisis_triggers' => "Ruidos fuertes o repentinos\nCambios de planes sin avisar",
            'crisis_protocol' => "Hablarle con calma, con frases cortas y en tono bajo\nAcompañarle a un espacio tranquilo\nOfrecerle sus auriculares\nAnticiparle con la agenda visual lo que va a pasar\nAvisar al profesorado responsable",
            'crisis_avoid' => "Gritar o hablarle varias personas a la vez\nTocarle sin avisar",
        ],
        [
            'code' => 'IFC-02', 'name' => 'Nerea C. (ficticio)', 'birth_date' => '2003-11-02', 'group_name' => 'IFC+21 · 1.º',
            'general_info' => 'Joven de 22 años, sociable y participativa. Muestra interés por aprender tareas de la vida diaria.',
            'communication' => 'Se comunica oralmente con fluidez. A veces le cuesta respetar el turno de palabra.',
            'interests' => 'Cocina, manualidades y baile.',
            'support_needs' => "Apoyo en habilidades sociales (turno de palabra, espacio personal).\nApoyo en la gestión del tiempo.",
            'allergies' => '', 'medication' => 'Antiepiléptico por la mañana (lo administra la familia en casa).',
            'health_notes' => 'Epilepsia controlada. Ante una crisis convulsiva, seguir el protocolo y llamar al 112 si dura más de 5 minutos.',
            'emergency_contact' => 'Familia (padre): 600 000 002',
            'crisis_signs' => "Mirada fija y ausente\nMovimientos repetitivos de la mano",
            'crisis_triggers' => "Falta de sueño\nLuces parpadeantes",
            'crisis_protocol' => "Mantener la calma y anotar la hora de inicio\nApartar objetos con los que pueda golpearse\nColocar algo blando bajo la cabeza\nNo sujetarla ni introducir nada en la boca\nCuando cese, colocarla de lado (posición lateral de seguridad)\nSi dura más de 5 minutos o se repite, llamar al 112\nAvisar al profesorado y a la familia",
            'crisis_avoid' => "Sujetarla durante la crisis\nDarle agua o comida hasta que esté totalmente consciente",
        ],
        [
            'code' => 'IFC-03', 'name' => 'Hugo B. (ficticio)', 'birth_date' => '2005-06-21', 'group_name' => 'IFC+21 · 2.º',
            'general_info' => 'Joven de 21 años, tranquilo y observador. Prefiere actividades individuales o en pareja.',
            'communication' => 'Poco lenguaje oral espontáneo; responde mejor a preguntas cerradas. Usa gestos para pedir ayuda.',
            'interests' => 'Videojuegos, dibujo y animales.',
            'support_needs' => "Apoyo extenso para iniciar interacciones.\nApoyo en la planificación de actividades de ocio.",
            'allergies' => '', 'medication' => '', 'health_notes' => '',
            'emergency_contact' => 'Familia (madre): 600 000 003',
            'crisis_signs' => "Se aísla y deja de responder\nSe muerde la manga",
            'crisis_triggers' => "Esperas largas\nSentirse observado por desconocidos",
            'crisis_protocol' => "Darle espacio sin dejarle solo\nOfrecerle una tarea sencilla de su interés\nUsar frases muy cortas y darle tiempo para responder\nAvisar al profesorado responsable",
            'crisis_avoid' => "Insistir en que hable\nObligarle a mirar a los ojos",
        ],
    ];
    $clientIds = [];
    foreach ($clients as $c) {
        $clientIds[] = insert('clients', $c + ['active' => 1, 'created_at' => $now]);
    }

    $names = ['Lucía Fernández', 'Marta Ruiz', 'Sara Gómez', 'Paula Navarro', 'Irene Molina', 'Carmen Ortega'];
    $credentials = [];
    $workerIds = [];
    foreach ($names as $i => $name) {
        $pin = generate_pin();
        $workerIds[] = insert('users', [
            'role' => 'worker', 'name' => $name,
            'pin_hash' => password_hash($pin, PASSWORD_DEFAULT),
            'position' => 'Técnica en Integración Social', 'employee_code' => sprintf('IS-%03d', $i + 1),
            'color' => USER_COLORS[($i + 1) % count(USER_COLORS)], 'active' => 1, 'must_change_pin' => 1, 'created_at' => $now,
        ]);
        $credentials[] = ['name' => $name, 'pin' => $pin];
    }

    $teams = [
        ['Cuadrilla Azul', '#1463B3', 0, [0, 1]],
        ['Cuadrilla Verde', '#0E9384', 1, [2, 3]],
        ['Cuadrilla Violeta', '#7C3AED', 2, [4, 5]],
    ];
    $objectives = [
        [['autonomia', 'Trabajar el uso del dinero en compras sencillas', 'Paga en la cafetería con monedas y comprueba el cambio con ayuda.'], ['comunicacion', 'Fomentar el contacto visual durante la conversación', 'Mantiene la mirada al saludar y al responder preguntas sencillas.']],
        [['social', 'Respetar el turno de palabra en grupo', 'Espera su turno en la asamblea con una señal visual como apoyo.'], ['autonomia', 'Preparar una receta sencilla siguiendo pasos', 'Sigue una receta con pictogramas de 4 pasos.']],
        [['comunicacion', 'Pedir ayuda de forma adecuada', 'Utiliza un gesto o una palabra acordada para pedir ayuda.'], ['ocio', 'Planificar una actividad de ocio en la agenda', 'Elige entre dos opciones y la anota en su agenda semanal.']],
    ];
    $ws = week_start();
    foreach ($teams as $i => [$name, $color, $clientIdx, $members]) {
        $teamId = insert('teams', ['name' => $name, 'client_id' => $clientIds[$clientIdx], 'color' => $color, 'active' => 1, 'created_at' => $now]);
        foreach ($members as $m) {
            q('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [$teamId, $workerIds[$m]]);
        }
        foreach ($objectives[$i] as [$area, $title, $desc]) {
            insert('objectives', [
                'team_id' => $teamId, 'area' => $area, 'title' => $title, 'description' => $desc, 'week_start' => $ws,
                'progress' => 0, 'status' => 'pendiente', 'created_by' => $adminId, 'created_at' => $now,
            ]);
        }
    }

    $annId = insert('announcements', [
        'title' => 'Bienvenida a la aplicación de trabajo',
        'body' => "Desde hoy, esta aplicación es vuestra herramienta de trabajo en el servicio:\n\n• Fichad la entrada al comenzar la jornada y la salida al terminar. Las pausas no computan como tiempo efectivo.\n• Consultad la ficha de vuestro usuario antes de cada intervención, en especial su protocolo de emergencia.\n• Registrad en el diario cada intervención de forma objetiva y profesional.\n• Comunicad cualquier incidencia en cuanto sea posible.\n\nToda la información de la aplicación es confidencial.\n\nDirección",
        'category' => 'noticia', 'pinned' => 1, 'author_id' => $adminId, 'created_at' => $now,
    ]);
    q('INSERT INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)', [$annId, $adminId, $now]);

    return $credentials;
}

if (!$installed && $dbOk && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    try {
        if (!hash_equals((string)config('install_key'), (string)($_POST['install_key'] ?? ''))) {
            sleep(2);
            throw new ApiError('La clave de instalación no es correcta.');
        }
        $name = trim((string)($_POST['name'] ?? ''));
        $pin = (string)($_POST['pin'] ?? '');
        if ($name === '') {
            throw new ApiError('Indica el nombre de la persona responsable.');
        }
        validate_pin($pin);
        if ($pin !== (string)($_POST['pin2'] ?? '')) {
            throw new ApiError('Los PIN no coinciden.');
        }

        foreach (require API_DIR . '/lib/schema.php' as $sql) {
            db()->exec($sql);
        }
        if ((int)val("SELECT COUNT(*) FROM users WHERE role = 'admin'") > 0) {
            throw new ApiError('Ya existe una cuenta de Dirección: la aplicación ya estaba instalada.');
        }

        $credentials = tx(function () use ($name, $pin) {
            $adminId = insert('users', [
                'role' => 'admin', 'name' => $name,
                'pin_hash' => password_hash($pin, PASSWORD_DEFAULT),
                'position' => 'Dirección / RRHH', 'employee_code' => '', 'color' => '#15803D',
                'active' => 1, 'must_change_pin' => 0, 'created_at' => now(),
            ]);
            return !empty($_POST['demo']) ? seed_demo($adminId) : [];
        });

        @file_put_contents($lock, date('c'));
        $installed = true;
        $done = ['name' => $name, 'demo' => $credentials];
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
    <div class="success"><strong>Instalación completada.</strong> La cuenta de Dirección <strong><?= $h($done['name']) ?></strong> ya puede iniciar sesión (Administración → <?= $h($done['name']) ?> → PIN).</div>
    <?php if ($done['demo']): ?>
      <h2>Cuentas de demostración</h2>
      <p class="hint">Se han creado 3 usuarios IFC+21 ficticios, 3 cuadrillas con objetivos de esta semana y 6 trabajadoras de prueba. Copia estos PIN ahora: no se volverán a mostrar (se pedirá cambiarlos al entrar, desde Individual → nombre → PIN).</p>
      <div class="table"><table>
        <thead><tr><th>Trabajadora</th><th>PIN provisional</th></tr></thead>
        <tbody>
        <?php foreach ($done['demo'] as $c): ?>
          <tr><td><?= $h($c['name']) ?></td><td><code><?= $h($c['pin']) ?></code></td></tr>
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
      <p class="hint">En la pantalla de acceso se mostrará solo tu nombre; el PIN es lo que te identifica.</p>

      <label for="pin">PIN (4 dígitos)</label>
      <input type="password" id="pin" name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="new-password" required>
      <label for="pin2">Repite el PIN</label>
      <input type="password" id="pin2" name="pin2" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="new-password" required>

      <label class="check"><input type="checkbox" name="demo" value="1" <?= !empty($_POST['demo']) || $_SERVER['REQUEST_METHOD'] !== 'POST' ? 'checked' : '' ?>>
        <span>Crear datos de demostración (usuarios IFC+21 ficticios, cuadrillas, objetivos y 6 trabajadoras de prueba)</span></label>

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

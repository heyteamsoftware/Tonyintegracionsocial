<?php
declare(strict_types=1);

if (!defined('APP')) {
    http_response_code(403);
    exit;
}

define('API_DIR', dirname(__DIR__));
define('STORAGE_DIR', API_DIR . '/storage');

const INTERVENTION_TYPES = [
    'taller'  => 'Sesión de taller',
    'acogida' => 'Entrevista / acogida',
    'bae'     => 'Búsqueda de empleo',
    'empresa' => 'Apoyo en empresa',
];
const WORKSHOPS = [
    'almacen'     => 'Almacén',
    'restaurante' => 'Restaurante / Bar',
    'carpinteria' => 'Carpintería',
    'fabricacion' => 'Fabricación',
];
const PROGRAMS = ['IFC+21' => 'IFC+21', 'CFGB' => 'CFGB'];
const ROLES = ['admin' => 'Docente / Administración', 'worker' => 'Preparador/a laboral', 'support' => 'Apoyo natural / Docente de taller', 'user' => 'Persona usuaria'];
const SUPPORT_TECHNIQUES = [
    'modelado'           => 'Modelado',
    'encadenamiento'     => 'Encadenamiento',
    'instruccion_verbal' => 'Instrucción verbal',
    'pictogramas_qr'     => 'Pictogramas QR',
    'agendas_visuales'   => 'Agendas visuales DUA',
];
const SESSION_INDICATORS = ['puntualidad', 'asistencia', 'uniforme_epis', 'herramientas_orden'];
const INDICATOR_VALUES = ['si', 'parcial', 'no'];
const AUTONOMY_LEVELS = [1 => 'En desarrollo (apoyo total)', 2 => 'Apoyo puntual', 3 => 'Autónomo/a con supervisión', 4 => 'Plenamente autónomo/a'];
const IPI_STATUS = ['borrador' => 'Borrador', 'enviado' => 'Pendiente de validar', 'validado' => 'Validado', 'devuelto' => 'Devuelto para revisar'];
const IPI_PHASE_STATUS = ['pendiente', 'en_curso', 'conseguido'];
const COMPANY_STATUS = [
    'en_espera'   => 'En espera',
    'contactada'  => 'Contactada',
    'propuesta'   => 'Presentada propuesta ALMA-Talent',
    'colabora'    => 'Colabora',
    'no_colabora' => 'No colabora',
];
const ENTITY_TYPES = ['ordinaria' => 'Empresa ordinaria', 'cee' => 'Centro Especial de Empleo', 'insercion' => 'Empresa de Inserción', 'ong' => 'ONG'];
const CONTACT_KINDS = ['visita' => 'Visita', 'llamada' => 'Llamada', 'correo' => 'Correo', 'reunion' => 'Reunión'];
const REFERRAL_STATUS = ['abierta' => 'En curso', 'cerrada' => 'Finalizada'];
const ACHIEVEMENT_LEVELS = [1 => 'No conseguido', 2 => 'En proceso', 3 => 'Conseguido', 4 => 'Superado'];
const OBJECTIVE_AREAS = [
    'autonomia'    => 'Autonomía personal',
    'comunicacion' => 'Comunicación',
    'social'       => 'Habilidades sociales',
    'ocio'         => 'Ocio y tiempo libre',
    'academico'    => 'Académico',
    'conductual'   => 'Conductual',
];
const OBJECTIVE_STATUS = [
    'pendiente'     => 'Pendiente',
    'en_curso'      => 'En curso',
    'conseguido'    => 'Conseguido',
    'no_conseguido' => 'No conseguido',
];
const ANNOUNCEMENT_CATEGORIES = [
    'noticia'      => 'Noticia',
    'recordatorio' => 'Recordatorio',
    'protocolo'    => 'Cambio de protocolo',
    'urgente'      => 'Urgente',
];
const INCIDENT_SEVERITIES = ['baja' => 'Baja', 'media' => 'Media', 'alta' => 'Alta', 'critica' => 'Crítica'];
const INCIDENT_CATEGORIES = [
    'conducta'    => 'Conducta',
    'salud'       => 'Salud',
    'accidente'   => 'Accidente / caída',
    'convivencia' => 'Convivencia',
    'perdida'     => 'Pérdida / desorientación',
    'material'    => 'Material / instalaciones',
    'otra'        => 'Otra',
];
const INCIDENT_STATUS = ['abierta' => 'Abierta', 'en_revision' => 'En revisión', 'cerrada' => 'Cerrada'];
const RUBRIC_CRITERIA = ['objectivity', 'relevance', 'language', 'completeness'];
const USER_COLORS = ['#1463B3', '#0E9384', '#7C3AED', '#C2410C', '#0369A1', '#15803D', '#BE185D', '#4338CA', '#A16207', '#0F766E'];

/** Error controlado: su mensaje se muestra tal cual a la usuaria. */
final class ApiError extends Exception
{
    public $status;

    public function __construct(string $message, int $status = 400)
    {
        parent::__construct($message);
        $this->status = $status;
    }
}

// ---------------------------------------------------------------------------
// Configuración y base de datos
// ---------------------------------------------------------------------------

function config(?string $key = null)
{
    static $cfg = null;
    if ($cfg === null) {
        $file = API_DIR . '/config.php';
        if (!is_file($file)) {
            throw new ApiError('Falta api/config.php. Copia config.example.php y rellena los datos de conexión.', 500);
        }
        $cfg = require $file;
    }
    return $key === null ? $cfg : ($cfg[$key] ?? null);
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $c = config('db');
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], (int)($c['port'] ?? 3306), $c['name']);
    $pdo = new PDO($dsn, $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
    // Todas las fechas se generan en PHP, pero alineamos MySQL por coherencia.
    $pdo->exec("SET time_zone = '" . (new DateTime())->format('P') . "'");
    return $pdo;
}

function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}

function rows(string $sql, array $params = []): array
{
    return q($sql, $params)->fetchAll();
}

function row(string $sql, array $params = []): ?array
{
    $r = q($sql, $params)->fetch();
    return $r === false ? null : $r;
}

function val(string $sql, array $params = [])
{
    $v = q($sql, $params)->fetchColumn();
    return $v === false ? null : $v;
}

function insert(string $table, array $data): int
{
    $cols = array_keys($data);
    $sql = 'INSERT INTO `' . $table . '` (`' . implode('`,`', $cols) . '`) VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')';
    q($sql, array_values(array_map('db_value', $data)));
    return (int)db()->lastInsertId();
}

function update(string $table, int $id, array $data): void
{
    $set = implode(',', array_map(function ($c) { return "`$c` = ?"; }, array_keys($data)));
    $params = array_values(array_map('db_value', $data));
    $params[] = $id;
    q('UPDATE `' . $table . '` SET ' . $set . ' WHERE id = ?', $params);
}

function db_value($v)
{
    return is_bool($v) ? (int)$v : $v;
}

function tx(callable $fn)
{
    $pdo = db();
    if ($pdo->inTransaction()) {
        return $fn();
    }
    $pdo->beginTransaction();
    try {
        $result = $fn();
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

/** Lista segura de enteros para cláusulas IN (). */
function id_list(array $ids): string
{
    $ids = array_filter(array_map('intval', $ids));
    return $ids ? implode(',', $ids) : '0';
}

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

function now(): string
{
    return date('Y-m-d H:i:s');
}

function today(): string
{
    return date('Y-m-d');
}

/** Lunes de la semana que contiene $date. */
function week_start(?string $date = null): string
{
    $d = new DateTime($date ?: 'today');
    $d->modify('monday this week');
    return $d->format('Y-m-d');
}

/** Curso académico actual, p. ej. "2026-2027" (de septiembre a agosto). */
function current_academic_year(): string
{
    $y = (int)date('Y');
    return (int)date('n') >= 9 ? "$y-" . ($y + 1) : ($y - 1) . "-$y";
}

// ---------------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------------

function method(): string
{
    return $GLOBALS['__TEST_METHOD'] ?? ($_SERVER['REQUEST_METHOD'] ?? 'GET');
}

function require_post(): void
{
    if (method() !== 'POST') {
        throw new ApiError('Método no permitido.', 405);
    }
}

function input(): array
{
    if (isset($GLOBALS['__TEST_INPUT'])) {
        return $GLOBALS['__TEST_INPUT'];
    }
    static $in = null;
    if ($in !== null) {
        return $in;
    }
    $in = $_GET;
    $type = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($type, 'application/json') !== false) {
        $json = json_decode((string)file_get_contents('php://input'), true);
        if (is_array($json)) {
            $in = array_merge($in, $json);
        }
    } else {
        if (method() === 'POST' && empty($_POST) && empty($_FILES) && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
            throw new ApiError('El envío supera el tamaño máximo permitido por el servidor. Prueba con una imagen más pequeña.', 413);
        }
        $in = array_merge($in, $_POST);
    }
    return $in;
}

function str_len(string $s): int
{
    return function_exists('mb_strlen') ? mb_strlen($s) : strlen($s);
}

function in_str(string $key, int $max = 255): string
{
    $v = input()[$key] ?? '';
    if (is_array($v) || is_bool($v)) {
        return '';
    }
    $v = trim(str_replace("\r\n", "\n", (string)$v));
    return function_exists('mb_substr') ? mb_substr($v, 0, $max) : substr($v, 0, $max);
}

function in_int(string $key, ?int $default = null): ?int
{
    $v = input()[$key] ?? null;
    if ($v === null || $v === '' || is_array($v) || !is_numeric($v)) {
        return $default;
    }
    return (int)$v;
}

function in_bool(string $key): bool
{
    $v = input()[$key] ?? false;
    return $v === true || $v === 1 || $v === '1' || $v === 'true' || $v === 'on';
}

function in_ids(string $key): array
{
    $v = input()[$key] ?? [];
    if (is_string($v)) {
        $v = $v === '' ? [] : explode(',', $v);
    }
    if (!is_array($v)) {
        return [];
    }
    $ids = array_filter(array_map('intval', $v), function ($x) { return $x > 0; });
    return array_values(array_unique($ids));
}

function in_date(string $key, ?string $default = null): ?string
{
    $v = in_str($key, 10);
    if ($v === '') {
        return $default;
    }
    $d = DateTime::createFromFormat('!Y-m-d', $v);
    if (!$d || $d->format('Y-m-d') !== $v) {
        throw new ApiError('La fecha indicada no es válida.');
    }
    return $v;
}

/** Acepta "Y-m-d H:i", "Y-m-dTH:i" y con segundos. */
function in_datetime(string $key, ?string $default = null): ?string
{
    $v = str_replace('T', ' ', in_str($key, 19));
    if ($v === '') {
        return $default;
    }
    foreach (['!Y-m-d H:i:s', '!Y-m-d H:i'] as $fmt) {
        $d = DateTime::createFromFormat($fmt, $v);
        if ($d) {
            return $d->format('Y-m-d H:i:s');
        }
    }
    throw new ApiError('La fecha y hora indicadas no son válidas.');
}

function in_enum(string $key, array $allowed, ?string $default = null, string $message = 'Hay un valor no válido en el formulario.'): string
{
    $v = in_str($key, 40);
    if ($v === '' && $default !== null) {
        return $default;
    }
    if (!array_key_exists($v, $allowed)) {
        throw new ApiError($message);
    }
    return $v;
}

function need(string $value, string $message): string
{
    if ($value === '') {
        throw new ApiError($message);
    }
    return $value;
}

function client_ip(): string
{
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
}

function excerpt(?string $text, int $len): string
{
    $text = trim(preg_replace('/\s+/u', ' ', (string)$text));
    if (str_len($text) <= $len) {
        return $text;
    }
    return rtrim(function_exists('mb_substr') ? mb_substr($text, 0, $len) : substr($text, 0, $len)) . '…';
}

/**
 * Datos de formularios estructurados (fichas, entrevista, IPI, análisis de puesto):
 * solo claves simples, textos acotados y profundidad limitada. Se guardan como
 * JSON y la interfaz siempre los escapa al pintarlos.
 */
function clean_tree($v, int $depth = 0)
{
    if ($depth > 4) {
        return null;
    }
    if (is_array($v)) {
        $out = [];
        $n = 0;
        foreach ($v as $k => $x) {
            if (++$n > 80) {
                break;
            }
            if (is_string($k) && !preg_match('/^[a-z][a-z0-9_]{0,39}$/', $k)) {
                continue;
            }
            $c = clean_tree($x, $depth + 1);
            if ($c === null) {
                continue;
            }
            if (is_int($k)) {
                $out[] = $c;
            } else {
                $out[$k] = $c;
            }
        }
        return $out;
    }
    if (is_bool($v) || is_int($v) || is_float($v)) {
        return $v;
    }
    if (is_string($v)) {
        $v = trim(str_replace("\r\n", "\n", $v));
        return function_exists('mb_substr') ? mb_substr($v, 0, 10000) : substr($v, 0, 10000);
    }
    return null;
}

/** Lee un objeto estructurado (también admite un JSON en texto, p. ej. desde FormData). */
function in_tree(string $key, int $maxBytes = 65536): array
{
    $v = input()[$key] ?? [];
    if (is_string($v)) {
        $decoded = json_decode($v, true);
        $v = is_array($decoded) ? $decoded : [];
    }
    if (!is_array($v)) {
        return [];
    }
    $clean = clean_tree($v);
    if (strlen((string)json_encode($clean)) > $maxBytes) {
        throw new ApiError('El formulario es demasiado extenso.', 413);
    }
    return $clean;
}

// ---------------------------------------------------------------------------
// Cifrado de datos personales y de salud (AES-256-GCM, clave en config.php)
// ---------------------------------------------------------------------------

const SEAL_PREFIX = 'enc:v1:';

function data_key(): string
{
    static $key = null;
    if ($key === null) {
        $raw = base64_decode((string)config('data_key'), true);
        if ($raw === false || strlen($raw) !== 32) {
            throw new ApiError('Falta la clave de cifrado (data_key) en api/config.php.', 500);
        }
        $key = $raw;
    }
    return $key;
}

function seal(string $plain): string
{
    if ($plain === '') {
        return '';
    }
    $iv = random_bytes(12);
    $tag = '';
    $ct = openssl_encrypt($plain, 'aes-256-gcm', data_key(), OPENSSL_RAW_DATA, $iv, $tag);
    if ($ct === false) {
        throw new ApiError('No se ha podido cifrar la información.', 500);
    }
    return SEAL_PREFIX . base64_encode($iv . $tag . $ct);
}

/** Descifra; un texto sin prefijo es un dato anterior al cifrado y se devuelve tal cual. */
function unseal(?string $value): string
{
    $value = (string)$value;
    if (strncmp($value, SEAL_PREFIX, strlen(SEAL_PREFIX)) !== 0) {
        return $value;
    }
    $raw = base64_decode(substr($value, strlen(SEAL_PREFIX)), true);
    if ($raw === false || strlen($raw) < 29) {
        return '';
    }
    $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', data_key(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
    if ($plain === false) {
        throw new ApiError('No se ha podido descifrar la información guardada.', 500);
    }
    return $plain;
}

function seal_json(array $data): string
{
    return $data ? seal((string)json_encode($data, JSON_UNESCAPED_UNICODE)) : '';
}

function unseal_json(?string $value): array
{
    $plain = unseal($value);
    if ($plain === '') {
        return [];
    }
    $data = json_decode($plain, true);
    return is_array($data) ? $data : [];
}

// ---------------------------------------------------------------------------
// Sesión y permisos
// ---------------------------------------------------------------------------

function start_session(): void
{
    if (defined('TEST_MODE') || session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $dir = STORAGE_DIR . '/sessions';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    if (is_dir($dir) && is_writable($dir)) {
        // Carpeta propia: la limpieza de sesiones de otras webs del hosting no nos afecta.
        session_save_path($dir);
    }
    $lifetime = 60 * 60 * 24 * 14;
    ini_set('session.gc_maxlifetime', (string)$lifetime);
    ini_set('session.use_strict_mode', '1');
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $path = rtrim(str_replace('\\', '/', dirname(dirname($_SERVER['SCRIPT_NAME'] ?? '/'))), '/') . '/';
    session_name('ISAPP');
    session_set_cookie_params([
        'lifetime' => $lifetime,
        'path'     => $path,
        'secure'   => $https,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/**
 * Una sesión puede representar a varias personas a la vez (login por Grupos,
 * cuando dos o tres trabajadoras comparten la misma tablet): $_SESSION['uids']
 * guarda a todas las que han entrado y $_SESSION['active'] cuál de ellas es
 * la autora de lo que se registre ahora mismo. auth()/current_user() siempre
 * devuelven a la persona activa; las demás aparecen en 'session_mates'.
 */
function session_uids(): array
{
    if (isset($_SESSION['uids']) && is_array($_SESSION['uids'])) {
        return array_values(array_unique(array_map('intval', $_SESSION['uids'])));
    }
    if (isset($_SESSION['uid'])) {
        return [(int)$_SESSION['uid']];
    }
    return [];
}

function session_active_uid(): int
{
    $uids = session_uids();
    if (!$uids) {
        return 0;
    }
    $active = (int)($_SESSION['active'] ?? $uids[0]);
    return in_array($active, $uids, true) ? $active : $uids[0];
}

/** Código de 4 cifras al azar, sin los muy fáciles de adivinar. */
function generate_pin(): string
{
    $weak = ['1234', '4321', '0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '1212', '2580', '0123', '9876', '6789', '1122'];
    do {
        $pin = str_pad((string)random_int(0, 9999), 4, '0', STR_PAD_LEFT);
    } while (in_array($pin, $weak, true));
    return $pin;
}

/** Asigna un código nuevo, desbloquea la cuenta y cierra sus sesiones abiertas. */
function set_new_pin(int $uid): string
{
    $pin = generate_pin();
    q('UPDATE users SET pin_hash = ?, pin_failed = 0, pin_locked_until = NULL, auth_version = auth_version + 1 WHERE id = ?', [password_hash($pin, PASSWORD_DEFAULT), $uid]);
    return $pin;
}

function session_remove_uid(int $uid): void
{
    $uids = array_values(array_diff(session_uids(), [$uid]));
    $_SESSION['uids'] = $uids;
    if (session_active_uid() === $uid) {
        $_SESSION['active'] = $uids[0] ?? null;
    }
    unset($_SESSION['uid']);
}

function current_user(): ?array
{
    $uid = session_active_uid();
    if (!$uid) {
        return null;
    }
    if (isset($GLOBALS['__user']) && $GLOBALS['__user']['id'] === $uid) {
        return $GLOBALS['__user'];
    }
    $u = row('SELECT id, role, name, position, employee_code, color, client_id, workshop, auth_version FROM users WHERE id = ? AND active = 1', [$uid]);
    // Un código nuevo (o una sesión anterior a los códigos) invalida la sesión de esa persona.
    if ($u && !defined('TEST_MODE') && (int)($_SESSION['av'][$uid] ?? -1) !== (int)$u['auth_version']) {
        $u = null;
    }
    if (!$u) {
        // La cuenta activa ya no es válida (p. ej. desactivada entre medias):
        // la quitamos de la sesión y probamos con quien quede, si queda alguien.
        session_remove_uid($uid);
        return current_user();
    }
    unset($u['auth_version']);
    $u['id'] = (int)$u['id'];
    $u['client_id'] = $u['client_id'] !== null ? (int)$u['client_id'] : null;

    $mateIds = array_diff(session_uids(), [$uid]);
    $u['session_mates'] = $mateIds
        ? rows('SELECT id, name, color FROM users WHERE id IN (' . id_list($mateIds) . ') AND active = 1 ORDER BY name')
        : [];

    $GLOBALS['__user'] = $u;

    // Latido de presencia: como mucho una escritura cada 45 s por sesión.
    $t = time();
    if ((int)($_SESSION['seen'] ?? 0) < $t - 45) {
        q('UPDATE users SET last_seen_at = ? WHERE id = ?', [now(), $uid]);
        $_SESSION['seen'] = $t;
    }
    return $u;
}

function auth(): array
{
    $u = current_user();
    if (!$u) {
        throw new ApiError('Tu sesión ha caducado. Vuelve a iniciar sesión.', 401);
    }
    return $u;
}

function admin(): array
{
    $u = auth();
    if ($u['role'] !== 'admin') {
        throw new ApiError('Esta acción está reservada a la docente / administración.', 403);
    }
    return $u;
}

function require_role(string ...$roles): array
{
    $u = auth();
    if (!in_array($u['role'], $roles, true)) {
        throw new ApiError('Tu perfil no tiene acceso a esta sección.', 403);
    }
    return $u;
}

/** Docente o preparador/a laboral: el equipo que gestiona expedientes y empresas. */
function staff(): array
{
    return require_role('admin', 'worker');
}

/** Valida el id de persona usuaria recibido y que quien pide pueda trabajar con ella. */
function client_for(array $u, string $key = 'client_id'): int
{
    $id = (int)in_int($key, 0);
    $active = $id ? val('SELECT active FROM clients WHERE id = ?', [$id]) : null;
    if ($active === null) {
        throw new ApiError('Persona usuaria no encontrada.', 404);
    }
    if (!can_access_client($u, $id) || ($u['role'] !== 'admin' && !(int)$active)) {
        throw new ApiError('Esta persona usuaria no está asignada a tu binomio.', 403);
    }
    return $id;
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(20));
    }
    return $_SESSION['csrf'];
}

function check_csrf(): void
{
    if (defined('TEST_MODE')) {
        return;
    }
    $sent = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if ($sent === '' || !hash_equals((string)($_SESSION['csrf'] ?? ''), $sent)) {
        throw new ApiError('Token de seguridad no válido. Recarga la aplicación.', 419);
    }
}

function worker_team_ids(int $uid): array
{
    return array_map('intval', array_column(
        rows('SELECT tm.team_id FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE tm.user_id = ? AND t.active = 1', [$uid]),
        'team_id'
    ));
}

function worker_client_ids(int $uid): array
{
    return array_map('intval', array_column(
        rows('SELECT DISTINCT t.client_id FROM teams t JOIN team_members tm ON tm.team_id = t.id WHERE tm.user_id = ? AND t.active = 1 AND t.client_id IS NOT NULL', [$uid]),
        'client_id'
    ));
}

function can_access_client(array $user, int $clientId): bool
{
    if ($user['role'] === 'admin') {
        return true;
    }
    return $user['role'] === 'worker' && in_array($clientId, worker_client_ids($user['id']), true);
}

/** Docente de taller: solo personas usuarias activas de su taller. */
function support_can_see(array $user, int $clientId): bool
{
    if ($user['role'] !== 'support' || ($user['workshop'] ?? '') === '') {
        return false;
    }
    return (bool)val('SELECT id FROM clients WHERE id = ? AND active = 1 AND workshop = ?', [$clientId, $user['workshop']]);
}

/** team_id => [{id, name, color}] con las integrantes activas de cada cuadrilla. */
function team_members_map(): array
{
    $map = [];
    $sql = 'SELECT tm.team_id, u.id, u.name, u.color FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE u.active = 1 ORDER BY u.name';
    foreach (rows($sql) as $r) {
        $map[(int)$r['team_id']][] = ['id' => (int)$r['id'], 'name' => $r['name'], 'color' => $r['color']];
    }
    return $map;
}

// ---------------------------------------------------------------------------
// Ficheros
// ---------------------------------------------------------------------------

function store_image(array $file): string
{
    $err = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
        throw new ApiError('La imagen es demasiado grande.');
    }
    if ($err !== UPLOAD_ERR_OK) {
        throw new ApiError('No se ha podido recibir la imagen. Inténtalo de nuevo.');
    }
    $maxMb = (int)(config('upload_max_mb') ?: 6);
    if ((int)$file['size'] > $maxMb * 1024 * 1024) {
        throw new ApiError("La imagen supera el máximo de {$maxMb} MB.");
    }
    $info = @getimagesize($file['tmp_name']);
    $types = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_WEBP => 'webp'];
    if (!$info || !isset($types[$info[2]])) {
        throw new ApiError('El archivo adjunto debe ser una imagen JPG, PNG o WebP.');
    }
    $rel = date('Y/m');
    $dir = STORAGE_DIR . '/uploads/' . $rel;
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) {
        throw new ApiError('El servidor no permite guardar imágenes (carpeta api/storage sin permisos de escritura).', 500);
    }
    $name = bin2hex(random_bytes(16)) . '.' . $types[$info[2]];
    if (!move_uploaded_file($file['tmp_name'], $dir . '/' . $name)) {
        throw new ApiError('No se ha podido guardar la imagen.', 500);
    }
    return $rel . '/' . $name;
}

function delete_image(?string $rel): void
{
    if ($rel && preg_match('#^\d{4}/\d{2}/[a-f0-9]{32}\.(jpg|png|webp)$#', $rel)) {
        @unlink(STORAGE_DIR . '/uploads/' . $rel);
    }
}

function send_file(string $path): void
{
    if (!is_file($path)) {
        throw new ApiError('Archivo no encontrado.', 404);
    }
    $types = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];
    $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
    header('Content-Type: ' . ($types[$ext] ?? 'application/octet-stream'));
    header('Content-Length: ' . filesize($path));
    header('Cache-Control: private, max-age=86400');
    readfile($path);
    exit;
}

// ---------------------------------------------------------------------------
// Enrutado
// ---------------------------------------------------------------------------

const CSRF_EXEMPT = ['auth.enter', 'auth.logout', 'visits.ping', 'auth.gate'];
const GATE_EXEMPT = ['auth.me', 'auth.gate', 'visits.ping'];
// Los perfiles de consulta solo llegan a sus propios módulos de la API.
const ROLE_ROUTES = [
    'support' => ['auth', 'visits', 'support', 'feedback'],
    'user'    => ['auth', 'visits', 'me'],
];
const GATE_LOCKED_MSG ='Acceso restringido. Introduce la contraseña de la aplicación.';

function app_gate_open(): bool
{
    // La contraseña general se exige en la entrada HTTP; la prueba interna llama a la API directamente.
    if (defined('TEST_MODE') || (string)config('app_password_hash') === '') {
        return true;
    }
    return !empty($_SESSION['gate']);
}

function dispatch(string $route)
{
    if (!preg_match('/^([a-z]+)\.([a-z_]+)$/', $route, $m)) {
        throw new ApiError('Ruta no válida.', 404);
    }
    $file = API_DIR . '/routes/' . $m[1] . '.php';
    $fn = 'route_' . $m[1] . '_' . $m[2];
    if (!is_file($file)) {
        throw new ApiError('Ruta no encontrada.', 404);
    }
    require_once $file;
    if (!function_exists($fn)) {
        throw new ApiError('Ruta no encontrada.', 404);
    }
    if (method() === 'POST' && !in_array($route, CSRF_EXEMPT, true)) {
        check_csrf();
    }
    $u = session_active_uid() ? current_user() : null;
    if ($u && isset(ROLE_ROUTES[$u['role']]) && !in_array($m[1], ROLE_ROUTES[$u['role']], true)) {
        throw new ApiError('Tu perfil no tiene acceso a esta sección.', 403);
    }
    return $fn();
}

<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

/*
 * Módulo 4: CRM sencillo de prospección empresarial. El directorio es común a
 * todo el equipo (preparadoras y docente); solo la docente elimina fichas.
 */

function company_view(array $c, bool $full = false): array
{
    $out = [
        'id'             => (int)$c['id'],
        'trade_name'     => $c['trade_name'],
        'legal_name'     => $c['legal_name'],
        'cif'            => $c['cif'],
        'address'        => $c['address'],
        'postal_code'    => $c['postal_code'],
        'phone'          => $c['phone'],
        'email'          => $c['email'],
        'web'            => $c['web'],
        'sector'         => $c['sector'],
        'entity_type'    => $c['entity_type'],
        'employees'      => $c['employees'] !== null ? (int)$c['employees'] : null,
        'manager'        => $c['manager'],
        'status'         => $c['status'],
        'status_note'    => $c['status_note'],
        'prospector_id'  => $c['prospector_id'] !== null ? (int)$c['prospector_id'] : null,
        'prospector_name'=> $c['prospector_name'] ?? null,
        'updated_at'     => $c['updated_at'] ?: $c['created_at'],
    ];
    if ($full) {
        $out['job'] = (object)json_list_assoc($c['job_json']);
        $out['tasks'] = (object)json_list_assoc($c['tasks_json']);
        $out['env'] = (object)json_list_assoc($c['env_json']);
    }
    return $out;
}

function json_list_assoc(?string $json): array
{
    $v = json_decode((string)$json, true);
    return is_array($v) ? $v : [];
}

function company_contacts(int $companyId): array
{
    return array_map(function ($r) {
        $r['id'] = (int)$r['id'];
        $r['author_id'] = $r['author_id'] !== null ? (int)$r['author_id'] : null;
        return $r;
    }, rows(
        'SELECT c.id, c.contact_date, c.kind, c.summary, c.agreements, c.follow_up_date, c.author_id, c.created_at, u.name AS author_name
         FROM company_contacts c LEFT JOIN users u ON u.id = c.author_id
         WHERE c.company_id = ? ORDER BY c.contact_date DESC, c.id DESC',
        [$companyId]
    ));
}

function company_or_404(int $id): array
{
    $c = row('SELECT c.*, u.name AS prospector_name FROM companies c LEFT JOIN users u ON u.id = c.prospector_id WHERE c.id = ?', [$id]);
    if (!$c) {
        throw new ApiError('Empresa no encontrada.', 404);
    }
    return $c;
}

function route_companies_list(): array
{
    staff();
    $last = [];
    foreach (rows('SELECT company_id, MAX(contact_date) AS last_contact, COUNT(*) AS n FROM company_contacts GROUP BY company_id') as $r) {
        $last[(int)$r['company_id']] = $r;
    }
    // Seguimiento pendiente: la fecha de seguimiento del contacto más reciente.
    $follow = [];
    foreach (rows(
        'SELECT cc.company_id, cc.follow_up_date FROM company_contacts cc
         JOIN (SELECT company_id, MAX(id) AS id FROM company_contacts GROUP BY company_id) m ON m.id = cc.id'
    ) as $r) {
        $follow[(int)$r['company_id']] = $r['follow_up_date'];
    }
    $out = [];
    foreach (rows('SELECT c.*, u.name AS prospector_name FROM companies c LEFT JOIN users u ON u.id = c.prospector_id ORDER BY c.trade_name') as $c) {
        $v = company_view($c);
        $id = $v['id'];
        $v['contacts_count'] = (int)($last[$id]['n'] ?? 0);
        $v['last_contact'] = $last[$id]['last_contact'] ?? null;
        $v['follow_up_date'] = $follow[$id] ?? null;
        $out[] = $v;
    }
    return $out;
}

function route_companies_get(): array
{
    staff();
    return company_full((int)in_int('id', 0));
}

function route_companies_save(): array
{
    require_post();
    $u = staff();
    $id = in_int('id');
    $email = in_str('email', 160);
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new ApiError('El correo electrónico no es válido.');
    }
    $employees = in_int('employees');
    $status = in_enum('status', COMPANY_STATUS, 'en_espera', 'Selecciona el estado de la colaboración.');
    $statusNote = in_str('status_note', 255);
    if ($status === 'no_colabora' && $statusNote === '') {
        throw new ApiError('Indica la causa por la que la empresa no colabora.');
    }
    $prospector = in_int('prospector_id');
    if ($prospector && !val("SELECT id FROM users WHERE id = ? AND role IN ('worker', 'admin')", [$prospector])) {
        $prospector = null;
    }
    $data = [
        'trade_name'    => need(in_str('trade_name', 160), 'El nombre comercial es obligatorio.'),
        'legal_name'    => in_str('legal_name', 160),
        'cif'           => strtoupper(in_str('cif', 15)),
        'address'       => in_str('address', 200),
        'postal_code'   => in_str('postal_code', 10),
        'phone'         => in_str('phone', 40),
        'email'         => $email,
        'web'           => in_str('web', 200),
        'sector'        => in_str('sector', 120),
        'entity_type'   => in_enum('entity_type', ENTITY_TYPES, 'ordinaria', 'Selecciona el tipo de entidad.'),
        'employees'     => $employees !== null && $employees >= 0 ? $employees : null,
        'manager'       => in_str('manager', 120),
        'status'        => $status,
        'status_note'   => $statusNote,
        'job_json'      => json_encode(in_tree('job'), JSON_UNESCAPED_UNICODE),
        'tasks_json'    => json_encode(in_tree('tasks'), JSON_UNESCAPED_UNICODE),
        'env_json'      => json_encode(in_tree('env'), JSON_UNESCAPED_UNICODE),
        'prospector_id' => $prospector ?: null,
        'updated_at'    => now(),
    ];
    if ($id) {
        company_or_404($id);
        update('companies', $id, $data);
    } else {
        if (!$data['prospector_id']) {
            $data['prospector_id'] = $u['id'];
        }
        $data['created_by'] = $u['id'];
        $data['created_at'] = now();
        $id = insert('companies', $data);
    }
    return company_full($id);
}

function route_companies_delete(): array
{
    require_post();
    admin();
    $c = company_or_404((int)in_int('id', 0));
    q('DELETE FROM companies WHERE id = ?', [(int)$c['id']]);
    return ['id' => (int)$c['id']];
}

/** Bitácora: visitas, llamadas, correos y acuerdos con la empresa. */
function route_companies_contact(): array
{
    require_post();
    $u = staff();
    $c = company_or_404((int)in_int('company_id', 0));
    $date = in_date('contact_date', today());
    if ($date > today()) {
        throw new ApiError('La fecha del contacto no puede ser posterior a hoy.');
    }
    $follow = in_date('follow_up_date');
    if ($follow !== null && $follow < $date) {
        throw new ApiError('La fecha de seguimiento debe ser posterior al contacto.');
    }
    insert('company_contacts', [
        'company_id'     => (int)$c['id'],
        'contact_date'   => $date,
        'kind'           => in_enum('kind', CONTACT_KINDS, 'visita', 'Selecciona el tipo de contacto.'),
        'summary'        => need(in_str('summary', 4000), 'Resume el contacto.'),
        'agreements'     => in_str('agreements', 4000),
        'follow_up_date' => $follow,
        'author_id'      => $u['id'],
        'created_at'     => now(),
    ]);
    if ($c['status'] === 'en_espera') {
        q("UPDATE companies SET status = 'contactada', updated_at = ? WHERE id = ?", [now(), (int)$c['id']]);
    }
    return company_full((int)$c['id']);
}

function route_companies_contact_delete(): array
{
    require_post();
    $u = staff();
    $r = row('SELECT id, company_id, author_id FROM company_contacts WHERE id = ?', [(int)in_int('id', 0)]);
    if (!$r) {
        throw new ApiError('Contacto no encontrado.', 404);
    }
    if ($u['role'] !== 'admin' && (int)$r['author_id'] !== $u['id']) {
        throw new ApiError('Solo quien registró el contacto (o la docente) puede eliminarlo.', 403);
    }
    q('DELETE FROM company_contacts WHERE id = ?', [(int)$r['id']]);
    return company_full((int)$r['company_id']);
}

function company_full(int $id): array
{
    $c = company_view(company_or_404($id), true);
    $c['contacts'] = company_contacts($id);
    return $c;
}

<?php
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

function unread_announcements(int $uid): int
{
    return (int)val('SELECT COUNT(*) FROM announcements a WHERE NOT EXISTS (SELECT 1 FROM announcement_reads r WHERE r.announcement_id = a.id AND r.user_id = ?)', [$uid]);
}

function route_announcements_list(): array
{
    $u = auth();
    $limit = min(100, max(1, (int)in_int('limit', 50)));
    $items = rows(
        "SELECT a.id, a.title, a.body, a.category, a.pinned, a.created_at, a.updated_at, au.name AS author_name,
                (SELECT r.read_at FROM announcement_reads r WHERE r.announcement_id = a.id AND r.user_id = ?) AS read_at
         FROM announcements a LEFT JOIN users au ON au.id = a.author_id
         ORDER BY a.pinned DESC, a.created_at DESC LIMIT $limit",
        [$u['id']]
    );
    $result = ['items' => $items, 'unread' => unread_announcements($u['id'])];

    if ($u['role'] === 'admin') {
        $counts = [];
        foreach (rows("SELECT r.announcement_id, COUNT(*) AS n FROM announcement_reads r JOIN users u ON u.id = r.user_id AND u.role = 'worker' AND u.active = 1 GROUP BY r.announcement_id") as $r) {
            $counts[(int)$r['announcement_id']] = (int)$r['n'];
        }
        foreach ($result['items'] as &$it) {
            $it['read_count'] = $counts[(int)$it['id']] ?? 0;
        }
        unset($it);
        $result['workers_total'] = (int)val("SELECT COUNT(*) FROM users WHERE role = 'worker' AND active = 1");
    }
    return $result;
}

function route_announcements_save(): array
{
    require_post();
    $u = admin();
    $id = in_int('id');
    $data = [
        'title'    => need(in_str('title', 160), 'El comunicado necesita un título.'),
        'body'     => need(in_str('body', 8000), 'Escribe el contenido del comunicado.'),
        'category' => in_enum('category', ANNOUNCEMENT_CATEGORIES, 'noticia'),
        'pinned'   => in_bool('pinned') ? 1 : 0,
    ];
    if ($id) {
        if (!val('SELECT id FROM announcements WHERE id = ?', [$id])) {
            throw new ApiError('Comunicado no encontrado.', 404);
        }
        $data['updated_at'] = now();
        update('announcements', $id, $data);
        if (in_bool('reset_reads')) {
            q('DELETE FROM announcement_reads WHERE announcement_id = ?', [$id]);
        }
    } else {
        $data['author_id'] = $u['id'];
        $data['created_at'] = now();
        $id = insert('announcements', $data);
        // Quien publica lo da por leído.
        q('INSERT IGNORE INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)', [$id, $u['id'], now()]);
    }
    return ['id' => $id];
}

function route_announcements_delete(): array
{
    require_post();
    admin();
    $id = (int)in_int('id', 0);
    q('DELETE FROM announcements WHERE id = ?', [$id]);
    return ['id' => $id];
}

function route_announcements_read(): array
{
    require_post();
    $u = auth();
    $id = (int)in_int('id', 0);
    if (!val('SELECT id FROM announcements WHERE id = ?', [$id])) {
        throw new ApiError('Comunicado no encontrado.', 404);
    }
    q('INSERT IGNORE INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)', [$id, $u['id'], now()]);
    return ['id' => $id, 'unread' => unread_announcements($u['id'])];
}

function route_announcements_readers(): array
{
    admin();
    $id = (int)in_int('id', 0);
    return rows(
        "SELECT u.id, u.name, u.color, r.read_at
         FROM users u LEFT JOIN announcement_reads r ON r.user_id = u.id AND r.announcement_id = ?
         WHERE u.role = 'worker' AND u.active = 1
         ORDER BY r.read_at IS NULL DESC, u.name",
        [$id]
    );
}

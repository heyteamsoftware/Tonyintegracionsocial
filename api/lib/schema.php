<?php
// Esquema MySQL (InnoDB, utf8mb4). Todas las sentencias son idempotentes.
if (!defined('APP')) {
    http_response_code(403);
    exit;
}

$engine = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

return [
    'users' => "CREATE TABLE IF NOT EXISTS users (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        role VARCHAR(10) NOT NULL DEFAULT 'worker',
        name VARCHAR(120) NOT NULL,
        pin_hash VARCHAR(255) NOT NULL,
        position VARCHAR(120) NOT NULL DEFAULT '',
        employee_code VARCHAR(30) NOT NULL DEFAULT '',
        color VARCHAR(7) NOT NULL DEFAULT '#16A34A',
        active TINYINT(1) NOT NULL DEFAULT 1,
        must_change_pin TINYINT(1) NOT NULL DEFAULT 0,
        last_login_at DATETIME NULL,
        last_seen_at DATETIME NULL,
        created_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        KEY idx_users_role (role, active)
    ) $engine",

    'clients' => "CREATE TABLE IF NOT EXISTS clients (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        code VARCHAR(20) NOT NULL DEFAULT '',
        name VARCHAR(120) NOT NULL,
        birth_date DATE NULL,
        group_name VARCHAR(80) NOT NULL DEFAULT '',
        general_info TEXT NULL,
        communication TEXT NULL,
        interests TEXT NULL,
        support_needs TEXT NULL,
        allergies TEXT NULL,
        medication TEXT NULL,
        health_notes TEXT NULL,
        emergency_contact TEXT NULL,
        crisis_signs TEXT NULL,
        crisis_triggers TEXT NULL,
        crisis_protocol TEXT NULL,
        crisis_avoid TEXT NULL,
        active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NULL,
        PRIMARY KEY (id)
    ) $engine",

    'teams' => "CREATE TABLE IF NOT EXISTS teams (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        name VARCHAR(80) NOT NULL,
        client_id INT UNSIGNED NULL,
        color VARCHAR(7) NOT NULL DEFAULT '#1463B3',
        active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        KEY idx_teams_client (client_id),
        CONSTRAINT fk_teams_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE SET NULL
    ) $engine",

    'team_members' => "CREATE TABLE IF NOT EXISTS team_members (
        team_id INT UNSIGNED NOT NULL,
        user_id INT UNSIGNED NOT NULL,
        PRIMARY KEY (team_id, user_id),
        KEY idx_tm_user (user_id),
        CONSTRAINT fk_tm_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
        CONSTRAINT fk_tm_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) $engine",

    'objectives' => "CREATE TABLE IF NOT EXISTS objectives (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        team_id INT UNSIGNED NOT NULL,
        area VARCHAR(20) NOT NULL DEFAULT 'autonomia',
        title VARCHAR(200) NOT NULL,
        description TEXT NULL,
        week_start DATE NOT NULL,
        progress TINYINT UNSIGNED NOT NULL DEFAULT 0,
        status VARCHAR(15) NOT NULL DEFAULT 'pendiente',
        created_by INT UNSIGNED NULL,
        updated_by INT UNSIGNED NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NULL,
        PRIMARY KEY (id),
        KEY idx_obj_team_week (team_id, week_start),
        KEY idx_obj_week (week_start),
        CONSTRAINT fk_obj_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
    ) $engine",

    'objective_logs' => "CREATE TABLE IF NOT EXISTS objective_logs (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        objective_id INT UNSIGNED NOT NULL,
        user_id INT UNSIGNED NULL,
        progress TINYINT UNSIGNED NOT NULL DEFAULT 0,
        status VARCHAR(15) NOT NULL,
        note TEXT NULL,
        created_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        KEY idx_ol_objective (objective_id),
        CONSTRAINT fk_ol_objective FOREIGN KEY (objective_id) REFERENCES objectives (id) ON DELETE CASCADE
    ) $engine",

    'shifts' => "CREATE TABLE IF NOT EXISTS shifts (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id INT UNSIGNED NOT NULL,
        work_date DATE NOT NULL,
        clock_in DATETIME NOT NULL,
        clock_out DATETIME NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'working',
        pause_started_at DATETIME NULL,
        paused_seconds INT UNSIGNED NOT NULL DEFAULT 0,
        pauses_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        worked_seconds INT UNSIGNED NULL,
        note VARCHAR(255) NOT NULL DEFAULT '',
        closed_by INT UNSIGNED NULL,
        PRIMARY KEY (id),
        KEY idx_shifts_user_status (user_id, status),
        KEY idx_shifts_date (work_date),
        CONSTRAINT fk_shifts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) $engine",

    'shift_events' => "CREATE TABLE IF NOT EXISTS shift_events (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        shift_id INT UNSIGNED NOT NULL,
        user_id INT UNSIGNED NOT NULL,
        type VARCHAR(10) NOT NULL,
        created_at DATETIME NOT NULL,
        ip VARCHAR(45) NOT NULL DEFAULT '',
        note VARCHAR(255) NOT NULL DEFAULT '',
        PRIMARY KEY (id),
        KEY idx_se_shift (shift_id),
        CONSTRAINT fk_se_shift FOREIGN KEY (shift_id) REFERENCES shifts (id) ON DELETE CASCADE
    ) $engine",

    'announcements' => "CREATE TABLE IF NOT EXISTS announcements (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        title VARCHAR(160) NOT NULL,
        body TEXT NOT NULL,
        category VARCHAR(15) NOT NULL DEFAULT 'noticia',
        pinned TINYINT(1) NOT NULL DEFAULT 0,
        author_id INT UNSIGNED NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NULL,
        PRIMARY KEY (id),
        KEY idx_ann_created (created_at)
    ) $engine",

    'announcement_reads' => "CREATE TABLE IF NOT EXISTS announcement_reads (
        announcement_id INT UNSIGNED NOT NULL,
        user_id INT UNSIGNED NOT NULL,
        read_at DATETIME NOT NULL,
        PRIMARY KEY (announcement_id, user_id),
        KEY idx_ar_user (user_id),
        CONSTRAINT fk_ar_ann FOREIGN KEY (announcement_id) REFERENCES announcements (id) ON DELETE CASCADE,
        CONSTRAINT fk_ar_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) $engine",

    'interventions' => "CREATE TABLE IF NOT EXISTS interventions (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id INT UNSIGNED NOT NULL,
        team_id INT UNSIGNED NULL,
        client_id INT UNSIGNED NOT NULL,
        objective_id INT UNSIGNED NULL,
        intervention_date DATE NOT NULL,
        type VARCHAR(15) NOT NULL,
        duration_min SMALLINT UNSIGNED NULL,
        description TEXT NOT NULL,
        achievement TINYINT UNSIGNED NOT NULL,
        highlighted TINYINT(1) NOT NULL DEFAULT 0,
        image_path VARCHAR(255) NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NULL,
        PRIMARY KEY (id),
        KEY idx_int_user_date (user_id, intervention_date),
        KEY idx_int_client (client_id),
        KEY idx_int_created (created_at),
        KEY idx_int_highlighted (highlighted, intervention_date)
    ) $engine",

    'evaluations' => "CREATE TABLE IF NOT EXISTS evaluations (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        intervention_id INT UNSIGNED NOT NULL,
        evaluator_id INT UNSIGNED NULL,
        c_objectivity TINYINT UNSIGNED NOT NULL,
        c_relevance TINYINT UNSIGNED NOT NULL,
        c_language TINYINT UNSIGNED NOT NULL,
        c_completeness TINYINT UNSIGNED NOT NULL,
        score DECIMAL(4,2) NOT NULL,
        feedback TEXT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uq_eval_intervention (intervention_id),
        CONSTRAINT fk_eval_int FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE CASCADE
    ) $engine",

    'incidents' => "CREATE TABLE IF NOT EXISTS incidents (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id INT UNSIGNED NOT NULL,
        client_id INT UNSIGNED NULL,
        severity VARCHAR(10) NOT NULL DEFAULT 'media',
        category VARCHAR(15) NOT NULL DEFAULT 'otra',
        title VARCHAR(160) NOT NULL,
        description TEXT NOT NULL,
        actions_taken TEXT NULL,
        occurred_at DATETIME NOT NULL,
        status VARCHAR(12) NOT NULL DEFAULT 'abierta',
        resolution TEXT NULL,
        resolved_by INT UNSIGNED NULL,
        resolved_at DATETIME NULL,
        created_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        KEY idx_inc_status (status),
        KEY idx_inc_user (user_id)
    ) $engine",

    'login_attempts' => "CREATE TABLE IF NOT EXISTS login_attempts (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id INT UNSIGNED NOT NULL,
        ip VARCHAR(45) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        KEY idx_la_user (user_id, created_at),
        KEY idx_la_ip (ip, created_at)
    ) $engine",
];

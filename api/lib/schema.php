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
        position VARCHAR(120) NOT NULL DEFAULT '',
        employee_code VARCHAR(30) NOT NULL DEFAULT '',
        color VARCHAR(7) NOT NULL DEFAULT '#16A34A',
        academic_year VARCHAR(9) NOT NULL DEFAULT '',
        client_id INT UNSIGNED NULL,
        workshop VARCHAR(20) NOT NULL DEFAULT '',
        pin_hash VARCHAR(255) NULL,
        pin_failed TINYINT UNSIGNED NOT NULL DEFAULT 0,
        pin_locked_until DATETIME NULL,
        auth_version INT UNSIGNED NOT NULL DEFAULT 0,
        active TINYINT(1) NOT NULL DEFAULT 1,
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
        program VARCHAR(10) NOT NULL DEFAULT 'IFC+21',
        workshop VARCHAR(20) NOT NULL DEFAULT '',
        profile_enc MEDIUMTEXT NULL,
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
        workshop VARCHAR(20) NOT NULL DEFAULT '',
        indicators VARCHAR(255) NOT NULL DEFAULT '',
        autonomy TINYINT UNSIGNED NULL,
        supports VARCHAR(255) NOT NULL DEFAULT '',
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

    'interviews' => "CREATE TABLE IF NOT EXISTS interviews (
        client_id INT UNSIGNED NOT NULL,
        data_enc MEDIUMTEXT NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'borrador',
        updated_by INT UNSIGNED NULL,
        updated_at DATETIME NOT NULL,
        PRIMARY KEY (client_id),
        CONSTRAINT fk_iv_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
    ) $engine",

    'ipis' => "CREATE TABLE IF NOT EXISTS ipis (
        client_id INT UNSIGNED NOT NULL,
        data_enc MEDIUMTEXT NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'borrador',
        phases_done TINYINT UNSIGNED NOT NULL DEFAULT 0,
        next_appointment DATE NULL,
        review_note TEXT NULL,
        submitted_at DATETIME NULL,
        validated_by INT UNSIGNED NULL,
        validated_at DATETIME NULL,
        updated_by INT UNSIGNED NULL,
        updated_at DATETIME NOT NULL,
        PRIMARY KEY (client_id),
        KEY idx_ipi_status (status),
        CONSTRAINT fk_ipi_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
    ) $engine",

    'action_plans' => "CREATE TABLE IF NOT EXISTS action_plans (
        client_id INT UNSIGNED NOT NULL,
        data_enc MEDIUMTEXT NULL,
        updated_by INT UNSIGNED NULL,
        updated_at DATETIME NOT NULL,
        PRIMARY KEY (client_id),
        CONSTRAINT fk_ap_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
    ) $engine",

    'referrals' => "CREATE TABLE IF NOT EXISTS referrals (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        client_id INT UNSIGNED NOT NULL,
        origin_center VARCHAR(160) NOT NULL DEFAULT '',
        technician VARCHAR(120) NOT NULL DEFAULT '',
        target_center VARCHAR(160) NOT NULL,
        contact VARCHAR(200) NOT NULL DEFAULT '',
        reason_enc TEXT NULL,
        review_date DATE NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'abierta',
        created_by INT UNSIGNED NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NULL,
        PRIMARY KEY (id),
        KEY idx_ref_client (client_id),
        CONSTRAINT fk_ref_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
    ) $engine",

    'companies' => "CREATE TABLE IF NOT EXISTS companies (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        trade_name VARCHAR(160) NOT NULL,
        legal_name VARCHAR(160) NOT NULL DEFAULT '',
        cif VARCHAR(15) NOT NULL DEFAULT '',
        address VARCHAR(200) NOT NULL DEFAULT '',
        postal_code VARCHAR(10) NOT NULL DEFAULT '',
        phone VARCHAR(40) NOT NULL DEFAULT '',
        email VARCHAR(160) NOT NULL DEFAULT '',
        web VARCHAR(200) NOT NULL DEFAULT '',
        sector VARCHAR(120) NOT NULL DEFAULT '',
        entity_type VARCHAR(12) NOT NULL DEFAULT 'ordinaria',
        employees INT UNSIGNED NULL,
        manager VARCHAR(120) NOT NULL DEFAULT '',
        status VARCHAR(12) NOT NULL DEFAULT 'en_espera',
        status_note VARCHAR(255) NOT NULL DEFAULT '',
        job_json TEXT NULL,
        tasks_json TEXT NULL,
        env_json TEXT NULL,
        prospector_id INT UNSIGNED NULL,
        created_by INT UNSIGNED NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NULL,
        PRIMARY KEY (id),
        KEY idx_company_status (status)
    ) $engine",

    'company_contacts' => "CREATE TABLE IF NOT EXISTS company_contacts (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        company_id INT UNSIGNED NOT NULL,
        contact_date DATE NOT NULL,
        kind VARCHAR(10) NOT NULL DEFAULT 'visita',
        summary TEXT NOT NULL,
        agreements TEXT NULL,
        follow_up_date DATE NULL,
        author_id INT UNSIGNED NULL,
        created_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        KEY idx_cc_company (company_id, contact_date),
        CONSTRAINT fk_cc_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    ) $engine",

    'feedback' => "CREATE TABLE IF NOT EXISTS feedback (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        client_id INT UNSIGNED NOT NULL,
        intervention_id INT UNSIGNED NULL,
        author_id INT UNSIGNED NULL,
        body TEXT NOT NULL,
        created_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        KEY idx_fb_client (client_id),
        KEY idx_fb_intervention (intervention_id),
        CONSTRAINT fk_fb_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
    ) $engine",

    'auth_log' => "CREATE TABLE IF NOT EXISTS auth_log (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id INT UNSIGNED NULL,
        ok TINYINT(1) NOT NULL,
        ip VARCHAR(45) NOT NULL DEFAULT '',
        note VARCHAR(120) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        KEY idx_al_user (user_id, created_at),
        KEY idx_al_created (created_at)
    ) $engine",

    'visitors' => "CREATE TABLE IF NOT EXISTS visitors (
        id VARCHAR(64) NOT NULL,
        first_seen DATETIME NOT NULL,
        last_seen DATETIME NOT NULL,
        PRIMARY KEY (id)
    ) $engine",

];

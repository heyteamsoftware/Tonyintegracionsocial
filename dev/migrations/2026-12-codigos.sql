-- Códigos de acceso de 4 cifras por cuenta, bloqueo por intentos y registro de accesos.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS pin_hash VARCHAR(255) NULL AFTER workshop,
  ADD COLUMN IF NOT EXISTS pin_failed TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER pin_hash,
  ADD COLUMN IF NOT EXISTS pin_locked_until DATETIME NULL AFTER pin_failed,
  ADD COLUMN IF NOT EXISTS auth_version INT UNSIGNED NOT NULL DEFAULT 0 AFTER pin_locked_until;

CREATE TABLE IF NOT EXISTS auth_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  ok TINYINT(1) NOT NULL,
  ip VARCHAR(45) NOT NULL DEFAULT '',
  note VARCHAR(120) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_al_user (user_id, created_at),
  KEY idx_al_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

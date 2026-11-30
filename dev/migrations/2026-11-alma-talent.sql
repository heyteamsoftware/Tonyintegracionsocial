-- Migración de una base ya instalada a la versión ALMA-Talent (MariaDB ≥ 10.3).
-- Las tablas nuevas las crea schema.php (CREATE TABLE IF NOT EXISTS); aquí solo
-- se añaden columnas a las tablas existentes. Es idempotente.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS client_id INT UNSIGNED NULL AFTER academic_year,
  ADD COLUMN IF NOT EXISTS workshop VARCHAR(20) NOT NULL DEFAULT '' AFTER client_id;

ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS program VARCHAR(10) NOT NULL DEFAULT 'IFC+21' AFTER group_name,
  ADD COLUMN IF NOT EXISTS workshop VARCHAR(20) NOT NULL DEFAULT '' AFTER program,
  ADD COLUMN IF NOT EXISTS profile_enc MEDIUMTEXT NULL AFTER workshop;

ALTER TABLE interventions
  ADD COLUMN IF NOT EXISTS workshop VARCHAR(20) NOT NULL DEFAULT '' AFTER achievement,
  ADD COLUMN IF NOT EXISTS indicators VARCHAR(255) NOT NULL DEFAULT '' AFTER workshop,
  ADD COLUMN IF NOT EXISTS autonomy TINYINT UNSIGNED NULL AFTER indicators,
  ADD COLUMN IF NOT EXISTS supports VARCHAR(255) NOT NULL DEFAULT '' AFTER autonomy;

UPDATE users SET position = 'Preparador/a laboral' WHERE role = 'worker' AND position IN ('', 'Técnica en Integración Social');

-- REQ-038 — Rückwärtsrichtung.
--
-- Datenverlust, benannt: Alle Ablage-Aktionen der Spalten und alle Prioritätsfarben gehen verloren.
-- Spalten und Prioritäten selbst bleiben unverändert. Der eigentliche Rückweg auf einem benutzten
-- Bestand ist die Sicherungskopie, die der Migrationsläufer vor jedem Lauf anlegt.
ALTER TABLE todo_priority DROP COLUMN color;
DROP INDEX ix_pool_drop_tag_tag;
DROP TABLE pool_drop_tag;
DROP INDEX ix_pool_drop_action_status;
DROP TABLE pool_drop_action;

-- Takt — Migration 0038 "kanban_column_width", Vorwärtsrichtung
-- Deckt: A-27.18 (REQ-069)
--
-- Eine Breite für alle Kanban-Spalten. 'normal' ist die Breite, die jeder Bestand bisher hatte.

ALTER TABLE app_setting ADD COLUMN kanban_column_width TEXT NOT NULL DEFAULT 'normal'
  CHECK (kanban_column_width IN ('narrow', 'normal', 'wide'));

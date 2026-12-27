-- Takt — Migration 0038 "kanban_column_width", Rückwärtsrichtung
--
-- Benannter Verlust: Die gewählte Spaltenbreite. Alle Kanban-Spalten stehen wieder in der normalen Breite da.

ALTER TABLE app_setting DROP COLUMN kanban_column_width;

-- Takt — Migration 0037 "collapsed_board_columns", Rückwärtsrichtung
--
-- Benannter Verlust: Alle Kanban-Spalten stehen wieder ausgeklappt da. Sonst geht nichts verloren.

ALTER TABLE app_setting DROP COLUMN collapsed_column_ids;

-- Takt — Migration 0037 "collapsed_board_columns", Vorwärtsrichtung
-- Deckt: A-27.16 (REQ-062, K2)
--
-- Die Kennungen der eingeklappten Kanban-Spalten als JSON-Feld. Eine Ansichtseinstellung wie Dichte und
-- Bewegung, deshalb in derselben Zeile (E-011): Sie übersteht Neustart und Datenarchiv. Eine Spalte, die
-- nicht genannt ist, steht ausgeklappt da; neue Spalten starten damit ausgeklappt. Eine Kennung, deren
-- Spalte es nicht mehr gibt, bleibt wirkungslos.

ALTER TABLE app_setting ADD COLUMN collapsed_column_ids TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(collapsed_column_ids) AND json_type(collapsed_column_ids) = 'array');

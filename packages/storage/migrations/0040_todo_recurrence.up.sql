-- Takt — Migration 0040 "todo_recurrence", Vorwärtsrichtung
-- Deckt: A-2.8 (REQ-074)
--
-- `todo_recurrence` hält die Regel, höchstens eine je Todo. Sie wandert beim Erledigen zum neuen Todo.
-- `todo_successor` merkt sich, welches Todo dabei entstanden ist. `created_state` ist eine Prüfsumme über dessen
-- Inhalt beim Entstehen; daran ist beim Zurücknehmen zu erkennen, ob es noch unverändert ist.
-- Bestehende Todos haben in beiden Tabellen keine Zeile und damit keine Wiederholung.

CREATE TABLE todo_recurrence (
  todo_id          TEXT    NOT NULL PRIMARY KEY REFERENCES todo (id) ON DELETE CASCADE,
  repeat_interval  INTEGER NOT NULL CHECK (typeof(repeat_interval) = 'integer' AND repeat_interval BETWEEN 1 AND 99),
  unit             TEXT    NOT NULL CHECK (unit IN ('day', 'week', 'month', 'year')),
  weekdays         TEXT    NOT NULL CHECK (json_valid(weekdays) AND json_type(weekdays) = 'array'),
  anchor_day       INTEGER NOT NULL CHECK (typeof(anchor_day) = 'integer' AND anchor_day BETWEEN 1 AND 31),
  CHECK ((unit = 'week') = (json_array_length(weekdays) > 0))
);

CREATE TABLE todo_successor (
  todo_id        TEXT NOT NULL PRIMARY KEY REFERENCES todo (id) ON DELETE CASCADE,
  successor_id   TEXT NOT NULL UNIQUE REFERENCES todo (id) ON DELETE CASCADE,
  created_state  TEXT NOT NULL CHECK (length(created_state) = 64),
  CHECK (todo_id <> successor_id)
);

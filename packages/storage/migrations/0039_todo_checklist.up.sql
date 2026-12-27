-- Takt — Migration 0039 "todo_checklist", Vorwärtsrichtung
-- Deckt: A-2.7 (REQ-071)
--
-- Punkte gehen mit ihrem Todo. Bestehende Todos haben keine Zeile und damit keine Checkliste.

CREATE TABLE todo_checklist_item (
  id       TEXT    NOT NULL PRIMARY KEY,
  todo_id  TEXT    NOT NULL REFERENCES todo (id) ON DELETE CASCADE,
  text     TEXT    NOT NULL CHECK (typeof(text) = 'text' AND length(trim(text)) > 0 AND length(text) <= 500),
  done     INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  position INTEGER NOT NULL CHECK (typeof(position) = 'integer' AND position >= 0)
);

CREATE INDEX ix_todo_checklist_item_todo ON todo_checklist_item (todo_id, position, id);

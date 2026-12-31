-- Takt — Migration 0040 "todo_recurrence", Vorwärtsrichtung
-- Deckt: A-2.8 (REQ-074)
--
-- `todo_recurrence` hält die Regel, höchstens eine je Todo. Sie wandert beim Erledigen zum neuen Todo.
-- `todo_successor` merkt sich, welches Todo dabei entstanden ist. Die fortlaufende Revision des
-- Nachfolgers wird durch Trigger bei jeder fachlich relevanten Änderung erhöht; sie erkennt auch
-- Änderungen, die später wieder zurückgesetzt wurden.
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
  todo_id           TEXT    NOT NULL PRIMARY KEY REFERENCES todo (id) ON DELETE CASCADE,
  successor_id      TEXT    NOT NULL UNIQUE REFERENCES todo (id) ON DELETE CASCADE,
  created_revision  INTEGER NOT NULL CHECK (typeof(created_revision) = 'integer' AND created_revision >= 0),
  current_revision  INTEGER NOT NULL CHECK (typeof(current_revision) = 'integer' AND current_revision >= created_revision),
  CHECK (todo_id <> successor_id)
);

-- Every trigger updates the row that points at the changed todo. The counter is deliberately
-- monotone: deleting or restoring related data does not make an already-used successor removable.
CREATE TRIGGER trg_todo_successor_todo_revision
AFTER UPDATE OF title, call_number, status_id, completed_at, due_date, due_time, estimate_minutes, no_export, no_evidence, priority_id ON todo
WHEN OLD.title IS NOT NEW.title OR OLD.call_number IS NOT NEW.call_number OR OLD.status_id IS NOT NEW.status_id
  OR OLD.completed_at IS NOT NEW.completed_at OR OLD.due_date IS NOT NEW.due_date OR OLD.due_time IS NOT NEW.due_time
  OR OLD.estimate_minutes IS NOT NEW.estimate_minutes OR OLD.no_export IS NOT NEW.no_export
  OR OLD.no_evidence IS NOT NEW.no_evidence OR OLD.priority_id IS NOT NEW.priority_id
BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.id;
END;

CREATE TRIGGER trg_todo_successor_tag_insert_revision AFTER INSERT ON todo_tag BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_tag_delete_revision AFTER DELETE ON todo_tag BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id;
END;
CREATE TRIGGER trg_todo_successor_note_insert_revision AFTER INSERT ON todo_note BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_note_update_revision AFTER UPDATE ON todo_note BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_note_delete_revision AFTER DELETE ON todo_note BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id;
END;
CREATE TRIGGER trg_todo_successor_checklist_insert_revision AFTER INSERT ON todo_checklist_item BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_checklist_update_revision AFTER UPDATE ON todo_checklist_item BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_checklist_delete_revision AFTER DELETE ON todo_checklist_item BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id;
END;
CREATE TRIGGER trg_todo_successor_time_insert_revision AFTER INSERT ON time_entry WHEN NEW.todo_id IS NOT NULL BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_time_update_revision AFTER UPDATE ON time_entry BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id OR successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_time_delete_revision AFTER DELETE ON time_entry WHEN OLD.todo_id IS NOT NULL BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id;
END;
CREATE TRIGGER trg_todo_successor_attachment_insert_revision AFTER INSERT ON todo_attachment BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_attachment_update_revision AFTER UPDATE ON todo_attachment BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id OR successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_attachment_delete_revision AFTER DELETE ON todo_attachment BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id;
END;
CREATE TRIGGER trg_todo_successor_mail_insert_revision AFTER INSERT ON todo_mail BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_mail_update_revision AFTER UPDATE ON todo_mail BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id OR successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_mail_delete_revision AFTER DELETE ON todo_mail BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id;
END;
CREATE TRIGGER trg_todo_successor_recurrence_insert_revision AFTER INSERT ON todo_recurrence BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_recurrence_update_revision AFTER UPDATE ON todo_recurrence BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;
CREATE TRIGGER trg_todo_successor_recurrence_delete_revision AFTER DELETE ON todo_recurrence BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = OLD.todo_id;
END;
-- Becoming a parent is itself a permanent activity of a successor.
CREATE TRIGGER trg_todo_successor_child_revision AFTER INSERT ON todo_successor BEGIN
  UPDATE todo_successor SET current_revision = current_revision + 1 WHERE successor_id = NEW.todo_id;
END;

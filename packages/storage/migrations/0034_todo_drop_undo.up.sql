-- REQ-040 — serverautoritativer Snapshot für das Rückgängig einer Kanban-Ablage.
--
-- Der Snapshot gehört zum konkreten Drop: das opaque Token bindet ein Todo, den
-- vollständigen Vorzustand der vom Drop berührten Felder und den nach dem Drop
-- gelesenen Vergleichsstand. Der Client kann daher keinen wiederherzustellenden
-- Wert vorgeben. Tags stehen als JSON, weil die Liste als Ganzes ein Snapshot
-- ist; die Todo- und Statusverweise bleiben mit RESTRICT erhalten, solange ein
-- noch verwendbares Undo sie braucht.
CREATE TABLE todo_drop_undo (
  token                TEXT NOT NULL PRIMARY KEY,
  todo_id              TEXT NOT NULL REFERENCES todo (id) ON DELETE CASCADE,
  before_status_id     TEXT NOT NULL REFERENCES todo_status (id) ON DELETE RESTRICT,
  before_tag_ids       TEXT NOT NULL CHECK (json_valid(before_tag_ids) AND json_type(before_tag_ids) = 'array'),
  before_completed_at  TEXT,
  after_status_id      TEXT NOT NULL REFERENCES todo_status (id) ON DELETE RESTRICT,
  after_tag_ids        TEXT NOT NULL CHECK (json_valid(after_tag_ids) AND json_type(after_tag_ids) = 'array'),
  after_completed_at   TEXT,
  after_updated_at     TEXT NOT NULL,
  after_fingerprint    TEXT NOT NULL
);
CREATE INDEX ix_todo_drop_undo_todo ON todo_drop_undo (todo_id);

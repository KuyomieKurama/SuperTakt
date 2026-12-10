-- Takt — Migration 0036 "time_entry_unassigned", Rückwärtsrichtung
-- takt: foreign_keys=off
-- Der Migrationsläufer setzt PRAGMA foreign_keys vor BEGIN und öffnet die Transaktion selbst.
-- Zum Verfahren des Tabellenumbaus und zur Marke in Zeile 2 siehe den Kopf von 0006.
--
-- Stellt `todo_id NOT NULL` an `time_entry` und `timer_idle` wieder her.
--
-- **Nur verlustfrei, solange keine Zeit ohne Todo existiert.** Eine Zeile ohne Todo hat unter dem alten
-- Schema keinen Platz. Sie zu löschen verlöre erfasste Arbeitszeit still (A-6.10 verbietet das), sie einem
-- erfundenen Todo zuzuschlagen verfälschte die Abrechnung. Die Rücknahme bricht deshalb ausdrücklich ab,
-- solange eine nicht zugeordnete oder laufende Zeit ohne Todo oder eine Inaktivitätsphase ohne Todo besteht.
-- Der Weg zurück: die Zeit zuweisen, oder die Sicherungskopie einspielen, die der Läufer vor jedem
-- Vorwärtslauf anlegt (datenmodell.md 8.3).

CREATE TEMP TABLE _rollback_0036_guard (
  ok INTEGER NOT NULL
    CONSTRAINT rollback_0036_only_without_unassigned_time CHECK (ok = 1)
);

INSERT INTO _rollback_0036_guard (ok)
SELECT CASE WHEN (SELECT count(*) FROM time_entry WHERE todo_id IS NULL) = 0
             AND (SELECT count(*) FROM timer_idle WHERE todo_id IS NULL) = 0
            THEN 1 ELSE 0 END;

DROP TABLE _rollback_0036_guard;

PRAGMA foreign_keys = OFF;

PRAGMA legacy_alter_table = ON;

ALTER TABLE time_entry RENAME TO time_entry_neu;

CREATE TABLE time_entry (
  id               TEXT    NOT NULL PRIMARY KEY,
  todo_id          TEXT    NOT NULL REFERENCES todo (id) ON DELETE RESTRICT,
  started_at       TEXT    NOT NULL,
  ended_at         TEXT,
  duration_seconds INTEGER GENERATED ALWAYS AS (
                     CASE WHEN ended_at IS NULL THEN NULL
                          ELSE unixepoch(ended_at) - unixepoch(started_at) END
                   ) STORED,
  note             TEXT    NOT NULL DEFAULT '',
  export_status    TEXT    NOT NULL DEFAULT 'open'  CHECK (export_status IN ('open', 'exported')),
  export_count     INTEGER NOT NULL DEFAULT 0       CHECK (export_count >= 0),
  source           TEXT    NOT NULL DEFAULT 'timer' CHECK (source IN ('timer', 'manual')),
  created_at       TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL,
  CHECK (started_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z'),
  CHECK (ended_at IS NULL OR ended_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z'),
  CHECK (ended_at IS NULL OR ended_at > started_at),
  CHECK (duration_seconds IS NULL OR duration_seconds >= 1),   -- E-008: Dauer 0 gibt es nicht
  CHECK (export_status = 'open' OR ended_at IS NOT NULL)       -- laufend ist nie exportiert
);

INSERT INTO time_entry
  (id, todo_id, started_at, ended_at, note, export_status, export_count, source, created_at, updated_at)
SELECT
   id, todo_id, started_at, ended_at, note, export_status, export_count, source, created_at, updated_at
  FROM time_entry_neu;

DROP TABLE time_entry_neu;

CREATE UNIQUE INDEX ux_time_entry_running ON time_entry ((1)) WHERE ended_at IS NULL;
CREATE INDEX ix_time_entry_todo   ON time_entry (todo_id, started_at DESC);
CREATE INDEX ix_time_entry_queue  ON time_entry (todo_id, started_at) WHERE export_status = 'open';
CREATE INDEX ix_time_entry_day    ON time_entry (started_at DESC);
CREATE INDEX ix_time_entry_reset  ON time_entry (todo_id) WHERE export_status = 'open' AND export_count > 0;

CREATE TRIGGER trg_time_entry_locked
BEFORE UPDATE ON time_entry
WHEN OLD.export_status = 'exported' AND NEW.export_status = 'exported'
 AND (NEW.todo_id    <> OLD.todo_id
   OR NEW.started_at <> OLD.started_at
   OR NEW.ended_at   IS NOT OLD.ended_at
   OR NEW.note       <> OLD.note
   OR NEW.source     <> OLD.source)
BEGIN
  SELECT RAISE(ABORT, 'time_entry_locked');
END;

CREATE TRIGGER trg_time_entry_no_delete_exported
BEFORE DELETE ON time_entry
WHEN OLD.export_status = 'exported'
BEGIN
  SELECT RAISE(ABORT, 'time_entry_locked');
END;

CREATE TRIGGER trg_time_entry_exported_needs_provenance
BEFORE UPDATE ON time_entry
WHEN OLD.export_status = 'open' AND NEW.export_status = 'exported'
 AND NEW.export_count = OLD.export_count
 AND (SELECT event FROM export_audit
       WHERE time_entry_id = NEW.id
       ORDER BY occurred_at DESC, rowid DESC
       LIMIT 1) IS NOT 'not_billed'
BEGIN
  SELECT RAISE(ABORT, 'export_status_not_settable');
END;

ALTER TABLE timer_idle RENAME TO timer_idle_neu;

CREATE TABLE timer_idle (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  session_id TEXT NOT NULL UNIQUE,
  todo_id TEXT NOT NULL REFERENCES todo(id) ON DELETE RESTRICT,
  started_at TEXT NOT NULL,
  returned_at TEXT CHECK (returned_at IS NULL OR returned_at > started_at),
  note TEXT NOT NULL DEFAULT '', previous_periods TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(previous_periods) AND json_type(previous_periods) = 'array'),
  CHECK (started_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z'),
  CHECK (returned_at IS NULL OR returned_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z')
) STRICT;

INSERT INTO timer_idle (id, session_id, todo_id, started_at, returned_at, note, previous_periods)
SELECT id, session_id, todo_id, started_at, returned_at, note, previous_periods FROM timer_idle_neu;

DROP TABLE timer_idle_neu;

PRAGMA legacy_alter_table = OFF;

PRAGMA foreign_keys = ON;

-- REQ-038 — Ablage-Aktion je Kanban-Spalte (A-5.2) und Farbe je Priorität (A-27.13). Vorwärtsrichtung.
--
-- 1. Ablage-Aktion. Eine Spalte bleibt eine Regel; die Aktion legt fest, was geschieht, wenn der
--    Benutzer eine Karte auf sie zieht. Bestehende Spalten bekommen KEINE Zeile und sind damit kein
--    Ablageziel (heutiges Verhalten). Eine Zeile in `pool_drop_action` bedeutet: Die Aktion ist
--    eingestellt (Status und/oder Erledigt-Wirkung); `pool_drop_tag` trägt die Tags.
--    Status und Tags stehen auf RESTRICT: Ein gelöschter Status oder ein gelöschtes Tag würde die
--    Aktion sonst still verändern (dieselbe Begründung wie bei `pool_rule`, Migration 0012). Die
--    Anwendung antwortet vorher fachlich (`tag_in_use`), die Datenbank ist die zweite Wache.
CREATE TABLE pool_drop_action (
  pool_id    TEXT NOT NULL PRIMARY KEY REFERENCES pool (id) ON DELETE CASCADE,
  status_id  TEXT          REFERENCES todo_status (id) ON DELETE RESTRICT,
  completion TEXT NOT NULL DEFAULT 'keep' CHECK (completion IN ('keep', 'set', 'clear'))
);
CREATE INDEX ix_pool_drop_action_status ON pool_drop_action (status_id) WHERE status_id IS NOT NULL;

CREATE TABLE pool_drop_tag (
  pool_id TEXT NOT NULL REFERENCES pool (id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('add', 'remove')),
  tag_id  TEXT NOT NULL REFERENCES tag (id) ON DELETE RESTRICT,
  PRIMARY KEY (pool_id, role, tag_id)
);
CREATE INDEX ix_pool_drop_tag_tag ON pool_drop_tag (tag_id);

-- 2. Prioritätsfarbe: Schlüssel der festen Palette (packages/domain/src/priority-color.ts), nie ein Hex-Wert.
--    Bestand bekommt der Reihe nach eine Farbe: Gewichtung absteigend, dann Name (ohne Groß-/Kleinschreibung),
--    dann Kennung — dieselbe Ordnung wie `todo_priority`-Liste und `colorForExistingPriority`.
ALTER TABLE todo_priority ADD COLUMN color TEXT NOT NULL DEFAULT 'blue'
  CHECK (color IN ('blue', 'teal', 'green', 'ochre', 'orange', 'red', 'magenta', 'purple'));

UPDATE todo_priority SET color = CASE (
  SELECT COUNT(*) FROM todo_priority o
   WHERE o.weight > todo_priority.weight
      OR (o.weight = todo_priority.weight AND o.name COLLATE NOCASE < todo_priority.name COLLATE NOCASE)
      OR (o.weight = todo_priority.weight AND o.name COLLATE NOCASE = todo_priority.name COLLATE NOCASE
          AND o.id < todo_priority.id)
) % 8
  WHEN 0 THEN 'blue' WHEN 1 THEN 'teal' WHEN 2 THEN 'green' WHEN 3 THEN 'ochre'
  WHEN 4 THEN 'orange' WHEN 5 THEN 'red' WHEN 6 THEN 'magenta' ELSE 'purple' END;

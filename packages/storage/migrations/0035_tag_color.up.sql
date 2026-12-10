-- REQ-039 — Tag-Farbe (A-27.14). Vorwärtsrichtung.
--
-- Jedes Tag bekommt einen Schlüssel der festen Palette (packages/domain/src/priority-color.ts, wie
-- die Priorität); gespeichert wird der Schlüssel, nie ein Hex-Wert. Die Abbildung alter Werte
-- (Farbton → Palettenfarbe, farblose und unlesbare Werte werden reihum verteilt) ist **eine**
-- Regel in TypeScript (packages/domain/src/tag-color.ts, `assignTagColors`) — sie steht nicht
-- zweimal da. Deshalb zerfällt die Migration in zwei Schritte **innerhalb derselben Transaktion**:
--
--   1. Dieses SQL hält zu jedem Tag, dessen Wert kein Schlüssel ist, den **alten Wert** fest
--      (Zeile mit `reason = NULL` = „noch nicht abgebildet“). Es ändert `tag.color` NICHT.
--   2. Der Anwendungsschritt `completeTagColorMigration` (packages/storage/src/sqlite/tag-color-migration.ts)
--      hängt der Migrationsläufer (`dataSteps`, Version 35) unmittelbar an dieses SQL: Er trägt Grund und
--      neuen Schlüssel ein und schreibt `tag.color`. Scheitert er, wird die ganze Migration zurückgenommen.
--
-- Das Protokoll bleibt nach dem Update bestehen und wird von späteren Farbänderungen nicht berührt:
-- es beschreibt die Migration, nicht den Stand. `legacy_color` in der Oberfläche liest es nur,
-- solange `tag.color` noch dem Ergebnis der Abbildung entspricht.
--
--   reason       kept | hue | none | achromatic | unreadable
--   distributed  1: der Schlüssel stammt aus der Verteilung (Schritt 6), nicht aus dem Wert selbst
CREATE TABLE tag_color_migration (
  tag_id      TEXT    NOT NULL PRIMARY KEY REFERENCES tag (id) ON DELETE CASCADE,
  old_value   TEXT,
  reason      TEXT    CHECK (reason IN ('kept', 'hue', 'none', 'achromatic', 'unreadable')),
  new_color   TEXT    CHECK (new_color IN ('blue', 'teal', 'green', 'ochre', 'orange', 'red', 'magenta', 'purple')),
  distributed INTEGER NOT NULL DEFAULT 0 CHECK (distributed IN (0, 1)),
  CHECK ((reason IS NULL) = (new_color IS NULL))
) WITHOUT ROWID;

INSERT INTO tag_color_migration (tag_id, old_value)
SELECT id, color FROM tag
 WHERE color IS NULL
    OR color NOT IN ('blue', 'teal', 'green', 'ochre', 'orange', 'red', 'magenta', 'purple');

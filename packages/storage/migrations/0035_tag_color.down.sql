-- REQ-039 — Rückwärtsrichtung.
--
-- Setzt `tag.color` aller Tags, die die Migration angefasst hat, auf den alten Wert zurück (`NULL`
-- bleibt `NULL`) — auch dann, wenn der Schritt nach dem SQL (`completeTagColorMigration`) noch nicht
-- gelaufen ist (dann steht der alte Wert ohnehin schon da). Danach entfällt die Protokolltabelle.
--
-- Benannter Datenverlust: Farben, die der Benutzer NACH dem Update gewählt oder geändert hat, gehen
-- für Tags mit Protokollzeile verloren (er hatte vorher keine). Tags, die schon vor dem Update einen
-- Palettenschlüssel trugen, haben keine Zeile und behalten ihre Farbe. Der eigentliche Rückweg auf
-- einem benutzten Bestand ist die Sicherungskopie, die der Migrationsläufer vor jedem Lauf anlegt.
UPDATE tag
   SET color = (SELECT m.old_value FROM tag_color_migration m WHERE m.tag_id = tag.id)
 WHERE id IN (SELECT tag_id FROM tag_color_migration);
DROP TABLE tag_color_migration;

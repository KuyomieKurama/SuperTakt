-- REQ-040 — Rückwärtsrichtung.
--
-- Datenverlust, benannt: Noch nicht verwendete Undo-Snapshots für Kanban-Ablagen
-- gehen verloren. Sie sind ausschließlich die kurzlebige Möglichkeit, eine schon
-- ausgeführte Ablage zurückzunehmen; Todos, Status und Tags bleiben unverändert.
DROP INDEX ix_todo_drop_undo_todo;
DROP TABLE todo_drop_undo;

-- Takt — Migration 0039 "todo_checklist", Rückwärtsrichtung
--
-- Benannter Verlust: alle Checklistenpunkte. Todos, Zeiten und Vermerke bleiben unberührt.

DROP TABLE todo_checklist_item;

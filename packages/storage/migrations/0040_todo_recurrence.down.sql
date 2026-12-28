-- Takt — Migration 0040 "todo_recurrence", Rückwärtsrichtung
--
-- Benannter Verlust: alle Wiederholungen und die Verweise auf das nächste Todo. Die Todos selbst bleiben unberührt.

DROP TABLE todo_successor;
DROP TABLE todo_recurrence;

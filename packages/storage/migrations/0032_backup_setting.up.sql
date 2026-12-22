-- REQ-028: Einstellungen und Stand der wiederkehrenden Sicherungen. Bewusst eine eigene Tabelle und nicht
-- `app_setting`: Sie gehört dem Rechner (Zielordner, letzter Lauf) und darf beim Einspielen eines Archivs
-- nicht mit dem Archivinhalt überschrieben werden.
CREATE TABLE backup_setting (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  keep_daily INTEGER NOT NULL DEFAULT 7 CHECK (keep_daily BETWEEN 1 AND 365),
  keep_weekly INTEGER NOT NULL DEFAULT 4 CHECK (keep_weekly BETWEEN 0 AND 520),
  keep_monthly INTEGER NOT NULL DEFAULT 12 CHECK (keep_monthly BETWEEN 0 AND 240),
  warn_after_days INTEGER NOT NULL DEFAULT 3 CHECK (warn_after_days BETWEEN 1 AND 365),
  extra_directory TEXT,
  local_verified_at TEXT,
  local_error TEXT,
  extra_verified_at TEXT,
  extra_error TEXT
);
INSERT INTO backup_setting (id) VALUES (1);

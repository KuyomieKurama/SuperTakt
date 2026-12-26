import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { NOW, openTestDatabase } from './support/setup.ts';

const sql = (direction: 'up' | 'down') =>
  readFileSync(new URL(`../migrations/0038_kanban_column_width.${direction}.sql`, import.meta.url), 'utf8');

/** A-27.18 (REQ-069): vorhandener Bestand, Rückweg und Abweisung ungültiger Werte. */
it('Migration 0038: vorhandener Bestand ergibt „normal“, der Rückweg verliert nur die Breite', async () => {
  const db = openTestDatabase();
  try {
    await db.unit.settings.update({ density: 'compact', kanbanColumnWidth: 'wide', now: NOW });
    expect((await db.unit.settings.load()).kanbanColumnWidth).toBe('wide');

    db.conn.exec(sql('down'));
    expect(() => db.conn.prepare('SELECT kanban_column_width FROM app_setting').get()).toThrow();
    expect(db.conn.prepare('SELECT density FROM app_setting').get()).toEqual({ density: 'compact' });

    db.conn.exec(sql('up'));
    expect(await db.unit.settings.load()).toMatchObject({ density: 'compact', kanbanColumnWidth: 'normal' });
  } finally {
    db.close();
  }
});

it('Migration 0038: die Datenbank weist jeden Wert außerhalb der drei Stufen ab', () => {
  const db = openTestDatabase();
  try {
    for (const value of ["'huge'", "''", "'Normal'", '236', 'NULL']) {
      expect(() => db.conn.exec(`UPDATE app_setting SET kanban_column_width = ${value}`), value).toThrow();
    }
    for (const value of ['narrow', 'wide', 'normal']) {
      db.conn.exec(`UPDATE app_setting SET kanban_column_width = '${value}'`);
      expect(db.conn.prepare('SELECT kanban_column_width FROM app_setting').get()).toEqual({ kanban_column_width: value });
    }
  } finally {
    db.close();
  }
});

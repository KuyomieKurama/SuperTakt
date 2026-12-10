/**
 * Takt — REQ-038: Speicherung der Ablage-Aktion (D1) und der Prioritätsfarbe (P1, P2).
 *
 * Geprüft wird, was erst die Datenbank sicherstellt: Löschsperren (RESTRICT), Mitlöschen mit der Spalte
 * (CASCADE), die Rundreise im Archiv und der Rückweg der Migration 0033.
 */
import { readFileSync } from 'node:fs';
import { PRIORITY_COLOR_KEYS, NO_DROP_ACTION, type PoolDropAction } from '@takt/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { NOW, openTestDatabase, type TestDatabase } from './support/setup.ts';

describe('Ablage-Aktion je Spalte (D1)', () => {
  let db: TestDatabase;
  afterEach(() => db.close());

  const newPool = async (name: string, dropAction?: PoolDropAction) => {
    const created = await db.unit.pools.create(
      {
        name,
        matchMode: 'any',
        includeSubfolders: false,
        position: 0,
        rule: [],
        placement: 'board',
        ...(dropAction === undefined ? {} : { dropAction }),
      },
      NOW,
    );
    return { ok: true as const, value: created };
  };

  it('eine Spalte ohne Angabe hat keine Ablage-Aktion (Bestand nach dem Update)', async () => {
    db = openTestDatabase();
    const created = await newPool('Ohne');
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.value.dropAction).toEqual(NO_DROP_ACTION);
    expect((await db.unit.pools.load(created.value.id))?.dropAction).toEqual(NO_DROP_ACTION);
  });

  it('speichert Status, Tags und Erledigt-Wirkung und liefert sie unverändert zurück', async () => {
    db = openTestDatabase();
    const status = await db.unit.statuses.create('Prüfung', 0, NOW);
    const add = await db.unit.tags.create(null, 'neu', null, NOW);
    const remove = await db.unit.tags.create(null, 'alt', null, NOW);
    if (!status.ok || !add.ok || !remove.ok) throw new Error('Vorbereitung');
    const action: PoolDropAction = {
      statusId: status.value.id,
      addTagIds: [add.value.id],
      removeTagIds: [remove.value.id],
      completion: 'set',
    };
    const created = await newPool('Mit', action);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect((await db.unit.pools.load(created.value.id))?.dropAction).toEqual(action);

    // Ändern, dann ganz entfernen: Zeilen verschwinden, der Zustand ist wieder „keine Aktion“.
    const changed = await db.unit.pools.update(created.value.id, { dropAction: { ...action, completion: 'clear', addTagIds: [] } }, NOW);
    expect(changed.ok && changed.value.dropAction.completion).toBe('clear');
    expect(changed.ok && changed.value.dropAction.addTagIds).toEqual([]);
    const cleared = await db.unit.pools.update(created.value.id, { dropAction: NO_DROP_ACTION }, NOW);
    expect(cleared.ok && cleared.value.dropAction).toEqual(NO_DROP_ACTION);
    expect(db.conn.prepare('SELECT COUNT(*) AS n FROM pool_drop_action').get()?.['n']).toBe(0);
    expect(db.conn.prepare('SELECT COUNT(*) AS n FROM pool_drop_tag').get()?.['n']).toBe(0);
  });

  it('ein Status, den eine Ablage-Aktion setzt, wird nicht gelöscht (status_in_use)', async () => {
    db = openTestDatabase();
    const status = await db.unit.statuses.create('Ziel', 0, NOW);
    if (!status.ok) throw new Error('Vorbereitung');
    await newPool('Ablage', { ...NO_DROP_ACTION, statusId: status.value.id });
    const removed = await db.unit.statuses.remove(status.value.id);
    expect(removed.ok).toBe(false);
    if (removed.ok) return;
    expect(removed.error.code).toBe('status_in_use');
  });

  it('ein Tag, das eine Ablage-Aktion setzt oder entfernt, wird nicht gelöscht (tag_in_use)', async () => {
    db = openTestDatabase();
    const tag = await db.unit.tags.create(null, 'Ablagetag', null, NOW);
    if (!tag.ok) throw new Error('Vorbereitung');
    await newPool('Ablage', { ...NO_DROP_ACTION, addTagIds: [tag.value.id] });
    const removed = await db.unit.tags.remove(tag.value.id);
    expect(removed.ok).toBe(false);
    if (removed.ok) return;
    expect(removed.error.code).toBe('tag_in_use');
  });

  it('mit der Spalte verschwindet ihre Ablage-Aktion (CASCADE)', async () => {
    db = openTestDatabase();
    const tag = await db.unit.tags.create(null, 'x', null, NOW);
    if (!tag.ok) throw new Error('Vorbereitung');
    const created = await newPool('Weg', { ...NO_DROP_ACTION, addTagIds: [tag.value.id], completion: 'set' });
    if (!created.ok) throw new Error('Vorbereitung');
    const removed = await db.unit.pools.remove(created.value.id);
    expect(removed.ok).toBe(true);
    expect(db.conn.prepare('SELECT COUNT(*) AS n FROM pool_drop_action').get()?.['n']).toBe(0);
    expect(db.conn.prepare('SELECT COUNT(*) AS n FROM pool_drop_tag').get()?.['n']).toBe(0);
  });

  it('das Archiv trägt Ablage-Aktion und Prioritätsfarbe über Sicherung und Wiederherstellung', async () => {
    db = openTestDatabase();
    const tag = await db.unit.tags.create(null, 'a', null, NOW);
    if (!tag.ok) throw new Error('Vorbereitung');
    await newPool('Spalte', { statusId: null, addTagIds: [tag.value.id], removeTagIds: [], completion: 'clear' });
    await db.unit.priorities.save(null, 'Hoch', 10, NOW, 'red');
    const before = await db.unit.dataArchive.readAll();
    expect(before.pool_drop_action.length).toBe(1);
    expect(before.pool_drop_tag.length).toBe(1);
    // Zwischenzeitlich ändern, dann zurückspielen.
    await db.unit.priorities.save(null, 'Später', 1, NOW, 'blue');
    await db.transactions.inTransaction(async (unit) => unit.dataArchive.replaceAll(before));
    expect(await db.unit.dataArchive.readAll()).toEqual(before);
    const priorities = await db.unit.priorities.list();
    expect(priorities.find((p) => p.name === 'Hoch')?.color).toBe('red');
  });
});

describe('Prioritätsfarbe (P1, P2)', () => {
  let db: TestDatabase;
  afterEach(() => db.close());

  it('ohne Angabe vergibt die Speicherung eine Farbe der Palette und behält sie', async () => {
    db = openTestDatabase();
    const saved = await db.unit.priorities.save(null, 'Zufall', 3, NOW);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(PRIORITY_COLOR_KEYS).toContain(saved.value.color);
    const again = await db.unit.priorities.load(saved.value.id);
    expect(again?.color).toBe(saved.value.color);
    // Umbenennen ohne Farbangabe ändert die Farbe nicht (stabil).
    const renamed = await db.unit.priorities.save(saved.value.id, 'Umbenannt', 3, NOW);
    expect(renamed.ok && renamed.value.color).toBe(saved.value.color);
  });

  it('eine gewählte Farbe wird gespeichert und lässt sich ändern', async () => {
    db = openTestDatabase();
    const saved = await db.unit.priorities.save(null, 'Gewählt', 3, NOW, 'purple');
    expect(saved.ok && saved.value.color).toBe('purple');
    if (!saved.ok) return;
    const changed = await db.unit.priorities.save(saved.value.id, 'Gewählt', 3, NOW, 'teal');
    expect(changed.ok && changed.value.color).toBe('teal');
  });

  it('die ersten acht Zufallsfarben sind verschieden (ungenutzte werden bevorzugt)', async () => {
    db = openTestDatabase();
    const before = (await db.unit.priorities.list()).length;
    const used = new Set((await db.unit.priorities.list()).map((p) => p.color));
    const free = PRIORITY_COLOR_KEYS.length - used.size;
    for (let index = 0; index < free; index += 1) {
      const saved = await db.unit.priorities.save(null, `P${index}`, index, NOW);
      expect(saved.ok).toBe(true);
      if (saved.ok) used.add(saved.value.color);
    }
    expect(used.size).toBe(PRIORITY_COLOR_KEYS.length);
    expect((await db.unit.priorities.list()).length).toBe(before + free);
  });

  it('das Schema lässt nur Schlüssel der Palette zu', () => {
    db = openTestDatabase();
    const first = db.conn.prepare('SELECT id FROM todo_priority LIMIT 1').get();
    if (first === undefined) return; // Es gibt keine mitgelieferte Priorität.
    expect(() => db.conn.exec(`UPDATE todo_priority SET color = '#ff0000' WHERE id = '${String(first['id'])}'`)).toThrow();
  });
});

describe('Migration 0033 (Rückweg)', () => {
  it('die Rückwärtsrichtung entfernt Tabellen und Spalte, die Vorwärtsrichtung stellt sie leer wieder her', () => {
    const db = openTestDatabase();
    try {
      const down = readFileSync(new URL('../migrations/0033_pool_drop_action_priority_color.down.sql', import.meta.url), 'utf8');
      const up = readFileSync(new URL('../migrations/0033_pool_drop_action_priority_color.up.sql', import.meta.url), 'utf8');
      db.conn.exec(down);
      expect(() => db.conn.prepare('SELECT 1 FROM pool_drop_action').get()).toThrow();
      expect(() => db.conn.prepare('SELECT color FROM todo_priority').get()).toThrow();
      db.conn.exec(up);
      expect(db.conn.prepare('SELECT COUNT(*) AS n FROM pool_drop_action').get()?.['n']).toBe(0);
      db.conn.prepare('SELECT color FROM todo_priority').all();
    } finally {
      db.close();
    }
  });
});

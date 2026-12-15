/**
 * Takt — REQ-039: Tag-Farbe in der Speicherung (T2, T3, T5).
 *
 * Geprüft wird, was erst die Datenbank sicherstellt: die Vergabe beim Anlegen (am wenigsten genutzte Farbe,
 * stabil), die Migration 0035 mit Bestand in beiden Richtungen und die Rundreise im Archiv.
 */
import { join } from 'node:path';
import { PALETTE_COLOR_KEYS, assignTagColors, type PaletteColor, type Timestamp } from '@takt/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { openConnection, type SqlConnection } from '../src/sqlite/database.ts';
import { createMigrationRunner, loadMigrations } from '../src/sqlite/migration-runner.ts';
import { NOW, openTestDatabase, type TestDatabase } from './support/setup.ts';

describe('Tag-Farbe beim Anlegen (T2)', () => {
  let db: TestDatabase;
  afterEach(() => db.close());

  it('ohne Angabe bekommt jedes Tag eine Farbe der Palette; acht Tags bekommen acht verschiedene', async () => {
    db = openTestDatabase();
    const colors: (PaletteColor | null)[] = [];
    for (let index = 0; index < 8; index += 1) {
      const created = await db.unit.tags.create(null, `tag${String(index)}`, null, NOW);
      if (!created.ok) throw new Error('Vorbereitung');
      colors.push(created.value.color);
    }
    expect(colors.every((color) => color !== null && PALETTE_COLOR_KEYS.includes(color))).toBe(true);
    expect(new Set(colors).size).toBe(8);
  });

  it('das neunte Tag beginnt von vorn: die Wahl liegt unter allen acht (fester Zufall)', async () => {
    db = openTestDatabase({ random: () => 0.999 });
    for (let index = 0; index < 8; index += 1) await db.unit.tags.create(null, `t${String(index)}`, null, NOW);
    const ninth = await db.unit.tags.create(null, 'neun', null, NOW);
    expect(ninth.ok && ninth.value.color).toBe('purple');
  });

  it('Farbe bleibt stabil: Neuladen, Umbenennen und Verschieben ändern sie nicht', async () => {
    db = openTestDatabase();
    const created = await db.unit.tags.create(null, 'stabil', null, NOW);
    if (!created.ok) throw new Error('Vorbereitung');
    const color = created.value.color;
    expect(color).not.toBeNull();
    expect((await db.unit.tags.load(created.value.id))?.color).toBe(color);
    const renamed = await db.unit.tags.rename(created.value.id, 'umbenannt', NOW);
    expect(renamed.ok && renamed.value.color).toBe(color);
    const folder = await db.unit.folders.create(null, 'Ordner', NOW);
    if (!folder.ok) throw new Error('Vorbereitung');
    const moved = await db.unit.tags.move(created.value.id, folder.value.id, NOW);
    expect(moved.ok && moved.value.color).toBe(color);
  });

  it('eine gewählte Farbe wird gespeichert; ein alter Hexwert wird nach der Regel abgebildet; Farbloses wird zufällig', async () => {
    db = openTestDatabase();
    const chosen = await db.unit.tags.create(null, 'gewählt', 'purple', NOW);
    const hex = await db.unit.tags.create(null, 'hex', '#E01B24', NOW);
    const gray = await db.unit.tags.create(null, 'grau', '#808080', NOW);
    expect(chosen.ok && chosen.value.color).toBe('purple');
    expect(hex.ok && hex.value.color).toBe('red');
    expect(gray.ok && gray.value.color !== null && PALETTE_COLOR_KEYS.includes(gray.value.color)).toBe(true);
  });

  it('setColor ändert die Farbe und zieht updated_at mit; lesbares Hex wird nach Farbton abgebildet; unbekanntes Tag → not_found', async () => {
    db = openTestDatabase();
    const created = await db.unit.tags.create(null, 'färben', 'blue', NOW);
    if (!created.ok) throw new Error('Vorbereitung');
    const later = '2026-12-11T08:00:00Z' as Timestamp;
    const changed = await db.unit.tags.setColor(created.value.id, 'ochre', later);
    expect(changed.ok && changed.value.color).toBe('ochre');
    expect(changed.ok && changed.value.updatedAt).toBe(later);
    const mapped = await db.unit.tags.setColor(created.value.id, '#2ec27e', later);
    expect(mapped.ok && mapped.value.color).toBe('green');
    const missing = await db.unit.tags.setColor('tag-gibt-es-nicht' as never, 'red', later);
    expect(missing.ok).toBe(false);
  });

  it.each([
    ['#808080', 'achromatic'],
    ['#ffffff', 'achromatic'],
    ['#000000', 'achromatic'],
    ['banana', 'unreadable'],
  ])('setColor mit %s (%s) wird nicht verworfen: die Farbe wird verteilt (am seltensten vergeben), updated_at zieht mit', async (value) => {
    db = openTestDatabase();
    // Sieben Tags decken alle Schlüssel außer 'teal' ab; das Ziel trägt 'red' (zählt beim Ändern nicht mit).
    for (const key of PALETTE_COLOR_KEYS.filter((candidate) => candidate !== 'teal')) {
      await db.unit.tags.create(null, `fest-${key}`, key, NOW);
    }
    const target = await db.unit.tags.create(null, 'ziel', 'red', NOW);
    if (!target.ok) throw new Error('Vorbereitung');
    const later = '2026-12-11T08:00:00Z' as Timestamp;
    const result = await db.unit.tags.setColor(target.value.id, value, later);
    expect(result.ok && result.value.color).toBe('teal');
    expect(result.ok && result.value.updatedAt).toBe(later);
    expect((await db.unit.tags.load(target.value.id))?.color).toBe('teal');
    // Es gibt kein Protokoll der Migration für diese Änderung: der Hexwert wird nicht als alter Wert gezeigt.
    expect(result.ok && result.value.legacyColor).toBeNull();
  });

  it('setColor zählt die bisherige Farbe des Tags selbst nicht mit (sie wird gerade ersetzt)', async () => {
    db = openTestDatabase();
    for (const key of PALETTE_COLOR_KEYS.filter((candidate) => candidate !== 'ochre')) {
      await db.unit.tags.create(null, `fest-${key}`, key, NOW);
    }
    const target = await db.unit.tags.create(null, 'ziel', 'ochre', NOW);
    if (!target.ok) throw new Error('Vorbereitung');
    const result = await db.unit.tags.setColor(target.value.id, '#808080', '2026-12-11T08:00:00Z' as Timestamp);
    expect(result.ok && result.value.color).toBe('ochre');
  });

  it('das Archiv trägt die Tag-Farbe über Sicherung und Wiederherstellung', async () => {
    db = openTestDatabase();
    await db.unit.tags.create(null, 'a', 'teal', NOW);
    await db.unit.tags.create(null, 'b', null, NOW);
    const before = await db.unit.dataArchive.readAll();
    expect(before.tag.map((row) => row['color']).every((color) => typeof color === 'string')).toBe(true);
    await db.unit.tags.create(null, 'c', null, NOW);
    await db.transactions.inTransaction(async (unit) => unit.dataArchive.replaceAll(before));
    expect(await db.unit.dataArchive.readAll()).toEqual(before);
  });
});

describe('Migration 0035 „tag_color“ — mit Bestand, vorwärts und rückwärts (T3)', () => {
  let conn: SqlConnection;
  afterEach(() => conn.close());

  const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'migrations');
  const OLD: readonly { id: string; color: string | null; createdAt: string }[] = [
    { id: 't1', color: null, createdAt: '2026-01-01T00:00:00Z' },
    { id: 't2', color: '#E01B24', createdAt: '2026-01-02T00:00:00Z' },
    { id: 't3', color: '#808080', createdAt: '2026-01-03T00:00:00Z' },
    { id: 't4', color: 'teal', createdAt: '2026-01-04T00:00:00Z' },
    { id: 't5', color: 'banana', createdAt: '2026-01-05T00:00:00Z' },
    { id: 't6', color: '#2563eb', createdAt: '2026-01-06T00:00:00Z' },
  ];

  const prepare = async () => {
    conn = openConnection(':memory:');
    const all = loadMigrations(MIGRATIONS_DIR);
    const target = all.find((migration) => migration.name === 'tag_color');
    expect(target).toBeDefined();
    if (target === undefined) throw new Error('Migration 0035 fehlt');
    const options = { databasePath: null, now: () => '2026-12-10T10:00:00Z' as Timestamp };
    const before = createMigrationRunner(conn, all.filter((migration) => migration.version < target.version), options);
    await before.migrateToLatest();
    for (const tag of OLD) {
      conn
        .prepare('INSERT INTO tag (id, folder_id, name, color, created_at, updated_at, name_key) VALUES (?, NULL, ?, ?, ?, ?, ?)')
        .run(tag.id, `Tag ${tag.id}`, tag.color, tag.createdAt, tag.createdAt, `tag ${tag.id}`);
    }
    return { all, target, options };
  };

  const colors = (): Record<string, unknown> =>
    Object.fromEntries(conn.prepare('SELECT id, color FROM tag ORDER BY id').all().map((row) => [row['id'], row['color']]));

  it('vorwärts: jedes Tag hat einen Schlüssel, die Zuordnung folgt der Regel, das Protokoll hält die alten Werte fest', async () => {
    const { all, options } = await prepare();
    const runner = createMigrationRunner(conn, all, options);
    await runner.migrateToLatest();

    const expected = assignTagColors(OLD);
    expect(colors()).toEqual(Object.fromEntries(expected.map((entry) => [entry.id, entry.color])));
    expect(colors()['t2']).toBe('red');
    expect(colors()['t4']).toBe('teal');
    expect(colors()['t6']).toBe('blue');
    for (const color of Object.values(colors())) expect(PALETTE_COLOR_KEYS).toContain(color);

    const log = conn.prepare('SELECT tag_id, old_value, reason, new_color, distributed FROM tag_color_migration ORDER BY tag_id').all();
    // t4 trägt schon einen Schlüssel und hat keine Zeile.
    expect(log.map((row) => row['tag_id'])).toEqual(['t1', 't2', 't3', 't5', 't6']);
    expect(log.find((row) => row['tag_id'] === 't2')).toMatchObject({ old_value: '#E01B24', reason: 'hue', new_color: 'red', distributed: 0 });
    expect(log.find((row) => row['tag_id'] === 't1')).toMatchObject({ old_value: null, reason: 'none', distributed: 1 });
    expect(log.find((row) => row['tag_id'] === 't3')).toMatchObject({ old_value: '#808080', reason: 'achromatic', distributed: 1 });
    expect(log.find((row) => row['tag_id'] === 't5')).toMatchObject({ old_value: 'banana', reason: 'unreadable', distributed: 1 });
    // updated_at bleibt: die Migration ist keine Benutzeränderung.
    expect(conn.prepare("SELECT updated_at FROM tag WHERE id = 't2'").get()?.['updated_at']).toBe('2026-01-02T00:00:00Z');
  });

  it('der Anwendungsschritt ist wiederholbar und ändert nach dem Lauf nichts mehr', async () => {
    const { all, options } = await prepare();
    await createMigrationRunner(conn, all, options).migrateToLatest();
    const first = colors();
    const { completeTagColorMigration } = await import('../src/sqlite/tag-color-migration.ts');
    completeTagColorMigration(conn);
    expect(colors()).toEqual(first);
  });

  it('der Hexwert bleibt lesbar (legacyColor), solange die Farbe dem Ergebnis der Abbildung entspricht', async () => {
    const { all, options } = await prepare();
    await createMigrationRunner(conn, all, options).migrateToLatest();
    const { createUnitOfWork } = await import('../src/sqlite/unit-of-work.ts');
    const unit = createUnitOfWork(conn);
    expect((await unit.tags.load('t2' as never))?.legacyColor).toBe('#E01B24');
    expect((await unit.tags.load('t4' as never))?.legacyColor).toBeNull();
    expect((await unit.tags.load('t3' as never))?.legacyColor).toBeNull();
    // Neue Wahl des Benutzers: der alte Wert gilt nicht mehr.
    await unit.tags.setColor('t2' as never, 'purple', NOW);
    expect((await unit.tags.load('t2' as never))?.legacyColor).toBeNull();
  });

  it('rückwärts: die alten Werte kehren zurück, die Protokolltabelle entfällt; erneut vorwärts liefert dasselbe wie zuvor', async () => {
    const { all, target, options } = await prepare();
    const runner = createMigrationRunner(conn, all, options);
    await runner.migrateToLatest();
    const migrated = colors();

    await runner.migrateDownTo(target.version - 1);
    expect(colors()).toEqual(Object.fromEntries(OLD.map((tag) => [tag.id, tag.color])));
    expect(conn.prepare("SELECT name FROM sqlite_master WHERE name = 'tag_color_migration'").all()).toEqual([]);

    await runner.migrateToLatest();
    expect(colors()).toEqual(migrated);
  });

  it('die Protokollzeile verschwindet mit dem Tag (CASCADE) und lässt nur Schlüssel in new_color zu (CHECK)', async () => {
    const { all, options } = await prepare();
    await createMigrationRunner(conn, all, options).migrateToLatest();
    conn.exec('PRAGMA foreign_keys = ON');
    conn.prepare("DELETE FROM tag WHERE id = 't2'").run();
    expect(conn.prepare("SELECT COUNT(*) AS n FROM tag_color_migration WHERE tag_id = 't2'").get()?.['n']).toBe(0);
    expect(() => conn.prepare("UPDATE tag_color_migration SET new_color = '#fff' WHERE tag_id = 't1'").run()).toThrow();
  });

  it('eine leere Datenbank: nichts zu tun, kein Fehler', async () => {
    conn = openConnection(':memory:');
    const all = loadMigrations(MIGRATIONS_DIR);
    await createMigrationRunner(conn, all, { databasePath: null, now: () => '2026-12-10T10:00:00Z' as Timestamp }).migrateToLatest();
    expect(conn.prepare('SELECT COUNT(*) AS n FROM tag_color_migration').get()?.['n']).toBe(0);
  });
});

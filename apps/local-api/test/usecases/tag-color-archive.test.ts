/**
 * Takt — REQ-039 T3/T5: Tag-Farbe im Datenarchiv. Ältere Fassungen tragen freie Farbwerte oder keine; sie werden beim Einlesen
 * nach derselben Regel wie die Migration 0035 auf die Palette abgebildet, und das Protokoll entsteht mit.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { PALETTE_COLOR_KEYS, type Timestamp } from '@takt/domain';
import { openDatabase, type OpenedDatabase } from '@takt/storage';
import type { AppContext } from '../../src/context.ts';
import { exportDataArchive, importDataArchive, parseArchive, type TaktDataArchive } from '../../src/features/data-transfer/data-transfer.ts';

const NOW = '2026-12-10T10:00:00Z' as Timestamp;

async function setup(): Promise<{ readonly database: OpenedDatabase; readonly context: AppContext }> {
  const database = openDatabase({ location: ':memory:', now: () => NOW });
  await database.migrations.migrateToLatest();
  return {
    database,
    context: {
      transactions: database.transactions,
      clock: { now: () => NOW },
      system: { windowsUser: () => 'Farbprüfung' },
    } as unknown as AppContext,
  };
}

describe('Tag-Farbe im Archiv (REQ-039)', () => {
  let opened: OpenedDatabase | undefined;
  afterEach(() => opened?.close());

  const tagColors = (database: OpenedDatabase): Record<string, unknown> =>
    Object.fromEntries(database.connection.prepare('SELECT name, color FROM tag ORDER BY name').all().map((row) => [row['name'], row['color']]));

  /** Eine Fassung-14-Sicherung mit freien Farbwerten aus dem Archiv der aktuellen Fassung bauen. */
  async function legacyArchive(): Promise<{ archive: TaktDataArchive; database: OpenedDatabase; context: AppContext }> {
    const { database, context } = await setup();
    opened = database;
    await database.transactions.inTransaction(async (unit) => {
      await unit.tags.create(null, 'rot', 'red', NOW);
      await unit.tags.create(null, 'hex', 'red', NOW);
      await unit.tags.create(null, 'grau', 'red', NOW);
      await unit.tags.create(null, 'leer', 'red', NOW);
    });
    const current = await exportDataArchive(context);
    const { tag_color_migration: _log, ...rest } = current.data.tables;
    const tag = current.data.tables.tag.map((row) => {
      const name = String(row['name']);
      if (name === 'hex') return { ...row, color: '#2563eb' };
      if (name === 'grau') return { ...row, color: '#808080' };
      if (name === 'leer') return { ...row, color: null };
      return row;
    });
    const archive = { ...current, schemaVersion: 14, data: { ...current.data, tables: { ...rest, tag } } };
    return { archive: archive as unknown as TaktDataArchive, database, context };
  }

  it('Fassung 14 (ohne Protokoll): Schlüssel bleibt, Hex geht nach Farbton, Farbloses wird verteilt, das Protokoll entsteht', async () => {
    const { archive, database, context } = await legacyArchive();
    const imported = await importDataArchive(context, archive);
    expect(imported.ok).toBe(true);
    const colors = tagColors(database);
    expect(colors['rot']).toBe('red');
    expect(colors['hex']).toBe('blue');
    for (const color of Object.values(colors)) expect(PALETTE_COLOR_KEYS).toContain(color);
    // „grau“ und „leer“ wurden verteilt (nicht Blau/Rot, die schon belegt sind) und liegen nicht beide auf derselben Farbe.
    expect(new Set([colors['grau'], colors['leer']]).size).toBe(2);
    expect([colors['grau'], colors['leer']]).not.toContain('blue');
    expect([colors['grau'], colors['leer']]).not.toContain('red');

    const log = database.connection
      .prepare('SELECT t.name, m.old_value, m.reason, m.new_color, m.distributed FROM tag_color_migration m JOIN tag t ON t.id = m.tag_id ORDER BY t.name')
      .all();
    expect(log).toEqual([
      expect.objectContaining({ name: 'grau', old_value: '#808080', reason: 'achromatic', distributed: 1 }),
      expect.objectContaining({ name: 'hex', old_value: '#2563eb', reason: 'hue', new_color: 'blue', distributed: 0 }),
      expect.objectContaining({ name: 'leer', old_value: null, reason: 'none', distributed: 1 }),
    ]);
    // „rot“ trägt schon einen Schlüssel und hat — wie nach der Migration — keine Protokollzeile.
  });

  it('Fassung 16: Rundlauf ohne Änderung (Farben und Protokoll)', async () => {
    const { archive, database, context } = await legacyArchive();
    expect((await importDataArchive(context, archive)).ok).toBe(true);
    const exported = await exportDataArchive(context);
    expect(exported.schemaVersion).toBe(16);
    const before = tagColors(database);
    expect((await importDataArchive(context, exported)).ok).toBe(true);
    expect(tagColors(database)).toEqual(before);
    expect((await exportDataArchive(context)).data.tables).toEqual(exported.data.tables);
  });

  it('Fassung 15 mit Protokollzeile zu einem fremden Tag oder falschem Schlüssel wird abgewiesen', async () => {
    const { archive, context } = await legacyArchive();
    expect((await importDataArchive(context, archive)).ok).toBe(true);
    const exported = await exportDataArchive(context);
    const log = exported.data.tables.tag_color_migration;
    expect(log.length).toBeGreaterThan(0);
    const broken = (row: Record<string, unknown>): TaktDataArchive => ({
      ...exported,
      data: { ...exported.data, tables: { ...exported.data.tables, tag_color_migration: [{ ...log[0], ...row } as never] } },
    });
    expect(parseArchive(JSON.parse(JSON.stringify(broken({ tag_id: 'gibt-es-nicht' })))).ok).toBe(false);
    expect(parseArchive(JSON.parse(JSON.stringify(broken({ new_color: '#ffffff' })))).ok).toBe(false);
    expect(parseArchive(JSON.parse(JSON.stringify(broken({ reason: 'geraten' })))).ok).toBe(false);
    expect(parseArchive(JSON.parse(JSON.stringify(exported))).ok).toBe(true);
  });
});

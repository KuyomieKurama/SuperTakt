/**
 * Takt — REQ-039 T1/T2/T5 an den Schnittstellen: Anlegen und Ändern der Tag-Farbe über die Routen, schnelles
 * Anlegen über das Todo, Einlesen fremder Werte. Die Speicherung selbst prüft `packages/storage/test/req039-tag-color.test.ts`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type OpenedDatabase } from '@takt/storage';
import { PALETTE_COLOR_KEYS, type Tag, type Timestamp } from '@takt/domain';
import type { AppContext } from '../../src/context';
import { createStructureRoutes } from '../../src/features/structure/routes';
import { createTodoRoutes } from '../../src/features/todos/routes';
import { importSuperProductivity } from '../../src/features/data-transfer/foreign';

const NOW = '2026-12-10T10:00:00Z' as Timestamp;
const json = (body: unknown, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('Tag-Farbe über die Routen (REQ-039)', () => {
  let db: OpenedDatabase | undefined;
  afterEach(() => db?.close());

  async function setup() {
    db = openDatabase({ location: ':memory:', now: () => NOW });
    await db.migrations.migrateToLatest();
    const context = { transactions: db.transactions, clock: { now: () => NOW } } as AppContext;
    return { tags: createStructureRoutes(context).tags, todos: createTodoRoutes(context) };
  }
  const bodyOf = async (response: Response): Promise<Tag> => ((await response.json()) as { data: Tag }).data;

  it('POST ohne Farbe oder mit null vergibt einen Schlüssel; acht Tags ergeben acht verschiedene', async () => {
    const { tags } = await setup();
    const colors: unknown[] = [];
    for (let index = 0; index < 8; index += 1) {
      const response = await tags.request('/', json(index % 2 === 0 ? { name: `t${String(index)}` } : { name: `t${String(index)}`, color: null }));
      expect(response.status).toBe(201);
      colors.push((await bodyOf(response)).color);
    }
    expect(new Set(colors).size).toBe(8);
    for (const color of colors) expect(PALETTE_COLOR_KEYS).toContain(color);
  });

  it('POST mit Schlüssel speichert ihn; mit Hex eines älteren Clients wird abgebildet statt abgewiesen (kein 400/422)', async () => {
    const { tags } = await setup();
    const keyed = await tags.request('/', json({ name: 'schlüssel', color: 'ochre' }));
    expect(keyed.status).toBe(201);
    expect((await bodyOf(keyed)).color).toBe('ochre');
    const hex = await tags.request('/', json({ name: 'hex', color: '#E01B24' }));
    expect(hex.status).toBe(201);
    expect((await bodyOf(hex)).color).toBe('red');
    const nonsense = await tags.request('/', json({ name: 'unsinn', color: 'banana' }));
    expect(nonsense.status).toBe(201);
    const nonsenseTag = await bodyOf(nonsense);
    expect(PALETTE_COLOR_KEYS).toContain(nonsenseTag.color);
    expect(nonsenseTag.legacyColor).toBeNull();
    // Die Länge ist begrenzt: das Feld ist kein Ablageort.
    expect((await tags.request('/', json({ name: 'lang', color: 'x'.repeat(65) }))).status).toBe(422);
  });

  it('PATCH mit Schlüssel setzt die Farbe (Fund 1: sie wurde bisher still verworfen) und ändert nur sie', async () => {
    const { tags } = await setup();
    const created = await bodyOf(await tags.request('/', json({ name: 'färben', color: 'blue' })));
    const patched = await tags.request(`/${created.id}`, json({ color: 'purple' }, 'PATCH'));
    expect(patched.status).toBe(200);
    const after = await bodyOf(patched);
    expect(after).toMatchObject({ id: created.id, name: 'färben', color: 'purple', folderId: null });
    const listed = (await (await tags.request('/')).json()) as { data: Tag[] };
    expect(listed.data.find((tag) => tag.id === created.id)?.color).toBe('purple');
  });

  it('PATCH mit Name und Farbe zugleich; mit null bleibt die Farbe; Hex wird abgebildet', async () => {
    const { tags } = await setup();
    const created = await bodyOf(await tags.request('/', json({ name: 'a', color: 'teal' })));
    const both = await bodyOf(await tags.request(`/${created.id}`, json({ name: 'b', color: 'red' }, 'PATCH')));
    expect(both).toMatchObject({ name: 'b', color: 'red' });
    expect((await bodyOf(await tags.request(`/${created.id}`, json({ color: null }, 'PATCH')))).color).toBe('red');
    expect((await bodyOf(await tags.request(`/${created.id}`, json({ color: '#2ec27e' }, 'PATCH')))).color).toBe('green');
  });

  // REQ-039 T3 (Korrektur R2): PATCH und POST laufen durch dieselbe Abbildung; nichts wird still verworfen.
  describe.each([
    ['Schlüssel', 'purple', 'purple'],
    ['buntes Hex', '#E01B24', 'red'],
  ])('Farbwert: %s', (_label, value, expected) => {
    it(`PATCH und POST ergeben ${expected}; legacyColor bleibt null`, async () => {
      const { tags } = await setup();
      const created = await bodyOf(await tags.request('/', json({ name: 'p', color: 'blue' })));
      const patched = await bodyOf(await tags.request(`/${created.id}`, json({ color: value }, 'PATCH')));
      expect(patched).toMatchObject({ color: expected, legacyColor: null });
      const posted = await bodyOf(await tags.request('/', json({ name: 'q', color: value })));
      expect(posted).toMatchObject({ color: expected, legacyColor: null });
    });
  });

  describe.each([
    ['#808080 (farblos)', '#808080'],
    ['#ffffff (farblos)', '#ffffff'],
    ['#000000 (farblos)', '#000000'],
    ['banana (unlesbar)', 'banana'],
  ])('Farbwert ohne Farbton: %s', (_label, value) => {
    it('PATCH wird nicht verworfen: Antwort und Speicher tragen die verteilte Farbe (am seltensten vergeben); POST ebenso', async () => {
      const { tags } = await setup();
      // Sieben Tags decken alle Schlüssel außer 'teal' ab; das Ziel trägt 'red'.
      for (const key of PALETTE_COLOR_KEYS.filter((candidate) => candidate !== 'teal')) {
        expect((await tags.request('/', json({ name: `fest-${key}`, color: key }))).status).toBe(201);
      }
      const target = await bodyOf(await tags.request('/', json({ name: 'ziel', color: 'red' })));
      const patched = await tags.request(`/${target.id}`, json({ color: value }, 'PATCH'));
      expect(patched.status).toBe(200);
      expect(await bodyOf(patched)).toMatchObject({ id: target.id, color: 'teal', legacyColor: null });
      const listed = (await (await tags.request('/')).json()) as { data: Tag[] };
      expect(listed.data.find((tag) => tag.id === target.id)?.color).toBe('teal');
      // Gegenprobe POST: derselbe Wert ergibt eine Farbe der Palette (jetzt sind alle acht gleich oft vergeben).
      const posted = await bodyOf(await tags.request('/', json({ name: 'neu', color: value })));
      expect(PALETTE_COLOR_KEYS).toContain(posted.color);
      expect(posted.legacyColor).toBeNull();
    });
  });

  it('PATCH nur mit Name oder mit color: null lässt die Farbe unberührt (updated_at zieht nur beim Namen mit)', async () => {
    const { tags } = await setup();
    const created = await bodyOf(await tags.request('/', json({ name: 'still', color: 'ochre' })));
    expect(await bodyOf(await tags.request(`/${created.id}`, json({ color: null }, 'PATCH')))).toMatchObject({ color: 'ochre', updatedAt: created.updatedAt });
    expect(await bodyOf(await tags.request(`/${created.id}`, json({ name: 'laut' }, 'PATCH')))).toMatchObject({ color: 'ochre', name: 'laut' });
  });

  it('PATCH auf ein unbekanntes Tag → 404, auch wenn nur die Farbe kommt', async () => {
    const { tags } = await setup();
    expect((await tags.request('/gibt-es-nicht', json({ color: 'red' }, 'PATCH'))).status).toBe(404);
  });

  it('die Ausgabe trägt immer einen Schlüssel und legacyColor (null bei neuen Tags)', async () => {
    const { tags } = await setup();
    const created = await bodyOf(await tags.request('/', json({ name: 'x' })));
    expect(PALETTE_COLOR_KEYS).toContain(created.color);
    expect(created.legacyColor).toBeNull();
  });

  it('schnelles Anlegen über das Todo (neue Tagnamen) gibt jedem neuen Tag eine Farbe; sie bleibt beim Umbenennen', async () => {
    const { tags, todos } = await setup();
    const names = Array.from({ length: 8 }, (_, index) => `neu${String(index)}`);
    const response = await todos.request('/', json({ title: 'Mit Tags', tagNames: names }));
    expect(response.status, await response.clone().text()).toBe(201);
    const listed = ((await (await tags.request('/')).json()) as { data: Tag[] }).data;
    expect(listed).toHaveLength(8);
    expect(new Set(listed.map((tag) => tag.color)).size).toBe(8);
    const first = listed[0]!;
    const renamed = await bodyOf(await tags.request(`/${first.id}`, json({ name: 'umbenannt' }, 'PATCH')));
    expect(renamed.color).toBe(first.color);
  });

  it('der Import (Super Productivity, Fund 3) läuft durch dieselbe Abbildung: #RRGGBB → Schlüssel, Farbloses → Zufall', async () => {
    await setup();
    const backup = {
      project: { entities: { p1: { id: 'p1', title: 'Produkt', taskIds: ['t1'], backlogTaskIds: [], noteIds: [] } } },
      tag: {
        entities: {
          l1: { id: 'l1', title: 'Rot', color: '#e01b24' },
          l2: { id: 'l2', title: 'Grau', color: '#808080' },
          l3: { id: 'l3', title: 'Ohne' },
        },
      },
      task: { entities: { t1: { id: 't1', title: 'Liefern', projectId: 'p1', tagIds: ['l1', 'l2', 'l3'], isDone: false } } },
    };
    const context = { transactions: db!.transactions, clock: { now: () => NOW }, system: { windowsUser: () => 'Import' } } as unknown as AppContext;
    const result = await importSuperProductivity(context, backup);
    expect(result.ok).toBe(true);
    await db!.transactions.inTransaction(async (unit) => {
      const all = await unit.tags.listInFolder(null);
      const byName = new Map(all.map((tag) => [tag.name, tag.color]));
      expect(byName.get('Rot')).toBe('red');
      for (const name of ['Grau', 'Ohne']) expect(PALETTE_COLOR_KEYS).toContain(byName.get(name));
      expect(all.every((tag) => tag.color !== null)).toBe(true);
    });
  });
});

/**
 * A-27.16 — womit die Schnelleingabe einer Spalte anlegt (REQ-062, K5).
 *
 * Jeder Fall legt das vorgeschlagene Todo über `POST /todos` wirklich an und sucht es in der Spalte.
 * Die Erwartung hängt so nicht an einer zweiten Fassung der Regel.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Composition } from '../../src/composition.ts';
import { call, startService } from '../support/service.ts';

interface QuickAdd { readonly tagIds: readonly string[]; readonly choices: readonly string[]; readonly statusId: string | null }
interface Column { readonly column: { readonly id: string }; readonly quickAdd: QuickAdd | null }

/** Namen statt Kennungen: `a`, `b`, `x` und `im` sind Tags (`im` liegt in `ordner`), `offen` ist der Standardstatus. */
interface Rule {
  readonly tags?: readonly string[];
  readonly without?: readonly string[];
  readonly all?: boolean;
  readonly status?: readonly string[];
  readonly completion?: 'open' | 'done';
  readonly exportState?: 'open' | 'exported';
}
interface Plan { readonly tags?: readonly string[]; readonly choices?: readonly string[]; readonly status?: string }

let service: Composition;
let ids: Record<string, string>;

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await call(service, method, path, body);
  expect(response.status, response.text).toBeLessThan(300);
  return (response.json as { data: T }).data;
}

const id = (name: string): string => {
  const found = ids[name];
  if (found === undefined) throw new Error(`fixture: ${name}`);
  return found;
};
const term = (name: string) =>
  name.startsWith('ordner') || name === 'leer' ? { kind: 'folder', folderId: id(name) } : { kind: 'tag', tagId: id(name) };

async function quickAddFor(rule: Rule): Promise<{ readonly columnId: string; readonly quickAdd: QuickAdd | null }> {
  const { id: columnId } = await send<{ id: string }>('POST', '/pools', {
    name: 'Spalte',
    placement: 'board',
    rule: (rule.tags ?? []).map(term),
    excludedTags: (rule.without ?? []).map(term),
    matchMode: rule.all === true ? 'all' : 'any',
    statusIds: (rule.status ?? []).map(id),
    completion: rule.completion ?? 'any',
    exportState: rule.exportState ?? 'any',
  });
  const { columns } = await send<{ columns: readonly Column[] }>('GET', '/board');
  const view = columns.find((entry) => entry.column.id === columnId);
  if (view === undefined) throw new Error('fixture: column missing');
  return { columnId, quickAdd: view.quickAdd };
}

/** Legt an wie die Oberfläche und fragt, ob das Todo in der Spalte steht. */
async function lands(columnId: string, tagIds: readonly string[], statusId: string | null): Promise<boolean> {
  const { todo } = await send<{ todo: { id: string } }>('POST', '/todos', { title: 'Neu', tagIds, statusId });
  const page = await send<{ items: readonly { id: string }[] }>('GET', `/pools/${columnId}/todos?includeCompleted=true`);
  return page.items.some((item) => item.id === todo.id);
}

async function expectPlan(rule: Rule, expected: Plan | null): Promise<void> {
  const { columnId, quickAdd } = await quickAddFor(rule);
  expect(quickAdd).toEqual(expected === null ? null : {
    tagIds: (expected.tags ?? []).map(id),
    choices: (expected.choices ?? []).map(id),
    statusId: expected.status === undefined ? null : id(expected.status),
  });
  if (quickAdd === null) return;
  const variants = quickAdd.choices.length === 0 ? [quickAdd.tagIds] : quickAdd.choices.map((choice) => [...quickAdd.tagIds, choice]);
  for (const tagIds of variants) expect(await lands(columnId, tagIds, quickAdd.statusId)).toBe(true);
}

beforeEach(async () => {
  service = await startService();
  ids = {};
  for (const name of ['a', 'b', 'x']) ids[name] = (await send<{ id: string }>('POST', '/tags', { name })).id;
  ids['ordner'] = (await send<{ id: string }>('POST', '/tag-folders', { name: 'Ordner' })).id;
  ids['leer'] = (await send<{ id: string }>('POST', '/tag-folders', { name: 'Leer' })).id;
  ids['im'] = (await send<{ id: string }>('POST', '/tags', { name: 'im', folderId: ids['ordner'] })).id;
  const statuses = await send<readonly { id: string; isDefault: boolean }[]>('GET', '/todo-statuses');
  ids['offen'] = statuses.find((status) => status.isDefault)?.id ?? '';
  for (const name of ['s', 't']) ids[name] = (await send<{ id: string }>('POST', '/todo-statuses', { name, position: 5 })).id;
});

afterEach(() => service.database?.close());

describe('quickAdd je Regelform', () => {
  it.each<[string, Rule, Plan | null]>([
    ['ein Tag', { tags: ['a'] }, { tags: ['a'] }],
    ['mehrere Tags, alle', { tags: ['a', 'b'], all: true }, { tags: ['a', 'b'] }],
    ['mehrere Tags, mindestens eines', { tags: ['a', 'b'] }, { choices: ['a', 'b'] }],
    ['ein Status', { status: ['s'] }, { status: 's' }],
    ['ein Status und ein Tag', { status: ['s'], tags: ['a'] }, { tags: ['a'], status: 's' }],
    ['Tag und Ausschluss', { tags: ['a'], without: ['x'] }, { tags: ['a'] }],
    ['Tag und „nur offene“', { tags: ['a'], completion: 'open' }, { tags: ['a'] }],
    ['Tag oder Ordner', { tags: ['a', 'ordner'] }, { tags: ['a'] }],
    ['Tag und Ordner, alle', { tags: ['a', 'ordner'], all: true }, null],
    ['nur Ordner', { tags: ['ordner'] }, null],
    ['Ordner und ein Status', { tags: ['ordner'], status: ['s'] }, null],
    ['Tag oder leerer Ordner', { tags: ['a', 'leer'] }, null],
    ['nur mehrere Status', { status: ['offen', 's'] }, null],
    ['nur Ausschlüsse', { without: ['x'] }, null],
    ['nur „nur offene“', { completion: 'open' }, null],
    ['nur Erledigte', { completion: 'done' }, null],
    ['nur Erledigte mit Tag', { completion: 'done', tags: ['a'] }, null],
    ['Exportstatus offen mit Tag', { exportState: 'open', tags: ['a'] }, null],
    ['Exportstatus exportiert mit Tag', { exportState: 'exported', tags: ['a'] }, null],
    ['leere Regel', {}, null],
    // S1: Pflichttag zugleich ausgeschlossen
    ['Pflichttag direkt ausgeschlossen', { tags: ['a'], without: ['a'] }, null],
    ['Pflichttag über Ordner ausgeschlossen', { tags: ['im'], without: ['ordner'] }, null],
    ['eines von allen Pflichttags ausgeschlossen', { tags: ['a', 'b'], all: true, without: ['b'] }, null],
    // S1: „mindestens eines“ bietet Ausgeschlossenes nicht an
    ['mindestens eines, eins von dreien ausgeschlossen', { tags: ['a', 'im', 'b'], without: ['ordner'] }, { choices: ['a', 'b'] }],
    ['mindestens eines, eins von zweien ausgeschlossen', { tags: ['a', 'b'], without: ['a'] }, { tags: ['b'] }],
    ['mindestens eines, alle ausgeschlossen', { tags: ['a', 'b'], without: ['a', 'b'] }, null],
    // S1: mehrere Status
    ['mehrere Status mit Standardstatus und Tag', { status: ['s', 'offen'], tags: ['a'] }, { tags: ['a'] }],
    ['mehrere Status ohne Standardstatus, mit Tag', { status: ['s', 't'], tags: ['a'] }, null],
  ])('%s', async (_name, rule, expected) => {
    await expectPlan(rule, expected);
  });
});

describe('quickAdd berücksichtigt die Standardtags', () => {
  it.each<[string, Rule, Plan | null]>([
    ['trifft den Ausschluss direkt', { tags: ['a'], without: ['im'] }, null],
    ['trifft den Ausschluss über einen Ordner', { tags: ['a'], without: ['ordner'] }, null],
    ['trifft den Ausschluss einer Statusspalte', { status: ['s'], without: ['im'] }, null],
    ['trifft keinen Ausschluss', { tags: ['a'], without: ['x'] }, { tags: ['a'] }],
    ['erfüllt den verlangten Ordner', { tags: ['a', 'ordner'], all: true }, { tags: ['a'] }],
  ])('%s', async (_name, rule, expected) => {
    await send('PUT', '/settings/default-tags', { tagIds: [id('im')] });
    await expectPlan(rule, expected);
  });
});

it('ein Vorschlag, den die Prüfung ablehnt, stünde auch wirklich nicht in der Spalte', async () => {
  await send('PUT', '/settings/default-tags', { tagIds: [id('x')] });
  const { columnId, quickAdd } = await quickAddFor({ tags: ['a'], without: ['x'] });
  expect(quickAdd).toBeNull();
  expect(await lands(columnId, [id('a')], null)).toBe(false);
});

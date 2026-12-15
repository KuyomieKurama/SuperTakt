/**
 * Takt — REQ-038 D1–D8, P1–P2: Ablage auf eine Kanban-Spalte und Prioritätsfarbe.
 *
 * Über `compose()` + `app.request()` (kein Port ersetzt), damit Routen, Dienst und
 * SQLite zusammen gemessen werden. Nur der Atomaritätsfall ersetzt einen Schreibschritt.
 */
import { describe, expect, it } from 'vitest';
import { PRIORITY_COLOR_KEYS, err, taktError } from '@takt/domain';
import type { PoolId, TodoId, Todo } from '@takt/domain';
import { dropTodoOnPool } from '../../src/features/todos/drop.ts';
import { call, startService } from '../support/service.ts';

type Service = Awaited<ReturnType<typeof startService>>;

interface Fixture {
  readonly service: Service;
  readonly folderId: string;
  readonly statusOpen: string;
  readonly statusDoing: string;
  readonly tagA: string;
  readonly tagB: string;
}

const dataOf = <T>(response: { json: unknown }): T => (response.json as { data: T }).data;

async function setup(): Promise<Fixture> {
  const service = await startService();
  const folder = await call(service, 'POST', '/tag-folders', { name: 'Ordner' });
  const folderId = dataOf<{ id: string }>(folder).id;
  const tag = async (name: string): Promise<string> => {
    const response = await call(service, 'POST', '/tags', { name, folderId });
    expect(response.status, response.text).toBe(201);
    return dataOf<{ id: string }>(response).id;
  };
  const statuses = dataOf<{ id: string }[]>(await call(service, 'GET', '/todo-statuses'));
  const doing = await call(service, 'POST', '/todo-statuses', { name: 'In Arbeit', color: '#2563eb', position: 9 });
  expect(doing.status, doing.text).toBe(201);
  return {
    service,
    folderId,
    statusOpen: statuses[0]!.id,
    statusDoing: dataOf<{ id: string }>(doing).id,
    tagA: await tag('Alpha'),
    tagB: await tag('Beta'),
  };
}

async function column(fixture: Fixture, body: Record<string, unknown>): Promise<string> {
  const response = await call(fixture.service, 'POST', '/pools', { placement: 'board', ...body });
  expect(response.status, response.text).toBe(201);
  return dataOf<{ id: string }>(response).id;
}

async function card(fixture: Fixture, body: Record<string, unknown> = {}): Promise<Todo> {
  const response = await call(fixture.service, 'POST', '/todos', { title: 'Karte', ...body });
  expect(response.status, response.text).toBe(201);
  return dataOf<{ todo: Todo }>(response).todo;
}

const load = async (fixture: Fixture, id: string): Promise<Todo> =>
  dataOf<{ todo: Todo }>(await call(fixture.service, 'GET', `/todos/${id}`)).todo;

const poolOf = async (fixture: Fixture, id: string): Promise<{ dropAction: unknown }> => {
  const pools = dataOf<{ id: string; dropAction: unknown }[]>(await call(fixture.service, 'GET', '/pools?placement=all'));
  const found = pools.find((pool) => pool.id === id);
  if (found === undefined) throw new Error('Pool nicht gefunden');
  return found;
};

interface DropData {
  todo: Todo;
  undoToken: string | null;
  changed: boolean;
  changes: { status: { from: string; to: string } | null; addedTagIds: string[]; removedTagIds: string[]; done: string | null };
  poolMovement: { appears: string[]; enters: string[]; leaves: string[] } | null;
}

describe('D1/D4 — Ablage-Aktion speichern und Ablage ausführen', () => {
  it('eine Spalte ohne Ablage-Aktion ist kein Ablageziel; nichts wird geändert', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, { name: 'Ohne', requiredTags: [] });
      const todo = await card(fixture);
      const pool = await poolOf(fixture, target);
      expect(pool.dropAction).toEqual({ statusId: null, addTagIds: [], removeTagIds: [], completion: 'keep' });

      const response = await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target });
      expect(response.status, response.text).toBe(422);
      expect((await load(fixture, todo.id)).updatedAt).toBe(todo.updatedAt);
    } finally {
      fixture.service.database?.close();
    }
  });

  it('setzt Status, fügt Tags hinzu, entfernt Tags und liefert die tatsächliche Bewegung', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, {
        name: 'In Arbeit',
        statusIds: [fixture.statusDoing],
        dropAction: { statusId: fixture.statusDoing, addTagIds: [fixture.tagA], removeTagIds: [fixture.tagB] },
      });
      const todo = await card(fixture, { tagIds: [fixture.tagB] });

      const response = await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target });
      expect(response.status, response.text).toBe(200);
      const result = dataOf<DropData>(response);
      expect(result.changed).toBe(true);
      expect(result.todo.statusId).toBe(fixture.statusDoing);
      expect(result.todo.tagIds).toEqual([fixture.tagA]);
      expect(result.changes).toEqual({
        status: { from: todo.statusId, to: fixture.statusDoing },
        addedTagIds: [fixture.tagA],
        removedTagIds: [fixture.tagB],
        done: null,
      });
      expect(result.poolMovement).not.toBeNull();
      expect(await load(fixture, todo.id)).toMatchObject({ statusId: fixture.statusDoing, tagIds: [fixture.tagA] });
    } finally {
      fixture.service.database?.close();
    }
  });

  it('Erledigt setzen und aufheben läuft über denselben Weg wie die Erledigt-Route', async () => {
    const fixture = await setup();
    try {
      const doneColumn = await column(fixture, { name: 'Fertig', completion: 'done', dropAction: { completion: 'set' } });
      const openColumn = await column(fixture, { name: 'Offen', completion: 'open', dropAction: { completion: 'clear' } });
      const todo = await card(fixture);

      const toDone = dataOf<DropData>(await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: doneColumn }));
      expect(toDone.todo.completedAt).not.toBeNull();
      expect(toDone.changes.done).toBe('set');
      expect(toDone.poolMovement?.enters).toContain('Fertig');
      expect(toDone.poolMovement?.leaves).toContain('Offen');

      const back = dataOf<DropData>(await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: openColumn }));
      expect(back.todo.completedAt).toBeNull();
      expect(back.changes.done).toBe('clear');
    } finally {
      fixture.service.database?.close();
    }
  });

  it('lehnt ab, wenn die Karte danach die Regel nicht erfüllt: nichts geändert, Grund benannt', async () => {
    const fixture = await setup();
    try {
      // Regel verlangt Alpha; die Aktion setzt nur den Status.
      const target = await column(fixture, {
        name: 'Nur Alpha',
        matchMode: 'all',
        requiredTags: [{ kind: 'tag', tagId: fixture.tagA }],
        dropAction: { statusId: fixture.statusDoing },
      });
      const todo = await card(fixture, { tagIds: [fixture.tagB] });

      const response = await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target });
      expect(response.status, response.text).toBe(409);
      const error = (response.json as { error: { code: string; message: string; details: { code: string; name?: string }[] } }).error;
      expect(error.code).toBe('conflict');
      expect(error.details).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'missingAllTags', name: 'Alpha' })]));
      expect(error.message).toContain('Es wurde nichts geändert.');

      const after = await load(fixture, todo.id);
      expect(after.statusId).toBe(todo.statusId);
      expect(after.tagIds).toEqual([fixture.tagB]);
      expect(after.updatedAt).toBe(todo.updatedAt);
    } finally {
      fixture.service.database?.close();
    }
  });

  it('eine Karte, die der Aktion schon entspricht, bleibt unberührt (changed false)', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, {
        name: 'Alpha',
        requiredTags: [{ kind: 'tag', tagId: fixture.tagA }],
        dropAction: { addTagIds: [fixture.tagA] },
      });
      const todo = await card(fixture, { tagIds: [fixture.tagA] });
      const result = dataOf<DropData>(await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target }));
      expect(result.changed).toBe(false);
      expect(result.poolMovement).toBeNull();
      expect(result.todo.updatedAt).toBe(todo.updatedAt);
    } finally {
      fixture.service.database?.close();
    }
  });

  it('ein Widerspruch (dasselbe Tag hinzufügen und entfernen) wird nicht gespeichert', async () => {
    const fixture = await setup();
    try {
      const response = await call(fixture.service, 'POST', '/pools', {
        name: 'Widerspruch',
        placement: 'board',
        dropAction: { addTagIds: [fixture.tagA], removeTagIds: [fixture.tagA] },
      });
      expect(response.status, response.text).toBe(422);
    } finally {
      fixture.service.database?.close();
    }
  });

  it('eine Pool-Regel (nicht Spalte) mit Aktion ist kein Ablageziel', async () => {
    const fixture = await setup();
    try {
      const pool = await call(fixture.service, 'POST', '/pools', {
        name: 'Nur Pool',
        placement: 'pool',
        dropAction: { completion: 'set' },
      });
      const id = dataOf<{ id: string }>(pool).id;
      const todo = await card(fixture);
      const response = await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: id });
      expect(response.status, response.text).toBe(422);
    } finally {
      fixture.service.database?.close();
    }
  });
});

describe('D4 — alles oder nichts', () => {
  it('scheitert ein Schreibschritt nach dem ersten, ist auch der erste zurückgenommen', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, {
        name: 'Fertig und Alpha',
        completion: 'done',
        dropAction: { statusId: fixture.statusDoing, addTagIds: [fixture.tagA], completion: 'set' },
      });
      const todo = await card(fixture);

      const base = fixture.service.context;
      if (base === null) throw new Error('kein Kontext');
      const real = base.transactions;
      const failing = {
        ...base,
        transactions: {
          ...real,
          inTransaction: <T>(work: (unit: never) => Promise<T>): Promise<T> =>
            real.inTransaction((unit) =>
              work({
                ...unit,
                todos: {
                  ...unit.todos,
                  update: unit.todos.update.bind(unit.todos),
                  markDone: () => Promise.resolve(err(taktError('storage_error', 'Schreiben gescheitert.'))),
                },
              } as never),
            ),
        },
      };
      const result = await dropTodoOnPool(failing as never, todo.id as TodoId, target as PoolId);
      expect(result.ok).toBe(false);

      const after = await load(fixture, todo.id);
      expect(after.statusId).toBe(todo.statusId);
      expect(after.tagIds).toEqual([]);
      expect(after.completedAt).toBeNull();
    } finally {
      fixture.service.database?.close();
    }
  });
});

describe('D5 — Rückgängig in einem Schritt', () => {
  it('setzt Status, Tags und Erledigt atomar aus dem Server-Snapshot zurück', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, {
        name: 'Alles',
        statusIds: [fixture.statusDoing],
        dropAction: { statusId: fixture.statusDoing, addTagIds: [fixture.tagA], removeTagIds: [fixture.tagB], completion: 'set' },
      });
      const todo = await card(fixture, { tagIds: [fixture.tagB] });
      const dropped = dataOf<DropData>(await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target }));
      expect(dropped.undoToken).not.toBeNull();

      const undo = await call(fixture.service, 'POST', `/todos/${todo.id}/drop/undo`, { undoToken: dropped.undoToken });
      expect(undo.status, undo.text).toBe(200);
      const after = await load(fixture, todo.id);
      expect(after.statusId).toBe(todo.statusId);
      expect([...after.tagIds].sort()).toEqual([fixture.tagB]);
      expect(after.completedAt).toBeNull();
    } finally {
      fixture.service.database?.close();
    }
  });

  it('stellt den ursprünglichen Erledigtzeitpunkt nach „Erledigt aufheben“ exakt wieder her', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, { name: 'Offen', completion: 'open', dropAction: { completion: 'clear' } });
      const todo = await card(fixture);
      expect((await call(fixture.service, 'PUT', `/todos/${todo.id}/done`, {})).status).toBe(200);
      const before = (await load(fixture, todo.id)).completedAt;
      expect(before).not.toBeNull();
      const dropped = dataOf<DropData>(await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target }));
      expect(dropped.todo.completedAt).toBeNull();

      const undo = await call(fixture.service, 'POST', `/todos/${todo.id}/drop/undo`, { undoToken: dropped.undoToken });
      expect(undo.status, undo.text).toBe(200);
      expect((await load(fixture, todo.id)).completedAt).toBe(before);
    } finally {
      fixture.service.database?.close();
    }
  });

  it('lehnt einen manipulierten clientseitigen Vorherwert ab, ohne den Server-Snapshot zu verändern', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, { name: 'Offen', completion: 'open', dropAction: { completion: 'clear' } });
      const todo = await card(fixture);
      await call(fixture.service, 'PUT', `/todos/${todo.id}/done`, {});
      const before = (await load(fixture, todo.id)).completedAt;
      const dropped = dataOf<DropData>(await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target }));

      const manipulated = await call(fixture.service, 'POST', `/todos/${todo.id}/drop/undo`, {
        undoToken: dropped.undoToken,
        completedAtBefore: '2000-01-01T00:00:00Z',
      });
      expect(manipulated.status, manipulated.text).toBe(422);
      expect((await load(fixture, todo.id)).completedAt).toBeNull();

      expect((await call(fixture.service, 'POST', `/todos/${todo.id}/drop/undo`, { undoToken: dropped.undoToken })).status).toBe(200);
      expect((await load(fixture, todo.id)).completedAt).toBe(before);
    } finally {
      fixture.service.database?.close();
    }
  });

  it('hat sich die Karte inzwischen geändert, wird nichts zurückgesetzt', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, { name: 'Doing', statusIds: [fixture.statusDoing], dropAction: { statusId: fixture.statusDoing } });
      const todo = await card(fixture);
      const dropped = dataOf<DropData>(await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target }));
      await call(fixture.service, 'PATCH', `/todos/${todo.id}`, { title: 'Umbenannt' });

      const undo = await call(fixture.service, 'POST', `/todos/${todo.id}/drop/undo`, { undoToken: dropped.undoToken });
      expect(undo.status, undo.text).toBe(409);
      expect((await load(fixture, todo.id)).statusId).toBe(fixture.statusDoing);
    } finally {
      fixture.service.database?.close();
    }
  });

  it('ein erfolgreiches Undo-Token ist nur einmal wirksam', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, { name: 'Doing', statusIds: [fixture.statusDoing], dropAction: { statusId: fixture.statusDoing } });
      const todo = await card(fixture);
      const dropped = dataOf<DropData>(await call(fixture.service, 'POST', `/todos/${todo.id}/drop`, { poolId: target }));
      expect((await call(fixture.service, 'POST', `/todos/${todo.id}/drop/undo`, { undoToken: dropped.undoToken })).status).toBe(200);
      const second = await call(fixture.service, 'POST', `/todos/${todo.id}/drop/undo`, { undoToken: dropped.undoToken });
      expect(second.status, second.text).toBe(409);
      expect((await load(fixture, todo.id)).statusId).toBe(todo.statusId);
    } finally {
      fixture.service.database?.close();
    }
  });
});

describe('D8 — Befunde, nie Sperre', () => {
  it('meldet eine Aktion, die ihre eigene Regel nie erfüllen kann, und speichert sie trotzdem', async () => {
    const fixture = await setup();
    try {
      const response = await call(fixture.service, 'POST', '/pools', {
        name: 'Unerfüllbar',
        placement: 'board',
        requiredTags: [{ kind: 'tag', tagId: fixture.tagA }],
        completion: 'open',
        dropAction: { completion: 'set', addTagIds: [fixture.tagB] },
        excludedTags: [{ kind: 'tag', tagId: fixture.tagB }],
      });
      expect(response.status, response.text).toBe(201);
      const faults = dataOf<{ dropFaults: { code: string }[] }>(response).dropFaults.map((fault) => fault.code);
      expect(faults).toEqual(
        expect.arrayContaining(['requiredTagNotSet', 'excludedTagAdded', 'completionContradiction']),
      );
    } finally {
      fixture.service.database?.close();
    }
  });
});

describe('Löschsperren: Tag und Status der Ablage-Aktion', () => {
  it('ein Tag und ein Status, die eine Ablage-Aktion nennt, lassen sich nicht löschen', async () => {
    const fixture = await setup();
    try {
      await column(fixture, {
        name: 'Mit Aktion',
        dropAction: { statusId: fixture.statusDoing, addTagIds: [fixture.tagA], removeTagIds: [fixture.tagB] },
      });
      const tag = await call(fixture.service, 'DELETE', `/tags/${fixture.tagA}`);
      expect(tag.status, tag.text).toBe(409);
      const removedTag = await call(fixture.service, 'DELETE', `/tags/${fixture.tagB}`);
      expect(removedTag.status, removedTag.text).toBe(409);
      const status = await call(fixture.service, 'DELETE', `/todo-statuses/${fixture.statusDoing}`);
      expect(status.status, status.text).toBe(409);
    } finally {
      fixture.service.database?.close();
    }
  });
});

describe('P1/P2 — Prioritätsfarbe', () => {
  const palette = new Set<string>(PRIORITY_COLOR_KEYS);

  it('ohne Wahl vergibt der Dienst eine Farbe der Palette, speichert sie und gibt sie stabil zurück', async () => {
    const service = await startService();
    try {
      const created = await call(service, 'POST', '/priorities', { name: 'Hoch', weight: 10 });
      expect(created.status, created.text).toBe(201);
      const color = dataOf<{ id: string; color: string }>(created);
      expect(palette.has(color.color)).toBe(true);
      const listed = dataOf<{ id: string; color: string }[]>(await call(service, 'GET', '/priorities'));
      expect(listed.find((entry) => entry.id === color.id)?.color).toBe(color.color);
    } finally {
      service.database?.close();
    }
  });

  it('die ersten Prioritäten bekommen verschiedene Farben, solange die Palette reicht', async () => {
    const service = await startService();
    try {
      const colors: string[] = [];
      for (let index = 0; index < PRIORITY_COLOR_KEYS.length; index += 1) {
        const response = await call(service, 'POST', '/priorities', { name: `P${String(index)}`, weight: index });
        colors.push(dataOf<{ color: string }>(response).color);
      }
      expect(new Set(colors).size).toBe(PRIORITY_COLOR_KEYS.length);
    } finally {
      service.database?.close();
    }
  });

  it('eine gewählte Farbe wird gespeichert, Ändern ohne Farbe lässt sie, Ändern mit Farbe setzt sie', async () => {
    const service = await startService();
    try {
      const created = dataOf<{ id: string; color: string }>(
        await call(service, 'POST', '/priorities', { name: 'Gewählt', weight: 1, color: 'magenta' }),
      );
      expect(created.color).toBe('magenta');
      const renamed = dataOf<{ color: string }>(
        await call(service, 'PUT', `/priorities/${created.id}`, { name: 'Umbenannt', weight: 2 }),
      );
      expect(renamed.color).toBe('magenta');
      const recolored = dataOf<{ color: string }>(
        await call(service, 'PUT', `/priorities/${created.id}`, { name: 'Umbenannt', weight: 2, color: 'teal' }),
      );
      expect(recolored.color).toBe('teal');
    } finally {
      service.database?.close();
    }
  });

  it('eine Farbe außerhalb der Palette wird abgewiesen', async () => {
    const service = await startService();
    try {
      for (const color of ['#ff0000', 'pink', '', 3]) {
        const response = await call(service, 'POST', '/priorities', { name: 'X', weight: 1, color });
        expect(response.status, response.text).toBe(422);
      }
    } finally {
      service.database?.close();
    }
  });
});

describe('Archiv Fassung 14', () => {
  it('Ablage-Aktion und Prioritätsfarbe überstehen Export und Import', async () => {
    const fixture = await setup();
    try {
      const target = await column(fixture, {
        name: 'Archiviert',
        dropAction: { statusId: fixture.statusDoing, addTagIds: [fixture.tagA], removeTagIds: [fixture.tagB], completion: 'set' },
      });
      const priority = dataOf<{ id: string }>(
        await call(fixture.service, 'POST', '/priorities', { name: 'Farbig', weight: 5, color: 'ochre' }),
      );
      const database = fixture.service.database!;
      await database.transactions.inTransaction(async (unit) => {
        const archive = await unit.dataArchive.readAll();
        await unit.dataArchive.replaceAll(archive);
      });
      const pool = await poolOf(fixture, target);
      expect(pool.dropAction).toEqual({
        statusId: fixture.statusDoing,
        addTagIds: [fixture.tagA],
        removeTagIds: [fixture.tagB],
        completion: 'set',
      });
      const priorities = dataOf<{ id: string; color: string }[]>(await call(fixture.service, 'GET', '/priorities'));
      expect(priorities.find((entry) => entry.id === priority.id)?.color).toBe('ochre');
    } finally {
      fixture.service.database?.close();
    }
  });
});

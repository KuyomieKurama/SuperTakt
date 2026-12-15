/**
 * Takt — REQ-038: reine Fachlogik der Ablage-Aktion (D1, D4, D8).
 */
import { describe, expect, it } from 'vitest';
import {
  NO_DROP_ACTION,
  deriveDrop,
  explainPoolMismatch,
  findDropFaults,
  isDropTarget,
  normalizeDropAction,
  type DropRule,
  type PoolDropAction,
  type StatusId,
  type TagId,
  type Timestamp,
} from '../src/index.ts';

const tag = (name: string): TagId => name as TagId;
const status = (name: string): StatusId => name as StatusId;
const action = (overrides: Partial<PoolDropAction>): PoolDropAction => ({ ...NO_DROP_ACTION, ...overrides });
const doneAt = '2026-12-10T10:00:00Z' as Timestamp;

describe('isDropTarget (D1)', () => {
  it('ohne jede Wirkung ist die Spalte kein Ablageziel', () => {
    expect(isDropTarget(NO_DROP_ACTION)).toBe(false);
  });

  it.each([
    ['Status', action({ statusId: status('s') })],
    ['Tag hinzufügen', action({ addTagIds: [tag('a')] })],
    ['Tag entfernen', action({ removeTagIds: [tag('a')] })],
    ['Erledigt setzen', action({ completion: 'set' })],
    ['Erledigt aufheben', action({ completion: 'clear' })],
  ])('%s allein macht sie zum Ablageziel', (_name, value) => {
    expect(isDropTarget(value)).toBe(true);
  });
});

describe('normalizeDropAction', () => {
  it('entfernt Doppelte und behält die Reihenfolge der ersten Nennung', () => {
    const { action: normalized } = normalizeDropAction({ addTagIds: [tag('b'), tag('a'), tag('b')] });
    expect(normalized.addTagIds).toEqual([tag('b'), tag('a')]);
    expect(normalized.completion).toBe('keep');
    expect(normalized.statusId).toBeNull();
  });

  it('meldet dasselbe Tag unter hinzufügen und entfernen als Widerspruch', () => {
    const result = normalizeDropAction({ addTagIds: [tag('a'), tag('b')], removeTagIds: [tag('b')] });
    expect(result.conflictingTagIds).toEqual([tag('b')]);
  });
});

describe('deriveDrop (D4, D6)', () => {
  const state = { statusId: status('open'), tagIds: [tag('a'), tag('b')], completedAt: null };

  it('leitet nur tatsächliche Änderungen ab', () => {
    const outcome = deriveDrop(
      state,
      action({ statusId: status('open'), addTagIds: [tag('a'), tag('c')], removeTagIds: [tag('b'), tag('x')] }),
    );
    expect(outcome.changes).toEqual({ status: null, addedTagIds: [tag('c')], removedTagIds: [tag('b')], done: null });
    expect(outcome.tagIds).toEqual([tag('a'), tag('c')]);
    expect(outcome.statusId).toBe(status('open'));
    expect(outcome.isNoop).toBe(false);
  });

  it('eine Karte, die der Aktion schon entspricht, ändert nichts', () => {
    expect(deriveDrop(state, action({ addTagIds: [tag('a')], removeTagIds: [tag('z')], statusId: status('open') })).isNoop).toBe(true);
  });

  it('Erledigt: setzen nur bei offener, aufheben nur bei erledigter Karte', () => {
    expect(deriveDrop(state, action({ completion: 'set' })).changes.done).toBe('set');
    expect(deriveDrop(state, action({ completion: 'clear' })).changes.done).toBeNull();
    const finished = { ...state, completedAt: doneAt };
    expect(deriveDrop(finished, action({ completion: 'set' })).changes.done).toBeNull();
    expect(deriveDrop(finished, action({ completion: 'clear' })).changes.done).toBe('clear');
    expect(deriveDrop(finished, action({ completion: 'clear' })).doneAfter).toBe(false);
    expect(deriveDrop(state, action({ completion: 'set' })).doneAfter).toBe(true);
  });

  it('der Status ändert sich nur, wenn er sich unterscheidet, und trägt von und nach', () => {
    expect(deriveDrop(state, action({ statusId: status('doing') })).changes.status).toEqual({
      from: status('open'),
      to: status('doing'),
    });
  });
});

describe('explainPoolMismatch (D4)', () => {
  const rule = (overrides: Partial<DropRule>): DropRule => ({
    ruleTagIds: [],
    matchMode: 'any',
    excludedTagIds: [],
    statusIds: [],
    completion: 'any',
    exportState: 'any',
    ...overrides,
  });
  const card = { tagIds: [] as TagId[], statusId: status('open'), done: false, hasOpenEntries: false, hasExportedEntries: false };

  it('eine erfüllte Regel hat keinen Befund', () => {
    expect(explainPoolMismatch(rule({}), card)).toEqual([]);
  });

  it('nennt fehlende Tags je Modus', () => {
    expect(explainPoolMismatch(rule({ ruleTagIds: [tag('a'), tag('b')], matchMode: 'all' }), { ...card, tagIds: [tag('a')] })).toEqual([
      { kind: 'missingAllTags', tagIds: [tag('b')] },
    ]);
    expect(explainPoolMismatch(rule({ ruleTagIds: [tag('a'), tag('b')] }), card)).toEqual([
      { kind: 'missingAnyTag', tagIds: [tag('a'), tag('b')] },
    ]);
  });

  it('nennt ausgeschlossene Tags, Status, Erledigt und Export', () => {
    const mismatches = explainPoolMismatch(
      rule({
        excludedTagIds: [tag('x')],
        statusIds: [status('doing')],
        completion: 'done',
        exportState: 'exported',
      }),
      { ...card, tagIds: [tag('x')] },
    );
    expect(mismatches.map((entry) => entry.kind)).toEqual(['excludedTag', 'status', 'onlyDone', 'export']);
    expect(explainPoolMismatch(rule({ completion: 'open' }), { ...card, done: true }).map((entry) => entry.kind)).toEqual(['onlyOpen']);
    expect(explainPoolMismatch(rule({ exportState: 'open' }), card)).toEqual([{ kind: 'export', wants: 'open' }]);
  });
});

describe('findDropFaults (D8)', () => {
  const rule = (overrides: Partial<DropRule>): DropRule => ({
    ruleTagIds: [],
    matchMode: 'any',
    excludedTagIds: [],
    statusIds: [],
    completion: 'any',
    exportState: 'any',
    ...overrides,
  });

  it('eine Spalte ohne Wirkung hat keinen Befund', () => {
    expect(findDropFaults(rule({ ruleTagIds: [tag('a')] }), NO_DROP_ACTION)).toEqual([]);
  });

  it('verlangtes Tag, das die Aktion nicht setzt', () => {
    expect(findDropFaults(rule({ ruleTagIds: [tag('a')], matchMode: 'all' }), action({ completion: 'set' }))).toEqual([
      { code: 'requiredTagNotSet', tagIds: [tag('a')], mode: 'all' },
    ]);
    expect(findDropFaults(rule({ ruleTagIds: [tag('a'), tag('b')] }), action({ addTagIds: [tag('b')] }))).toEqual([]);
  });

  it('Status, den die Regel nicht zulässt', () => {
    expect(findDropFaults(rule({ statusIds: [status('a')] }), action({ statusId: status('b') }))).toEqual([
      { code: 'statusExcluded', statusId: status('b') },
    ]);
  });

  it('hinzugefügtes Tag, das die Regel ausschließt', () => {
    expect(findDropFaults(rule({ excludedTagIds: [tag('x')] }), action({ addTagIds: [tag('x')] }))).toEqual([
      { code: 'excludedTagAdded', tagIds: [tag('x')] },
    ]);
  });

  it('Erledigt gegen die Regel', () => {
    expect(findDropFaults(rule({ completion: 'open' }), action({ completion: 'set' }))).toEqual([
      { code: 'completionContradiction', wants: 'open' },
    ]);
    expect(findDropFaults(rule({ completion: 'done' }), action({ completion: 'clear' }))).toEqual([
      { code: 'completionContradiction', wants: 'done' },
    ]);
    expect(findDropFaults(rule({ completion: 'done' }), action({ completion: 'set' }))).toEqual([]);
  });
});

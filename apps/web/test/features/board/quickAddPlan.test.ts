/** REQ-062 K5 (A-27.16): jede Form einer Spaltenregel und was die Schnelleingabe daraus ableitet. */
import { describe, expect, it } from 'vitest';
import type { Pool } from '../../../src/api/types';
import { quickAddPlan, type QuickAddPlan } from '../../../src/features/board/quickAddPlan';

type Rule = Partial<Pick<Pool, 'requiredTags' | 'excludedTags' | 'matchMode' | 'statusIds' | 'completion' | 'exportState'>> & {
  readonly matchesNothing?: boolean;
};

const tag = (tagId: string) => ({ kind: 'tag', tagId }) as const;
const folder = { kind: 'folder', folderId: 'f' } as const;

function planOf({ matchesNothing = false, ...rule }: Rule): QuickAddPlan | null {
  const column = {
    requiredTags: [], excludedTags: [], matchMode: 'any', statusIds: [], completion: 'any', exportState: 'any',
    ...rule,
    resolved: { matchesNothing },
  };
  return quickAddPlan(column as unknown as Pool);
}

const plan = (tagIds: string[], choices: string[], statusId: string | null) => ({ tagIds, choices, statusId });

describe('quickAddPlan', () => {
  it.each<[string, Rule, QuickAddPlan | null]>([
    ['ein Tag', { requiredTags: [tag('a')] }, plan(['a'], [], null)],
    ['mehrere Tags, alle', { requiredTags: [tag('a'), tag('b')], matchMode: 'all' }, plan(['a', 'b'], [], null)],
    ['mehrere Tags, mindestens eines', { requiredTags: [tag('a'), tag('b')] }, plan([], ['a', 'b'], null)],
    ['ein Status', { statusIds: ['s'] }, plan([], [], 's')],
    ['ein Status und ein Tag', { statusIds: ['s'], requiredTags: [tag('a')] }, plan(['a'], [], 's')],
    ['mehrere Status und ein Tag', { statusIds: ['s', 't'], requiredTags: [tag('a')] }, plan(['a'], [], null)],
    ['Tag und Ausschluss', { requiredTags: [tag('a')], excludedTags: [tag('x')] }, plan(['a'], [], null)],
    ['Tag und „nur offene“', { requiredTags: [tag('a')], completion: 'open' }, plan(['a'], [], null)],
    ['Tag oder Ordner', { requiredTags: [tag('a'), folder] }, plan(['a'], [], null)],
    ['Tag und Ordner, alle', { requiredTags: [tag('a'), folder], matchMode: 'all' }, null],
    ['nur Ordner', { requiredTags: [folder] }, null],
    ['Ordner und ein Status', { requiredTags: [folder], statusIds: ['s'] }, null],
    ['nur mehrere Status', { statusIds: ['s', 't'] }, null],
    ['nur Ausschlüsse', { excludedTags: [tag('x')] }, null],
    ['nur „nur offene“', { completion: 'open' }, null],
    ['nur Erledigte', { completion: 'done' }, null],
    ['nur Erledigte mit Tag', { completion: 'done', requiredTags: [tag('a')] }, null],
    ['Exportstatus offen mit Tag', { exportState: 'open', requiredTags: [tag('a')] }, null],
    ['Exportstatus exportiert mit Tag', { exportState: 'exported', requiredTags: [tag('a')] }, null],
    ['leere Regel', { matchesNothing: true }, null],
    ['wirkungslose Regel mit Tag', { matchesNothing: true, requiredTags: [tag('a')] }, null],
  ])('%s', (_name, rule, expected) => {
    expect(planOf(rule)).toEqual(expected);
  });
});

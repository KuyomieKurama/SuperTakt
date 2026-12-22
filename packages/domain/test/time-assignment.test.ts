/** REQ-041 / A-6.10, Z5: Aufteilen ergibt exakt die erfasste Dauer, lückenlos und ohne Überlappung. */
import { describe, expect, it } from 'vitest';
import { planTimeAssignment, type AssignmentPart, type Timestamp, type TodoId } from '../src/index.ts';

const START = '2026-12-10T08:00:00Z' as Timestamp;
const END = '2026-12-10T09:00:00Z' as Timestamp;
const part = (todo: string, seconds: number, note = ''): AssignmentPart => ({ todoId: todo as TodoId, seconds, note });

describe('planTimeAssignment', () => {
  it('gives one part the whole span', () => {
    const result = planTimeAssignment(START, END, [part('a', 3600, 'Leistung')]);
    expect(result).toEqual({ ok: true, value: [{ todoId: 'a', seconds: 3600, note: 'Leistung', startedAt: START, endedAt: END }] });
  });

  it('chains the parts without a gap or an overlap and ends exactly at the end', () => {
    const result = planTimeAssignment(START, END, [part('a', 1000), part('b', 1700), part('c', 900)]);
    if (!result.ok) throw new Error('expected ok');
    expect(result.value.map((p) => [p.startedAt, p.endedAt])).toEqual([
      ['2026-12-10T08:00:00Z', '2026-12-10T08:16:40Z'],
      ['2026-12-10T08:16:40Z', '2026-12-10T08:45:00Z'],
      ['2026-12-10T08:45:00Z', '2026-12-10T09:00:00Z'],
    ]);
    expect(result.value.reduce((sum, p) => sum + p.seconds, 0)).toBe(3600);
  });

  it('refuses a sum that is one second off, in either direction, and names the difference', () => {
    const few = planTimeAssignment(START, END, [part('a', 3599)]);
    const many = planTimeAssignment(START, END, [part('a', 1800), part('b', 1801)]);
    expect(few.ok || few.error.details?.[0]).toMatchObject({ field: 'parts', code: 'duration_mismatch' });
    expect(few.ok || few.error.details?.[0]?.message).toContain('1 Sekunden zu wenig');
    expect(many.ok || many.error.details?.[0]?.message).toContain('1 Sekunden zu viel');
  });

  it.each([0, -5, 1.5, Number.NaN])('refuses a part of %s seconds', (seconds) => {
    const result = planTimeAssignment(START, END, [part('a', seconds), part('b', 3600 - (Number.isFinite(seconds) ? seconds : 0))]);
    expect(result.ok).toBe(false);
  });

  it('refuses no parts, too many parts and a span without duration', () => {
    expect(planTimeAssignment(START, END, []).ok).toBe(false);
    expect(planTimeAssignment(START, END, Array.from({ length: 51 }, (_, i) => part(`t${i}`, 1))).ok).toBe(false);
    expect(planTimeAssignment(START, START, [part('a', 1)]).ok).toBe(false);
  });

  it('refuses a part over 24 hours', () => {
    const end = '2026-12-12T08:00:00Z' as Timestamp;
    const result = planTimeAssignment(START, end, [part('a', 48 * 3600)]);
    expect(result.ok || result.error.code).toBe('time_entry_too_long');
  });
});

import { describe, expect, it } from 'vitest';

import { backupFileName, isBackupTempName, localDay, parseBackupName, selectBackupsToKeep, type BackupEntry } from '../../src/features/backup/retention.ts';

const BERLIN = 'Europe/Berlin';
const entry = (iso: string): BackupEntry => ({ at: new Date(iso), name: backupFileName(new Date(iso)) });
const kept = (entries: BackupEntry[], policy: { daily: number; weekly: number; monthly: number }, zone = BERLIN): string[] =>
  entries.filter((e) => selectBackupsToKeep(entries, policy, zone).has(e.name)).map((e) => e.name);

describe('Namen der Sicherungen (REQ-028 A3)', () => {
  it('sind eindeutig, sortierbar und kehren in den Zeitpunkt zurück', () => {
    const a = backupFileName(new Date('2026-12-06T21:30:15.999Z'));
    const b = backupFileName(new Date('2026-12-06T21:30:16Z'));
    expect(a).toBe('SuperTakt-Sicherung-20261206T213015Z.json');
    expect([b, a].sort()).toEqual([a, b]);
    expect(parseBackupName(a)?.toISOString()).toBe('2026-12-06T21:30:15.000Z');
  });

  it.each([
    'notizen.txt',
    'SuperTakt-Sicherung-20261340T000000Z.json',
    'SuperTakt-Sicherung-20261206T213015Z.json.tmp',
    'supertakt-sicherung-20261206T213015Z.json',
    '../SuperTakt-Sicherung-20261206T213015Z.json',
    'SuperTakt-Sicherung-20261206T213015Z.json ',
  ])('„%s“ ist nicht von SuperTakt', (name) => {
    expect(parseBackupName(name)).toBeNull();
  });

  it('erkennt nur die eigene unfertige Datei', () => {
    expect(isBackupTempName('SuperTakt-Sicherung-20261206T213015Z.json.tmp')).toBe(true);
    expect(isBackupTempName('bericht.tmp')).toBe(false);
  });
});

describe('Aufbewahrung (REQ-028 A5)', () => {
  it('behält je Tag die jüngste und zählt nur Tage mit Sicherungen', () => {
    const entries = [
      entry('2026-12-06T08:00:00Z'),
      entry('2026-12-06T20:00:00Z'),
      entry('2026-12-01T10:00:00Z'),
      entry('2026-11-20T10:00:00Z'),
    ];
    expect(kept(entries, { daily: 2, weekly: 0, monthly: 0 })).toEqual([
      entry('2026-12-06T20:00:00Z').name,
      entry('2026-12-01T10:00:00Z').name,
    ]);
  });

  it('die jüngste bleibt, auch wenn die Einstellung nichts mehr zulässt', () => {
    const entries = [entry('2026-12-06T20:00:00Z'), entry('2026-12-05T20:00:00Z')];
    expect(kept(entries, { daily: 1, weekly: 0, monthly: 0 })).toEqual([entry('2026-12-06T20:00:00Z').name]);
    expect(selectBackupsToKeep([], { daily: 7, weekly: 4, monthly: 12 }, BERLIN).size).toBe(0);
  });

  it('Monatsgrenze: je Monat die jüngste, Monate zählen unabhängig von Tagen und Wochen', () => {
    const entries = [
      entry('2026-03-02T10:00:00Z'),
      entry('2026-02-28T10:00:00Z'),
      entry('2026-02-03T10:00:00Z'),
      entry('2026-01-31T23:30:00Z'), // in Berlin schon der 1. Februar
      entry('2026-01-15T10:00:00Z'),
    ];
    expect(kept(entries, { daily: 1, weekly: 0, monthly: 3 })).toEqual([
      entry('2026-03-02T10:00:00Z').name,
      entry('2026-02-28T10:00:00Z').name,
      entry('2026-01-15T10:00:00Z').name,
    ]);
  });

  it('Jahreswechsel: Die Kalenderwoche gehört dem Jahr ihres Donnerstags', () => {
    // 2026-12-31 (Do) und 2027-01-01 (Fr) liegen beide in der Woche 2026-W53.
    const entries = [entry('2027-01-01T10:00:00Z'), entry('2026-12-31T10:00:00Z'), entry('2026-12-24T10:00:00Z')];
    expect(kept(entries, { daily: 1, weekly: 2, monthly: 0 })).toEqual([
      entry('2027-01-01T10:00:00Z').name,
      entry('2026-12-24T10:00:00Z').name,
    ]);
  });

  it('Zeitumstellung: Ein Tag mit 25 Stunden bleibt ein Tag', () => {
    // 2026-10-25: Ende der Sommerzeit in Berlin, 00:30 und 02:30 (nach der Umstellung) sind derselbe Kalendertag.
    expect(localDay(new Date('2026-10-24T22:30:00Z'), BERLIN)).toBe('2026-10-25');
    expect(localDay(new Date('2026-10-25T01:30:00Z'), BERLIN)).toBe('2026-10-25');
    expect(localDay(new Date('2026-10-25T22:59:00Z'), BERLIN)).toBe('2026-10-25');
    expect(localDay(new Date('2026-10-25T23:00:00Z'), BERLIN)).toBe('2026-10-26');
    const entries = [entry('2026-10-25T01:30:00Z'), entry('2026-10-24T22:30:00Z'), entry('2026-10-24T20:00:00Z')];
    expect(kept(entries, { daily: 2, weekly: 0, monthly: 0 })).toEqual([
      entry('2026-10-25T01:30:00Z').name,
      entry('2026-10-24T20:00:00Z').name,
    ]);
  });

  it('Zeitumstellung im Frühjahr: 23-Stunden-Tag', () => {
    expect(localDay(new Date('2026-03-28T23:00:00Z'), BERLIN)).toBe('2026-03-29');
    expect(localDay(new Date('2026-03-29T21:59:00Z'), BERLIN)).toBe('2026-03-29');
    expect(localDay(new Date('2026-03-29T22:00:00Z'), BERLIN)).toBe('2026-03-30');
  });
});

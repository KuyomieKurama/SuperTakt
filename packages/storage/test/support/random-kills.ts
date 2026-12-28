/**
 * SIGKILL zu zufälligen Zeitpunkten über die ganze Dauer eines Upgrades (REQ-072, U3). Nach jedem Abbruch wird der Bestand so
 * geprüft, wie er liegt, und danach neu gestartet. Der Startwert macht die Folge der Zeitpunkte wiederholbar; welche Stelle
 * ein Zeitpunkt trifft, hängt vom Rechner ab und steht deshalb im Ergebnis.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openConnection } from '../../src/sqlite/database.ts';
import { addBulk, addRelatedRows, createOldDatabase, LATEST, readAllTables, TEST_KEY } from './old-database.ts';

const CHILD = join(import.meta.dirname, 'upgrade-child.ts');
export const SECTIONS = ['Kopie', 'Prüfung', 'Schritte', 'Abschluss'] as const;
export type Section = (typeof SECTIONS)[number];

/** Zu welchem Abschnitt die Arbeit **nach** einer gemeldeten Stelle gehört. */
function sectionAfter(point: string): Section | null {
  if (point === 'start') return 'Kopie';
  if (point === 'copy-written' || point === 'copy-verified') return 'Prüfung';
  if (point === `step-${LATEST}` || point === 'result-verified') return 'Abschluss';
  if (point === 'copy-ready' || point === 'transaction-open' || point.startsWith('step-')) return 'Schritte';
  return null; // festgeschrieben, nur das Beenden fehlt noch
}

export interface KillRecord {
  readonly round: number;
  /** Ab dem Beginn der Arbeit, bei gezielten Abbrüchen ab dem Beginn des Abschnitts. */
  readonly delayMs: number;
  readonly targeted: boolean;
  readonly lastPoint: string;
  readonly section: Section | 'nach COMMIT';
  readonly state: 'alt' | 'neu';
}
export interface KillReport {
  readonly seed: number;
  readonly databaseBytes: number;
  readonly totalMs: number;
  readonly sectionMs: Readonly<Record<Section, number>>;
  readonly kills: readonly KillRecord[];
  readonly counts: Readonly<Record<string, number>>;
}

interface ChildRun {
  readonly points: readonly { readonly name: string; readonly at: number }[];
  readonly killed: boolean;
  readonly stderr: string;
}

/** Ein Upgrade im eigenen Prozess; mit `kill` hart beendet, gezählt ab dem Eintreffen der Stelle `from`. */
function upgrade(file: string, kill: { readonly from: string; readonly afterMs: number } | null): Promise<ChildRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CHILD, file, 'report'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const points: { name: string; at: number }[] = [];
    let start = 0;
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
    child.stdout.on('data', (chunk: Buffer) => {
      for (const name of chunk.toString('utf8').split('\n').filter(Boolean)) {
        if (name === 'start') start = performance.now();
        if (name === kill?.from) setTimeout(() => child.kill('SIGKILL'), kill.afterMs);
        points.push({ name, at: performance.now() - start });
      }
    });
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code !== 0 && signal !== 'SIGKILL') reject(new Error(`Das Upgrade ist gescheitert: ${stderr}`));
      else resolve({ points, killed: signal === 'SIGKILL', stderr });
    });
  });
}

function inspect(file: string): { readonly version: number; readonly digest: string } {
  const conn = openConnection(file, { key: TEST_KEY });
  try {
    const integrity = conn.prepare('PRAGMA integrity_check').get()?.['integrity_check'];
    if (integrity !== 'ok') throw new Error(`integrity_check: ${String(integrity)}`);
    if (conn.prepare('PRAGMA foreign_key_check').all().length > 0) throw new Error('Verwaiste Zeilen.');
    const steps = conn.prepare('SELECT version FROM schema_migration ORDER BY version').all().map((row) => Number(row['version']));
    const schema = conn.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all().map((row) => ({ ...row }));
    const hash = createHash('sha256').update(JSON.stringify([steps, schema]));
    for (const [name, rows] of Object.entries(readAllTables(conn))) {
      hash.update(name);
      for (const row of rows) hash.update(JSON.stringify(row));
    }
    return { version: Math.max(...steps), digest: hash.digest('hex') };
  } finally {
    conn.close();
  }
}

/** Kleiner Zufallsgenerator mit Startwert (mulberry32). */
export function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertSame(what: string, actual: unknown, expected: unknown): void {
  if (actual !== expected) throw new Error(`${what}: ${String(actual)} statt ${String(expected)}`);
}

export async function runRandomKills(options: {
  readonly rounds: number;
  readonly bytes: number;
  readonly seed: number;
  readonly fromVersion?: number;
  readonly onKill?: (kill: KillRecord) => void;
}): Promise<KillReport> {
  const from = options.fromVersion ?? 31;
  const random = randomFrom(options.seed);
  const root = mkdtempSync(join(tmpdir(), 'takt-zufall-'));
  try {
    const template = join(root, 'vorlage.db');
    await createOldDatabase(template, from);
    const conn = openConnection(template, { key: TEST_KEY });
    addRelatedRows(conn, from);
    addBulk(conn, options.bytes);
    const databaseBytes = Number(conn.prepare('SELECT page_count * page_size AS n FROM pragma_page_count, pragma_page_size').get()?.['n']);
    conn.close();
    const old = inspect(template);

    const prepare = (name: string): { dir: string; file: string } => {
      const dir = mkdtempSync(join(root, name));
      const file = join(dir, 'takt.db');
      copyFileSync(template, file);
      return { dir, file };
    };

    // Ungestörte Läufe: Dauer der Abschnitte und das erwartete Ergebnis. Der zweite zählt, der erste wärmt den Dateicache.
    let measured: ChildRun | null = null;
    let upgraded = old;
    for (let run = 0; run < 2; run += 1) {
      const { dir, file } = prepare('messung-');
      measured = await upgrade(file, null);
      upgraded = inspect(file);
      rmSync(dir, { recursive: true, force: true });
    }
    assertSame('Stand nach dem ungestörten Upgrade', upgraded.version, LATEST);
    const points = measured?.points ?? [];
    const totalMs = points.at(-1)?.at ?? 0;
    const windows = Object.fromEntries(SECTIONS.map((section) => {
      const first = points.findIndex((point) => sectionAfter(point.name) === section);
      const last = points.findLastIndex((point) => sectionAfter(point.name) === section);
      const begin = points[first]?.at ?? 0;
      return [section, { from: points[first]?.name ?? 'start', ms: (points[last + 1]?.at ?? totalMs) - begin }];
    })) as Record<Section, { readonly from: string; readonly ms: number }>;

    const kills: KillRecord[] = [];
    const killOnce = async (startingAt: string, delayMs: number, targeted: boolean): Promise<void> => {
      const { dir, file } = prepare('abbruch-');
      const run = await upgrade(file, { from: startingAt, afterMs: delayMs });
      if (!run.killed) {
        rmSync(dir, { recursive: true, force: true });
        return; // schneller fertig als gemessen: kein Abbruch, zählt nicht
      }

      // Geprüft wird eine Abschrift samt WAL: Das Öffnen räumt auf, und der nächste Start soll den Zustand selbst vorfinden.
      const probe = mkdtempSync(join(root, 'probe-'));
      for (const suffix of ['', '-wal', '-shm', '-journal']) {
        if (existsSync(file + suffix)) copyFileSync(file + suffix, join(probe, `takt.db${suffix}`));
      }
      const found = inspect(join(probe, 'takt.db'));
      rmSync(probe, { recursive: true, force: true });
      const state = found.version === from ? 'alt' : 'neu';
      assertSame('Inhalt nach dem Abbruch', found.digest, state === 'alt' ? old.digest : upgraded.digest);

      const lastPoint = run.points.at(-1)?.name ?? 'start';
      const kill: KillRecord = {
        round: kills.length + 1, delayMs: Math.round(delayMs * 10) / 10, targeted, lastPoint, section: sectionAfter(lastPoint) ?? 'nach COMMIT', state,
      };
      if (lastPoint === 'committed') assertSame('Stand nach COMMIT', state, 'neu');

      await upgrade(file, null);
      assertSame('Inhalt nach dem nächsten Start', inspect(file).digest, upgraded.digest);
      const names = readdirSync(dir);
      const copies = names.filter((name) => name.startsWith(`takt-vor-migration-${from}-`));
      assertSame('Zahl der fertigen Kopien', copies.length, 1);
      assertSame('Inhalt der Kopie', inspect(join(dir, copies[0] ?? '')).digest, old.digest);
      if (names.some((name) => name.includes('unfertig'))) throw new Error('Eine unfertige Kopie blieb liegen.');
      rmSync(dir, { recursive: true, force: true });
      kills.push(kill);
      options.onKill?.(kill);
    };

    for (let tries = 0; kills.length < options.rounds && tries < options.rounds * 3; tries += 1) {
      await killOnce('start', random() * totalMs, false);
    }
    assertSame('Zahl der zufälligen Abbrüche', kills.length, options.rounds);
    // Ein kurzer Abschnitt kann leer ausgehen; dann wird ab seinem gemeldeten Beginn nachgelegt.
    for (const section of SECTIONS) {
      const { from: opening, ms } = windows[section];
      for (let tries = 0; !kills.some((kill) => kill.section === section); tries += 1) {
        if (tries === 40) throw new Error(`Der Abschnitt ${section} ließ sich nicht treffen.`);
        await killOnce(opening, random() * ms, true);
      }
    }

    const counts: Record<string, number> = {};
    for (const kill of kills) counts[kill.section] = (counts[kill.section] ?? 0) + 1;
    return {
      seed: options.seed,
      databaseBytes,
      totalMs: Math.round(totalMs),
      sectionMs: Object.fromEntries(SECTIONS.map((section) => [section, Math.round(windows[section].ms)])) as Record<Section, number>,
      kills,
      counts,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

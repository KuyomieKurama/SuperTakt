/**
 * SIGKILL gegen den wirklichen Dienst zu zufälligen Zeitpunkten während der erneuten Übernahme aus „Takt“ (REQ-072, U3, U8).
 *
 * Ausgang jedes Abbruchs: „Takt“ mit neueren Einträgen, im neuen Ordner der übernommene, unbearbeitete Stand samt fertiger
 * `vor-migration`-Kopien. Nach dem Abbruch startet der Dienst normal, ohne Text für `keys.json`. Der Startwert macht die Folge
 * der Zeitpunkte wiederholbar; welchen Abschnitt ein Zeitpunkt trifft, hängt vom Rechner ab und wird am Ordner abgelesen.
 *
 * Auch das Zurücksetzen wird abgebrochen, ohne Testschalter: Der Dienst wird angehalten, ein eingesetzter Anhang von außen
 * beschädigt und der Dienst fortgesetzt. Seine Prüfung am Platz fällt dann wirklich durch.
 */
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { openConnection } from '../../../packages/storage/src/sqlite/database.ts';
import { randomFrom } from '../../../packages/storage/test/support/random-kills.ts';
import { addLegacyEntry, createLegacyFolder, fingerprint, IMAGE, MAIL_FILE } from './legacy-folder.ts';
import { createServiceHome, type RunningService, type ServiceHome } from './service-process.ts';

export const RETAKE_SECTIONS = ['vor dem Festschreiben', 'während des Einsetzens', 'danach', 'während des Zurücksetzens'] as const;
export type RetakeSection = (typeof RETAKE_SECTIONS)[number];

export interface RetakeKill {
  readonly round: number;
  /** Ab dem Beginn der Übernahme, bei gezielten Abbrüchen ab dem Beginn des Abschnitts. */
  readonly delayMs: number;
  readonly targeted: boolean;
  readonly section: RetakeSection;
  /** Was von `.uebernahme-*` nach dem Abbruch da war, mit der Zahl der Einträge. */
  readonly left: string;
}
export interface RetakeReport {
  readonly seed: number;
  readonly databaseBytes: number;
  readonly todos: number;
  readonly sectionMs: Readonly<Record<RetakeSection, number>>;
  readonly kills: readonly RetakeKill[];
  readonly random: Readonly<Record<string, number>>;
  readonly targeted: Readonly<Record<string, number>>;
  /** So oft war „Takt“ auch im Start danach, nach der Übernahme, noch zu vergleichen (sonst schon planmäßig entfernt). */
  readonly oldComparedAfterRestart: number;
}

const OLD_VERSION = 31;
const EARLY = [1, 2];
const LATE = [3, 4, 5];

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
function check(condition: boolean, what: string): void {
  if (!condition) throw new Error(what);
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export async function runRetakeKills(options: {
  readonly rounds: number;
  readonly bytes: number;
  readonly seed: number;
  /** So viele Treffer soll jeder Abschnitt mindestens haben; fehlende werden gezielt nachgelegt. */
  readonly perSection: number;
  /** Ein Abschnitt, der sich nicht oft genug treffen lässt, ist ein Fehler. */
  readonly strict: boolean;
  readonly onKill?: (kill: RetakeKill) => void;
}): Promise<RetakeReport> {
  const random = randomFrom(options.seed);
  const place: ServiceHome = createServiceHome();
  const { dir, legacyDir } = place;
  const inDir = (name: string): string => join(dir, name);
  const exists = (name: string): boolean => existsSync(inDir(`.uebernahme-${name}`));
  try {
    // ---- Ausgang -----------------------------------------------------------------------------------------------------
    const inOld = (action: (conn: ReturnType<typeof openConnection>) => void): void => {
      const conn = openConnection(join(legacyDir, 'takt.db'), null);
      try {
        action(conn);
      } finally {
        conn.close();
      }
    };
    await createLegacyFolder(legacyDir, OLD_VERSION, { bulkBytes: options.bytes });
    inOld((conn) => {
      for (const n of EARLY) addLegacyEntry(legacyDir, conn, n);
      // Einen Namen, den erst der letzte Schritt anlegt, gibt es schon: Die Übernahme gelingt, das Upgrade scheitert.
      conn.exec('CREATE TABLE todo_checklist_item (fremd TEXT)');
    });
    const first = await place.start();
    check(!(await first.answered()) && first.output().includes('"reason":"migration_failed'), `Der erste Umstieg sollte scheitern: ${first.output()}`);
    let expected = { todos: [] as string[], times: [] as string[] };
    let databaseBytes = 0;
    inOld((conn) => {
      conn.exec('DROP TABLE todo_checklist_item');
      for (const n of LATE) addLegacyEntry(legacyDir, conn, n);
      const rows = (sql: string): string[] => conn.prepare(sql).all().map((row) => JSON.stringify([row['id'], row['text']])).sort();
      expected = { todos: rows('SELECT id, title AS text FROM todo'), times: rows('SELECT id, note AS text FROM time_entry WHERE ended_at IS NOT NULL') };
      databaseBytes = Number(conn.prepare('SELECT page_count * page_size AS n FROM pragma_page_count, pragma_page_size').get()?.['n']);
    });
    const template = { dir: join(place.home, 'vorlage-neu'), legacyDir: join(place.home, 'vorlage-alt') };
    cpSync(dir, template.dir, { recursive: true });
    cpSync(legacyDir, template.legacyDir, { recursive: true });
    const old = fingerprint(legacyDir);
    const keys = readFileSync(inDir('keys.json'));
    const record = readFileSync(inDir('migration.json'));
    const copiesOf = (files: Readonly<Record<string, string>>) => Object.entries(files).filter(([name]) => /^[^/\\]+-vor-migration-/.test(name));
    const copies = copiesOf(fingerprint(dir));
    check(copies.length >= 2, 'Im Ausgang fehlen fertige Kopien.');
    const reset = (): void => {
      for (const [from, to] of [[template.dir, dir], [template.legacyDir, legacyDir]] as const) {
        rmSync(to, { recursive: true, force: true });
        cpSync(from, to, { recursive: true });
      }
    };

    // ---- Beobachten --------------------------------------------------------------------------------------------------
    /** Wartet eng getaktet; `false`, wenn der Dienst vorher endet. */
    const until = async (service: RunningService, condition: () => boolean): Promise<boolean> => {
      while (!condition()) {
        if (service.child.exitCode !== null || service.child.signalCode !== null) return condition();
        await pause(1);
      }
      return true;
    };
    const retaken = (): boolean => existsSync(inDir('migration.json')) && !readFileSync(inDir('migration.json')).equals(record);
    const opens: Record<RetakeSection, () => boolean> = {
      'vor dem Festschreiben': () => exists('neu'),
      'während des Einsetzens': () => exists('bereit'),
      danach: () => !exists('bereit') && !exists('verworfen') && retaken(),
      'während des Zurücksetzens': () => exists('verworfen'),
    };
    const sectionNow = (): RetakeSection => {
      if (exists('verworfen')) return 'während des Zurücksetzens';
      if (exists('bereit')) return 'während des Einsetzens';
      return retaken() ? 'danach' : 'vor dem Festschreiben';
    };
    /** Der Ersatz liegt vollständig am Platz und wird geprüft: den Dienst anhalten und einen Anhang beschädigen. */
    const damage = async (service: RunningService): Promise<void> => {
      const placed = (): boolean => {
        try {
          return readdirSync(inDir('.uebernahme-bereit')).every((name) => name.startsWith('.'));
        } catch {
          return false;
        }
      };
      if (!(await until(service, placed))) return;
      service.child.kill('SIGSTOP');
      for (const name of readdirSync(inDir('attachments'))) writeFileSync(join(dir, 'attachments', name), 'kaputt');
      service.child.kill('SIGCONT');
    };

    let oldComparedAfterRestart = 0;
    const readAll = async (service: RunningService, path: string, text: string): Promise<string[]> => {
      const found: string[] = [];
      let cursor: string | null = null;
      do {
        const response = await service.get(`${path}limit=200${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`);
        const body = await response.text();
        check(response.status === 200, `${path}: ${response.status} ${body}`);
        const { data } = JSON.parse(body) as { data: { items: Record<string, unknown>[]; nextCursor: string | null } };
        found.push(...data.items.map((item) => JSON.stringify([item['id'], item[text]])));
        cursor = data.nextCursor;
      } while (cursor !== null);
      return found.sort();
    };
    /** Ein normaler Start nach dem Abbruch: Alles ist da, nichts ist übrig. */
    const expectEverything = async (): Promise<void> => {
      const service = await place.start();
      // Nach der Übernahme und vor dem Upgrade: „Takt“ ist noch da und wie vorher.
      await Promise.race([service.printed('migration_pending'), service.answered()]);
      service.child.kill('SIGSTOP');
      try {
        if (existsSync(join(legacyDir, 'takt.db')) && !existsSync(join(legacyDir, '.removing'))) {
          check(same(fingerprint(legacyDir), old), '„Takt“ hat sich im Start nach dem Abbruch verändert.');
          oldComparedAfterRestart += 1;
        }
      } finally {
        service.child.kill('SIGCONT');
      }
      check(await service.answered(), `Der Start nach dem Abbruch ist gescheitert: ${service.output()}`);
      check(same(await readAll(service, '/todos?', 'title'), expected.todos), 'Todos fehlen oder weichen ab.');
      check(same(await readAll(service, '/time-entries?includeNoExport=true&', 'note'), expected.times), 'Zeitbuchungen fehlen oder weichen ab.');
      // Der laufende Timer steht nicht in der Liste der Buchungen, sondern hat seine eigene Abfrage.
      const timer = await (await service.get('/timer')).text();
      check(timer.includes('"time-running"') && timer.includes('"läuft noch"'), `Der laufende Timer fehlt: ${timer}`);
      const images = [['todo-1', 'image'], ...[...EARLY, ...LATE].map((n) => [`nachtrag-${n}`, `nachtragsbild-${n}`])];
      for (const [todo, image] of images) {
        const response = await service.get(`/todos/${todo}/attachments/${image}/image`);
        const body = (await response.json()) as { data?: { base64?: string } };
        check(body.data?.base64 === IMAGE.toString('base64'), `Das Bild ${image} fehlt oder weicht ab.`);
      }
      const opened = (await (await service.post('/todos/todo-1/attachments/mail-file/open-copy')).json()) as { data?: { path?: string } };
      check(opened.data?.path !== undefined && readFileSync(opened.data.path).equals(MAIL_FILE), 'Die E-Mail-Datei fehlt oder weicht ab.');
      await service.stop();
      expectKept();
      check(!readdirSync(dir).some((name) => name.startsWith('.uebernahme')), 'Reste der Übernahme blieben liegen.');
    };
    /** Gilt nach dem Abbruch und nach dem Start danach. */
    const expectKept = (): void => {
      check(readFileSync(inDir('keys.json')).equals(keys), 'keys.json hat sich verändert.');
      const now = new Map(copiesOf(fingerprint(dir)));
      for (const [name, hash] of copies) check(now.get(name) === hash, 'Eine fertige Kopie fehlt oder hat sich verändert.');
    };

    // ---- Ungestörte Läufe: Dauer der Abschnitte -------------------------------------------------------------------------
    const sectionMs: Record<RetakeSection, number> = { 'vor dem Festschreiben': 0, 'während des Einsetzens': 0, danach: 0, 'während des Zurücksetzens': 0 };
    {
      reset();
      const service = await place.start();
      const marks: number[] = [];
      for (const condition of [opens['vor dem Festschreiben'], opens['während des Einsetzens'], opens.danach, () => !exists('alt')]) {
        check(await until(service, condition), `Die erneute Übernahme kam nicht zustande: ${service.output()}`);
        marks.push(performance.now());
      }
      service.child.kill('SIGKILL');
      await service.ended();
      const [begin = 0, committed = 0, placed = 0, done = 0] = marks;
      sectionMs['vor dem Festschreiben'] = committed - begin;
      sectionMs['während des Einsetzens'] = placed - committed;
      sectionMs.danach = Math.max(done - placed, (done - begin) / 10);
    }
    for (let tries = 0; options.perSection > 0; tries += 1) {
      reset();
      const service = await place.start();
      await damage(service);
      const begun = await until(service, () => exists('verworfen') || service.output().includes('migration_pending'));
      const begin = performance.now();
      if (begun && exists('verworfen')) {
        await service.ended();
        sectionMs['während des Zurücksetzens'] = performance.now() - begin;
        check(service.exitCode() === 77 && service.output().includes('reason=migration_rolled_back'), `Falsche Meldung: ${service.output()}`);
        check(readFileSync(inDir('migration.json')).equals(record), 'Der vorherige Stand liegt nicht wieder am Platz.');
        check(same(fingerprint(legacyDir), old), '„Takt“ hat sich beim Zurücksetzen verändert.');
        await expectEverything();
        break;
      }
      // Zu spät beschädigt: Die Prüfung war schon vorbei.
      service.child.kill('SIGKILL');
      await service.ended();
      if (tries === 20) {
        check(!options.strict, 'Das Zurücksetzen ließ sich nicht herbeiführen.');
        break;
      }
    }

    // ---- Abbrüche ---------------------------------------------------------------------------------------------------
    const kills: RetakeKill[] = [];
    const killOnce = async (from: RetakeSection, delayMs: number, targeted: boolean): Promise<void> => {
      reset();
      const service = await place.start();
      if (from === 'während des Zurücksetzens') await damage(service);
      const reached = await until(service, () => opens[from]() || service.output().includes('migration_pending'));
      check(reached, `Der Dienst endete vor dem Abbruch: ${service.output()}`);
      await pause(delayMs);
      service.child.kill('SIGKILL');
      await service.ended();
      const section = sectionNow();
      // Zu spät beschädigt oder schon zurückgesetzt und beendet: kein Abbruch des Zurücksetzens, zählt nicht.
      if (from === 'während des Zurücksetzens' && section !== from) return;
      check(section === 'während des Zurücksetzens' ? from === section : true, 'Unbeschädigt darf nichts zurückgesetzt werden.');
      check(service.child.signalCode === 'SIGKILL', `Der Dienst endete vor dem Abbruch: ${service.output()}`);

      const left = readdirSync(dir)
        .filter((name) => name.startsWith('.uebernahme'))
        .map((name) => `${name.slice('.uebernahme-'.length)}(${readdirSync(inDir(name)).filter((entry) => !entry.startsWith('.')).length})`)
        .join(' ');
      const kill: RetakeKill = { round: kills.length + 1, delayMs: Math.round(delayMs * 10) / 10, targeted, section, left: left || 'nichts' };
      try {
        check(same(fingerprint(legacyDir), old), '„Takt“ hat sich verändert.');
        expectKept();
        await expectEverything();
      } catch (error) {
        throw new Error(`Abbruch ${JSON.stringify(kill)}: ${(error as Error).message}`, { cause: error });
      }
      kills.push(kill);
      options.onKill?.(kill);
    };
    const window = sectionMs['vor dem Festschreiben'] + sectionMs['während des Einsetzens'] + sectionMs.danach;
    for (let round = 0; round < options.rounds; round += 1) await killOnce('vor dem Festschreiben', random() * window, false);
    for (const section of RETAKE_SECTIONS) {
      const hits = (): number => kills.filter((kill) => kill.section === section).length;
      for (let tries = 0; hits() < options.perSection; tries += 1) {
        if (tries === options.perSection * 10) {
          check(!options.strict, `Der Abschnitt „${section}“ ließ sich nicht oft genug treffen.`);
          break;
        }
        await killOnce(section, random() * sectionMs[section], true);
      }
    }

    const count = (targeted: boolean): Record<string, number> =>
      Object.fromEntries(RETAKE_SECTIONS.map((section) => [section, kills.filter((kill) => kill.section === section && kill.targeted === targeted).length]));
    return {
      seed: options.seed,
      databaseBytes,
      todos: expected.todos.length,
      sectionMs: Object.fromEntries(Object.entries(sectionMs).map(([name, ms]) => [name, Math.round(ms)])) as Record<RetakeSection, number>,
      kills,
      random: count(false),
      targeted: count(true),
      oldComparedAfterRestart,
    };
  } finally {
    await place.cleanup();
  }
}

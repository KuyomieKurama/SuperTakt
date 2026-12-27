/** REQ-072: Upgrade nur durch Starten — geprüfte Kopie davor, ganz oder gar nicht. */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Migration } from '../src/migration.ts';
import { migrationFailureReason } from '../src/migration.ts';
import { openConnection, type SqlConnection } from '../src/sqlite/database.ts';
import { openRawDatabase } from '../src/sqlite/driver.ts';
import { isPlaintextSqlite } from '../src/sqlite/encrypt-copy.ts';
import type { MigrationRunnerOptions, UpgradePoint } from '../src/sqlite/migration-runner.ts';
import {
  ALL_MIGRATIONS,
  createOldDatabase,
  expectedContent,
  LATEST,
  readContent,
  RELEASED_VERSIONS,
  runnerFor,
  TEST_KEY,
  upTo,
} from './support/old-database.ts';

const encryption = { key: TEST_KEY };
let dir: string;
let file: string;
const open: SqlConnection[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'takt-upgrade-'));
  file = join(dir, 'takt.db');
});
afterEach(() => {
  for (const conn of open.splice(0)) conn.close();
  rmSync(dir, { recursive: true, force: true });
});

function connect(path = file): SqlConnection {
  const conn = openConnection(path, encryption);
  open.push(conn);
  return conn;
}

/** Ein Start: öffnen, auf Stand bringen, schließen. Liefert den Grund eines Fehlschlags. */
async function start(migrations: readonly Migration[] = ALL_MIGRATIONS, options: Partial<MigrationRunnerOptions> = {}) {
  const conn = openConnection(file, encryption);
  try {
    return { result: await runnerFor(conn, file, migrations, options).migrateToLatest(), reason: null };
  } catch (error) {
    return { result: null, reason: migrationFailureReason(error) };
  } finally {
    conn.close();
  }
}

const copies = (): string[] => readdirSync(dir).filter((name) => name.includes('-vor-migration-')).sort();
const unfinishedFiles = (): string[] => readdirSync(dir).filter((name) => name.includes('unfertig'));

/** Die Fassung mit den alten Schritten öffnet den Bestand, hat nichts zu tun und findet dieselben Daten. */
async function expectOldState(version: number, path = file): Promise<void> {
  const conn = openConnection(path, encryption);
  try {
    expect(await runnerFor(conn, path, upTo(version)).state()).toEqual({ kind: 'current', version });
    expect(readContent(conn, version)).toEqual(expectedContent(version));
  } finally {
    conn.close();
  }
}

async function expectNewState(contentVersion: number): Promise<void> {
  const conn = openConnection(file, encryption);
  try {
    expect(await runnerFor(conn, file).state()).toEqual({ kind: 'current', version: LATEST });
    expect(readContent(conn, contentVersion)).toEqual(expectedContent(contentVersion));
    expect(conn.prepare('PRAGMA integrity_check').get()).toMatchObject({ integrity_check: 'ok' });
    expect(conn.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    conn.close();
  }
}

describe('U1 und U4: Bestände veröffentlichter Fassungen', () => {
  it.each(RELEASED_VERSIONS)('Stand %i (%s) kommt mit allen Daten auf den neuesten Stand', async (version) => {
    await createOldDatabase(file, version);
    const { result, reason } = await start();
    expect(reason).toBeNull();
    expect(result).toMatchObject({ from: version, to: LATEST });
    await expectNewState(version);

    expect(copies()).toHaveLength(1);
    expect(result?.backup).toBe(join(dir, copies()[0] ?? ''));
    expect(isPlaintextSqlite(join(dir, copies()[0] ?? ''))).toBe(false);
    await expectOldState(version, join(dir, copies()[0] ?? ''));
  });

  it('die Verbindung arbeitet danach mit Fremdschlüsseln und WAL weiter', async () => {
    await createOldDatabase(file, 13);
    const conn = connect();
    await runnerFor(conn, file).migrateToLatest();
    expect(conn.prepare('PRAGMA foreign_keys').get()).toMatchObject({ foreign_keys: 1 });
    expect(conn.prepare('PRAGMA journal_mode').get()).toMatchObject({ journal_mode: 'wal' });
    conn.exec("UPDATE todo SET title = 'danach' WHERE id = 'todo-1'");
    expect(connect().prepare("SELECT title FROM todo WHERE id = 'todo-1'").get()).toMatchObject({ title: 'danach' });
  });

  it('frühere Kopien und Sicherungen bleiben liegen', async () => {
    await createOldDatabase(file, 31);
    const others = ['takt-vor-migration-13-20260101-080000.db', 'takt-vor-migration-31-20260101-080000.db', 'andere.db'];
    for (const name of others) writeFileSync(join(dir, name), `Inhalt ${name}`);
    expect((await start()).reason).toBeNull();
    for (const name of others) expect(readFileSync(join(dir, name), 'utf8')).toBe(`Inhalt ${name}`);
    expect(copies()).toHaveLength(3);
  });
});

describe('U2: ohne geprüfte Kopie keine Änderung', () => {
  beforeEach(() => createOldDatabase(file, 31));

  const atCopyWritten = (damage: (copy: string) => void) => ({
    onUpgradePoint: (point: UpgradePoint) => {
      if (point === 'copy-written') damage(join(dir, unfinishedFiles()[0] ?? 'fehlt'));
      if (point === 'transaction-open') throw new Error('Das Upgrade hat trotz schlechter Kopie begonnen.');
    },
  });

  it('beschädigte Kopie', async () => {
    const { reason } = await start(ALL_MIGRATIONS, atCopyWritten((copy) => {
      const bytes = readFileSync(copy);
      bytes.fill(0xff, Math.floor(bytes.length / 2), Math.floor(bytes.length / 2) + 4096);
      writeFileSync(copy, bytes);
    }));
    expect(reason?.kind).toBe('backup_failed');
    expect(readdirSync(dir)).toEqual(['takt.db']);
    await expectOldState(31);
  });

  it.each([
    ['fehlende Zeile', "DELETE FROM time_entry WHERE id = 'time-2'"],
    ['veränderter Inhalt', "UPDATE todo_note SET body = 'anders'"],
    ['anderer Stand', 'DELETE FROM schema_migration WHERE version = 31'],
  ])('Kopie mit Abweichung: %s', async (_name, sql) => {
    const { reason } = await start(ALL_MIGRATIONS, atCopyWritten((copy) => {
      const db = openRawDatabase(copy, encryption);
      db.exec(sql);
      db.close();
    }));
    expect(reason?.kind).toBe('backup_failed');
    expect(readdirSync(dir)).toEqual(['takt.db']);
    await expectOldState(31);
  });

  it('Kopie im Klartext', async () => {
    const { reason } = await start(ALL_MIGRATIONS, atCopyWritten((copy) => {
      rmSync(copy);
      const db = openRawDatabase(copy, null);
      db.exec('CREATE TABLE klartext (x)');
      db.close();
    }));
    expect(reason?.kind).toBe('backup_failed');
    expect(readdirSync(dir)).toEqual(['takt.db']);
    await expectOldState(31);
  });

  it('fehlendes Verzeichnis', async () => {
    const { reason } = await start(ALL_MIGRATIONS, { backupDirectory: join(dir, 'fehlt') });
    expect(reason).toMatchObject({ kind: 'backup_failed', code: 'ENOENT' });
    await expectOldState(31);
  });

  it('zu wenig Platz: Der Versuch endet, bevor eine Kopie entsteht', async () => {
    const { reason } = await start(ALL_MIGRATIONS, { freeBytes: () => 1024 * 1024 });
    expect(reason?.kind).toBe('disk_full');
    expect(readdirSync(dir)).toEqual(['takt.db']);
    await expectOldState(31);
  });

  it('der Datenträger läuft erst beim Schreiben der Kopie voll', async () => {
    const { reason } = await start(ALL_MIGRATIONS, atCopyWritten(() => {
      throw Object.assign(new Error('voll'), { code: 'ENOSPC' });
    }));
    expect(reason?.kind).toBe('disk_full');
    expect(readdirSync(dir)).toEqual(['takt.db']);
    await expectOldState(31);
  });

  it('wiederholte Fehlstarts verwenden die geprüfte Kopie weiter; nach einer Änderung entsteht eine neue', async () => {
    const failing = { onUpgradePoint: (point: UpgradePoint) => { if (point === 'step-32') throw new Error('Testfehler'); } };
    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await start(ALL_MIGRATIONS, failing)).reason?.kind).toBe('migration_failed');
    }
    expect(copies()).toHaveLength(1);

    const conn = openConnection(file, encryption);
    conn.exec("UPDATE todo SET title = 'neu' WHERE id = 'todo-2'");
    conn.close();
    await start(ALL_MIGRATIONS, failing);
    expect(copies()).toHaveLength(2);
  });
});

describe('U3: ganz oder gar nicht', () => {
  const FROM = 31;
  const pending = ALL_MIGRATIONS.filter((migration) => migration.version > FROM).map((migration) => migration.version);
  const middle = pending[Math.floor(pending.length / 2)] ?? LATEST;

  it.each([['ersten', pending[0] ?? LATEST], ['mittleren', middle], ['letzten', LATEST]])(
    'Fehler im %s Schritt: Die vorherige Fassung öffnet den Bestand mit denselben Daten',
    async (_name, broken) => {
      await createOldDatabase(file, FROM);
      const migrations = ALL_MIGRATIONS.map((migration) =>
        migration.version === broken ? { ...migration, up: `${migration.up}\nINSERT INTO gibt_es_nicht VALUES (1);` } : migration,
      );
      const { reason } = await start(migrations);
      expect(reason).toMatchObject({ kind: 'migration_failed', version: broken });
      await expectOldState(FROM);
      expect(copies()).toHaveLength(1);
      await expectOldState(FROM, join(dir, copies()[0] ?? ''));
    },
  );

  it('ein Schritt, der Verweise ins Leere hinterlässt, nimmt alles zurück', async () => {
    await createOldDatabase(file, FROM);
    const migrations = ALL_MIGRATIONS.map((migration) =>
      migration.version === LATEST ? { ...migration, up: `${migration.up}\nDELETE FROM todo WHERE id = 'todo-1';` } : migration,
    );
    expect((await start(migrations)).reason?.kind).toBe('migration_failed');
    await expectOldState(FROM);
  });

  const points: UpgradePoint[] = [
    'copy-written',
    'copy-verified',
    'copy-ready',
    'transaction-open',
    ...pending.map((version): UpgradePoint => `step-${version}`),
    'result-verified',
    'committed',
  ];

  function kill(point: string): void {
    const child = spawnSync(process.execPath, [join(import.meta.dirname, 'support', 'upgrade-child.ts'), file, point], {
      encoding: 'utf8',
    });
    expect(child.signal, child.stderr).toBe('SIGKILL');
  }

  it('die Liste der Abbruchstellen ist vollständig', async () => {
    await createOldDatabase(file, FROM);
    const seen: UpgradePoint[] = [];
    await start(ALL_MIGRATIONS, { onUpgradePoint: (point) => seen.push(point) });
    expect(seen).toEqual(points);
  });

  it.each(points)('hart beendet bei „%s": Der Bestand ist vollständig, der nächste Start gelingt', async (point) => {
    await createOldDatabase(file, FROM);
    kill(point);
    if (point === 'committed') {
      await expectNewState(FROM);
    } else {
      // An einer Kopie nachsehen, damit der nächste Start genau das vorfindet, was der Absturz hinterlassen hat.
      const seen = mkdtempSync(join(tmpdir(), 'takt-upgrade-seen-'));
      try {
        cpSync(dir, seen, { recursive: true });
        await expectOldState(FROM, join(seen, 'takt.db'));
      } finally {
        rmSync(seen, { recursive: true, force: true });
      }
    }
    expect((await start()).reason).toBeNull();
    await expectNewState(FROM);
    expect(copies()).toHaveLength(1);
    expect(unfinishedFiles()).toEqual([]);
  });

  it('zwei Abbrüche hintereinander', async () => {
    await createOldDatabase(file, FROM);
    kill(`step-${middle}`);
    kill('result-verified');
    await expectOldState(FROM);
    expect((await start()).reason).toBeNull();
    await expectNewState(FROM);
    expect(copies()).toHaveLength(1);
  });

  it('was nur im WAL steht, ist in der Kopie, nach einem Abbruch und nach dem Upgrade da', async () => {
    await createOldDatabase(file, FROM);
    kill('content-in-wal');
    expect(statSync(`${file}-wal`).size).toBeGreaterThan(0);
    kill(`step-${middle}`);
    expect((await start()).reason).toBeNull();
    for (const path of [file, join(dir, copies()[0] ?? '')]) {
      expect(connect(path).prepare("SELECT title FROM todo WHERE id = 'todo-2'").get()).toMatchObject({ title: 'nur im WAL' });
    }
  });

  it('was nach einem Fehlversuch mit der alten Fassung hinzukommt, übersteht das spätere Upgrade', async () => {
    await createOldDatabase(file, FROM);
    kill(`step-${LATEST}`);
    const old = openConnection(file, encryption);
    await runnerFor(old, file, upTo(FROM)).migrateToLatest();
    old.exec("INSERT INTO todo_note (todo_id, body, updated_at) VALUES ('todo-2', 'später', '2026-12-27T09:00:00Z')");
    old.close();
    expect((await start()).reason).toBeNull();
    expect(connect().prepare("SELECT body FROM todo_note WHERE todo_id = 'todo-2'").get()).toMatchObject({ body: 'später' });
    expect(copies()).toHaveLength(2);
  });

  it('läuft die alte Fassung noch, gilt der Bestand als belegt und bleibt, wie er ist', async () => {
    await createOldDatabase(file, FROM);
    const oldVersion = connect();
    expect((await start()).reason?.kind).toBe('database_busy');
    oldVersion.exec("UPDATE todo SET title = 'Rückruf' WHERE id = 'todo-2'"); // sie arbeitet ungestört weiter
    await expectOldState(FROM);
    expect(existsSync(join(dir, 'takt-kopie-unfertig.db'))).toBe(false);
  }, 15_000);

  it('schreibt jemand zwischen Kopie und Upgrade, beginnt das Upgrade nicht', async () => {
    await createOldDatabase(file, FROM);
    const { reason } = await start(ALL_MIGRATIONS, {
      onUpgradePoint: (point) => {
        if (point !== 'copy-ready') return;
        const other = openConnection(file, encryption);
        other.exec("UPDATE todo SET title = 'dazwischen' WHERE id = 'todo-2'");
        other.close();
      },
    });
    expect(reason?.kind).toBe('database_busy');
    const conn = connect();
    expect(await runnerFor(conn, file).state()).toMatchObject({ kind: 'pending', from: FROM });
    expect(conn.prepare("SELECT title FROM todo WHERE id = 'todo-2'").get()).toMatchObject({ title: 'dazwischen' });
  });
});

/**
 * REQ-072 U1: Der wirkliche Dienst als eigener Prozess, gestartet auf dem Bestand einer älteren Fassung. Niemand tut etwas
 * außer starten; danach antwortet er mit den alten Daten.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { databaseFilePath, resolveAppDataDir } from '../../../apps/local-api/src/access/paths.ts';
import { openConnection } from '../../../packages/storage/src/sqlite/database.ts';
import {
  createOldDatabase,
  expectedContent,
  readContent,
  RELEASED_VERSIONS,
  TEST_KEY,
} from '../../../packages/storage/test/support/old-database.ts';

const ENTRY = join(import.meta.dirname, '../../../apps/local-api/scripts/proof-access-entry.ts');
const SECRET = 'upgrade-session-secret-0123456789abcdef';
const KEYS_FILE = JSON.stringify({
  version: 1,
  wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
  recovery: { confirmed: false },
});

let home: string;
let env: NodeJS.ProcessEnv;
let file: string;
let child: ChildProcess | null = null;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'takt-upgrade-start-'));
  env = { ...process.env, HOME: home, XDG_DATA_HOME: join(home, 'data'), LOCALAPPDATA: join(home, 'data') };
  const paths = resolveAppDataDir({ platform: process.platform, env, homedir: home });
  if (!paths.ok || !paths.dir.startsWith(home)) throw new Error('Der Testordner liegt nicht im Wegwerfordner.');
  mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
  file = databaseFilePath(paths.dir);
});
afterEach(async () => {
  await stop();
  rmSync(home, { recursive: true, force: true });
});

async function stop(): Promise<void> {
  const running = child;
  child = null;
  if (running === null || running.exitCode !== null) return;
  const ended = new Promise((resolve) => running.once('exit', resolve));
  running.stdin?.end();
  await ended;
}

/** Zwei freie Ports nebeneinander: Dienst und Aufgabenbereich. */
async function freePort(): Promise<number> {
  const listen = (port: number) =>
    new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
      const server = createServer();
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => resolve(server));
    });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const first = await listen(0);
    const { port } = first.address() as AddressInfo;
    const second = await listen(port + 1).catch(() => null);
    first.close();
    second?.close();
    if (second !== null && port < 65_000) return port;
  }
  throw new Error('Kein freies Portpaar gefunden.');
}

async function startService() {
  const port = await freePort();
  const started = spawn(process.execPath, [ENTRY], { env: { ...env, TAKT_PROOF_PORT: String(port) }, stdio: 'pipe' });
  child = started;
  let output = '';
  started.stderr.on('data', (chunk: Buffer) => { output += chunk.toString('utf8'); });
  started.stdin.write(`${SECRET}\ntest.benutzer\n${Buffer.from(TEST_KEY).toString('hex')}\n${KEYS_FILE}\n`);
  const get = (path: string) =>
    fetch(`http://127.0.0.1:${port}/api/v1${path}`, { headers: { 'X-Takt-Token': SECRET, Origin: 'tauri://localhost' } });
  const answered = async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 150 && started.exitCode === null; attempt += 1) {
      const response = await get('/health').catch(() => null);
      if (response?.ok === true) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  };
  return { get, answered, output: () => output, exitCode: () => started.exitCode };
}

it.each(RELEASED_VERSIONS)('Bestand auf Stand %i (%s): starten genügt', async (version) => {
  await createOldDatabase(file, version);
  const service = await startService();
  expect(await service.answered(), service.output()).toBe(true);

  const todo = await service.get('/todos/todo-1');
  expect(todo.status, service.output()).toBe(200);
  expect(await todo.text()).toContain('Drucker prüfen');
  // Diese Meldung liest die Hülle, um das laufende Upgrade anzuzeigen (U6).
  expect(service.output()).toMatch(/"reason":"migration_pending from=\d+ to=\d+"/);
  expect(service.output()).toMatch(/"reason":"migration_done from=\d+ to=\d+ backup=yes"/);
  await stop();

  const conn = openConnection(file, { key: TEST_KEY });
  try {
    expect(readContent(conn, version)).toEqual(expectedContent(version));
  } finally {
    conn.close();
  }
}, 30_000);

it('hält eine andere Verbindung den Bestand, endet der Dienst mit Code 65 und dem Grund „belegt"', async () => {
  await createOldDatabase(file, 31);
  const other = openConnection(file, { key: TEST_KEY });
  try {
    const service = await startService();
    expect(await service.answered()).toBe(false);
    expect(service.exitCode()).toBe(65);
    expect(service.output()).toContain('"reason":"database_busy');
    expect(service.output()).not.toContain(home);
    expect(readContent(other, 31)).toEqual(expectedContent(31));
    expect(readdirSync(join(file, '..')).filter((name) => name.includes('vor-migration'))).toEqual([]);
  } finally {
    other.close();
  }
}, 30_000);

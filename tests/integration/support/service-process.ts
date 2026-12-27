/**
 * Der wirkliche Dienst als eigener Prozess in einem Wegwerfordner (REQ-072): Handschlag über stdin, Meldungen über stderr,
 * Datenordner und Ordner der Vorfassung aus derselben Auflösung wie im Betrieb. Ohne Verbindung nach außen (E-066).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { resolveAppDataDir } from '../../../apps/local-api/src/access/paths.ts';
import { TEST_KEY } from '../../../packages/storage/test/support/old-database.ts';

const ENTRY = join(import.meta.dirname, '../../../apps/local-api/scripts/proof-access-entry.ts');
const SECRET = 'upgrade-session-secret-0123456789abcdef';
export const KEYS_FILE = JSON.stringify({
  version: 1,
  wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
  recovery: { confirmed: false },
});

export interface RunningService {
  readonly child: ChildProcess;
  output(): string;
  exitCode(): number | null;
  get(path: string): Promise<Response>;
  post(path: string): Promise<Response>;
  /** `true`, sobald der Dienst antwortet; `false`, wenn er vorher endet. */
  answered(): Promise<boolean>;
  /** Wartet, bis `text` in der Ausgabe steht; `false`, wenn der Dienst vorher endet. */
  printed(text: string): Promise<boolean>;
  ended(): Promise<void>;
  /** Beendet den Dienst wie die Hülle: Ende der Röhre. */
  stop(): Promise<void>;
}

export interface ServiceHome {
  readonly home: string;
  /** Datenordner dieser Fassung. */
  readonly dir: string;
  /** Datenordner der Fassungen bis v0.5.6. */
  readonly legacyDir: string;
  /**
   * `limits`: Befehle für `sh`, die vor dem Dienst gelten sollen, etwa `ulimit -f 100`. `command`: ein ganzer Befehl für `sh`,
   * der den Dienst mit `"$0" "$1"` selbst startet. `keyLine`: statt des Datenschlüssels die Zeile für Passwort (`pw:…`) oder
   * Wiederherstellungsschlüssel (`rk:…`).
   */
  start(options?: { readonly limits?: string; readonly command?: string; readonly keyLine?: string }): Promise<RunningService>;
  cleanup(): Promise<void>;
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

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createServiceHome(): ServiceHome {
  const home = mkdtempSync(join(tmpdir(), 'takt-upgrade-start-'));
  const env = { ...process.env, HOME: home, XDG_DATA_HOME: join(home, 'data'), LOCALAPPDATA: join(home, 'data') };
  const paths = resolveAppDataDir({ platform: process.platform, env, homedir: home });
  if (!paths.ok || !paths.dir.startsWith(home) || !paths.legacyDir.startsWith(home)) {
    throw new Error('Der Testordner liegt nicht im Wegwerfordner.');
  }
  const started: RunningService[] = [];

  const start: ServiceHome['start'] = async ({ limits, command = limits === undefined ? undefined : `${limits}; exec "$0" "$1"`, keyLine = Buffer.from(TEST_KEY).toString('hex') } = {}) => {
    const port = await freePort();
    const childEnv = { ...env, TAKT_PROOF_PORT: String(port) };
    const child =
      command === undefined
        ? spawn(process.execPath, [ENTRY], { env: childEnv, stdio: 'pipe' })
        : spawn('sh', ['-c', command, process.execPath, ENTRY], { env: childEnv, stdio: 'pipe' });
    let output = '';
    const collect = (chunk: Buffer): void => { output += chunk.toString('utf8'); };
    child.stderr.on('data', collect);
    child.stdout.on('data', collect);
    child.stdin.on('error', () => undefined);
    // Wie die Hülle (`plan_with` in datakey.rs): Den Text für `keys.json` gibt es nur, solange die Datei fehlt.
    const keysLine = existsSync(join(paths.dir, 'keys.json')) ? '-' : KEYS_FILE;
    child.stdin.write(`${SECRET}\ntest.benutzer\n${keyLine}\n${keysLine}\n`);
    // `close` und nicht `exit`: Erst dann ist auch die letzte Zeile der Ausgabe gelesen.
    let closed = false;
    const end = new Promise<void>((resolve) => child.once('close', () => { closed = true; resolve(); }));
    const request = (method: string, path: string) =>
      fetch(`http://127.0.0.1:${port}/api/v1${path}`, {
        method,
        headers: { 'X-Takt-Token': SECRET, Origin: 'tauri://localhost', ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
        ...(method === 'POST' ? { body: '{}' } : {}),
      });
    const service: RunningService = {
      child,
      output: () => output,
      exitCode: () => child.exitCode,
      get: (path) => request('GET', path),
      post: (path) => request('POST', path),
      async answered() {
        while (!closed) {
          const response = await request('GET', '/health').catch(() => null);
          if (response?.ok === true) return true;
          await pause(50);
        }
        return false;
      },
      async printed(text) {
        while (!output.includes(text)) {
          if (closed) return output.includes(text);
          await pause(5);
        }
        return true;
      },
      ended: () => end,
      async stop() {
        if (!closed) child.stdin.end();
        await end;
      },
    };
    started.push(service);
    return service;
  };

  return {
    home,
    dir: paths.dir,
    legacyDir: paths.legacyDir,
    start,
    async cleanup() {
      for (const service of started) await service.stop();
      rmSync(home, { recursive: true, force: true });
    },
  };
}

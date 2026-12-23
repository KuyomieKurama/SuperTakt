/**
 * REQ-058 — Nachbildung der Tauri-Hülle, die beim Entsperren **handelt**.
 *
 * Echt: lokaler Dienst (eigener Prozess), verschlüsselte Datenbank, `keys.json`, Oberfläche.
 * Nachgebildet: nur die Hülle — und von ihr nur, was dieser Weg braucht:
 *   - `datakey.rs`: Plan beim Start (`plan`) und die Startzeilen zu einer Eingabe (`unlock_lines`);
 *   - `lib.rs`: `takt_unlock`, `takt_shell_state`, `takt_service_handshake`;
 *   - `sidecar.rs`: Zeilenformat auf `stdin`, Rückkehr zum Sperrbild bei Code 77, Beenden mit `kill`.
 *
 * Zeilenpräfixe, Zeilenfolge und Meldungssätze werden aus den Rust-Quellen **gelesen**, nicht abgeschrieben:
 * Ändert `datakey.rs` oder `sidecar.rs` das Format, scheitert der Lauf. Das ist ein Textabgleich; der
 * Rust-Code selbst läuft hier nicht. DPAPI ist nicht nachgebildet: Der Schlüsselspeicher „öffnet“ nur beim
 * allerersten Start (Datenschlüssel und Hülle erfunden) und gilt danach als verloren.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Page } from '@playwright/test';

import { appDataDirIn, isolatedAppDataEnv } from './app-data-isolation';
import { TOKEN_HEADER, WEB_BASE_URL, WINDOWS_USER } from './session';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const source = (name: string): string =>
  readFileSync(join(ROOT, 'apps/desktop/src-tauri/src', name), 'utf8').replaceAll('\r\n', '\n');

function must(text: string, pattern: RegExp, what: string): string {
  const match = pattern.exec(text);
  if (match?.[1] === undefined) throw new Error(`Abgleich mit der Hülle: ${what} nicht gefunden.`);
  return match[1];
}

/** Liest das Zeilenformat und die Sätze aus den Quellen der Hülle. */
function readShellContract() {
  const datakey = source('datakey.rs');
  const sidecar = source('sidecar.rs');
  const unlock = must(datakey, /(pub fn unlock_lines[\s\S]*?\n\})/, 'unlock_lines');
  must(unlock, /(format!\("\{prefix\}\{\}", base64url\(secret\.as_bytes\(\)\)\))/, 'Aufbau der Schlüsselzeile');
  must(sidecar, /(format!\("\{secret\}\\n\{user\}\\n\{\}\\n\{\}\\n", keys\.key, keys\.keys_file\))/, 'Folge der vier Startzeilen');
  must(datakey, /("kind": "dpapi", "blob": base64\(blob\), "entropy": base64\(entropy\))/, 'Text der neuen keys.json');
  const sentences = must(sidecar, /fn data_fail_sentence[^{]*\{([\s\S]*?)\n\}/, 'data_fail_sentence');
  return {
    recoveryPrefix: must(unlock, /"recovery" => "([^"]*)"/, 'Präfix für den Wiederherstellungsschlüssel'),
    unlockKeysLine: must(unlock, /keys_file: "([^"]*)"/, 'vierte Zeile beim Entsperren'),
    inputFailures: [...must(sidecar, /fn is_input_failure[^{]*\{\s*matches!\(token, ([^)]*)\)/, 'is_input_failure').matchAll(/"(\w+)"/g)].map((m) => m[1]!),
    sentences: new Map([...sentences.matchAll(/"(\w+)" => "([^\n]*)",\n/g)].map((m) => [m[1]!, m[2]!])),
    noWayOut: must(datakey, /if !has_password && !has_recovery \{\s*return Plan::Failed\(\s*"([^"]*)"/, 'Satz ohne Ausweg'),
  };
}

interface Lock {
  create: boolean;
  password: boolean;
  recovery: boolean;
  error: string | null;
  min_password_chars: number;
}

export interface Spawn {
  readonly stdin: string;
  readonly env: NodeJS.ProcessEnv;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Kein freier Port.');
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}

export class RecoveryShell {
  readonly dataHome = mkdtempSync(join(tmpdir(), 'takt-e2e-recovery-'));
  readonly dataDir = appDataDirIn(this.dataHome);
  readonly contract = readShellContract();
  /** Alles, was der Dienst über alle Läufe nach stdout/stderr geschrieben hat. */
  log = '';
  /** Jeder Dienststart mit allem, was er mitbekam. */
  readonly spawns: Spawn[] = [];

  private child: ChildProcess | null = null;
  private exited: Promise<number | null> = Promise.resolve(null);
  private lock: Lock | null = null;
  private serviceExit: { code: number | null; message: string; detail: null } | null = null;
  private secret = '';
  private ports = { api: 0, taskpane: 0 };

  get baseUrl(): string {
    return `http://127.0.0.1:${this.ports.api}/api/v1`;
  }

  get sessionSecret(): string {
    return this.secret;
  }

  get state() {
    return { lock: this.lock, serviceExit: this.serviceExit, running: this.child !== null };
  }

  private async newApplicationStart(): Promise<void> {
    await this.stop();
    this.lock = null;
    this.serviceExit = null;
    this.secret = randomBytes(32).toString('hex');
    this.ports = { api: await freePort(), taskpane: await freePort() };
  }

  /** Allererster Start mit Schlüsselspeicher (`Plan::Ready`): neuer Datenschlüssel samt neuer `keys.json`. */
  async firstStart(dataKey: Buffer): Promise<void> {
    await this.newApplicationStart();
    if (existsSync(join(this.dataDir, 'keys.json'))) throw new Error('Kein erster Start: keys.json ist schon da.');
    const keysText = JSON.stringify({
      version: 1,
      wraps: [{ kind: 'dpapi', blob: randomBytes(48).toString('base64'), entropy: randomBytes(16).toString('base64') }],
      recovery: { confirmed: false },
    });
    this.startService(dataKey.toString('hex'), keysText);
    await this.waitUntilReady();
  }

  /** Neustart bei verlorenem Schlüsselspeicher: `plan_with`, wenn `unprotect` scheitert. Ein Datenschlüssel existiert hier nicht. */
  async startWithoutKeystore(): Promise<void> {
    await this.newApplicationStart();
    const doc = JSON.parse(readFileSync(join(this.dataDir, 'keys.json'), 'utf8')) as { wraps: { kind: string }[] };
    const password = doc.wraps.some((wrap) => wrap.kind === 'password');
    const recovery = doc.wraps.some((wrap) => wrap.kind === 'recovery');
    if (!password && !recovery) {
      this.serviceExit = { code: null, message: this.contract.noWayOut, detail: null };
      return;
    }
    this.lock = { create: false, password, recovery, error: null, min_password_chars: 8 };
  }

  /** `takt_unlock` für den Wiederherstellungsschlüssel. Kehrt wie die Hülle zurück, ohne auf den Dienst zu warten. */
  unlockRecovery(input: string): void {
    const lock = this.lock;
    if (lock === null) throw new Error('SuperTakt wartet auf keine Eingabe.');
    if (!lock.recovery) throw new Error('Diese Art der Eingabe ist hier nicht vorgesehen.');
    this.lock = null;
    this.startRecoveryAttempt(input, lock);
  }

  /** Die Zeilen aus `unlock_lines("recovery", …)` an den Dienst, ohne Rücksicht darauf, ob die Hülle das anböte. */
  startRecoveryAttempt(input: string, lockToRestore: Lock | null = null): void {
    const secret = input.replace(/^[\r\n]+|[\r\n]+$/g, '');
    if (secret === '') throw new Error('Bitte etwas eingeben.');
    const keyLine = `${this.contract.recoveryPrefix}${Buffer.from(secret, 'utf8').toString('base64url')}`;
    this.startService(keyLine, this.contract.unlockKeysLine, lockToRestore);
  }

  private startService(keyLine: string, keysLine: string, lockToRestore: Lock | null = null): void {
    const env: NodeJS.ProcessEnv = {
      ...isolatedAppDataEnv(this.dataHome),
      TAKT_E2E_API_PORT: String(this.ports.api),
      TAKT_E2E_TASKPANE_PORT: String(this.ports.taskpane),
    };
    const stdin = `${this.secret}\n${WINDOWS_USER}\n${keyLine}\n${keysLine}\n`;
    this.spawns.push({ stdin, env });
    const child = spawn(process.execPath, ['tests/e2e/support/recovery-entry.ts'], { cwd: ROOT, env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;
    let output = '';
    const collect = (chunk: Buffer): void => {
      output += chunk.toString('utf8');
      this.log += chunk.toString('utf8');
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.stdin.on('error', () => undefined);
    // `close` statt `exit`: Erst dann ist die Ausgabe vollständig gelesen.
    this.exited = new Promise((resolve) => {
      child.once('close', (code) => {
        if (this.child === child) {
          this.child = null;
          const token = /data_protection reason=([a-z_]+)/.exec(output)?.[1];
          if (code === 77 && token !== undefined && this.contract.inputFailures.includes(token) && lockToRestore !== null) {
            this.lock = { ...lockToRestore, error: this.contract.sentences.get(token) ?? null };
          } else {
            const message = (token === undefined ? undefined : this.contract.sentences.get(token)) ?? 'Der lokale Dienst wurde beendet.';
            this.serviceExit = { code, message, detail: null };
          }
        }
        resolve(code);
      });
    });
    // `stdin` bleibt offen: Sein Ende beendet den Dienst (`watchParentLink`).
    child.stdin.write(stdin);
  }

  /** Wartet auf den Ausgang eines Starts: bereit oder beendet (mit Code). */
  async outcome(): Promise<{ ready: true } | { ready: false; code: number | null }> {
    let code: number | null | undefined;
    void this.exited.then((value) => (code = value));
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (code !== undefined) return { ready: false, code };
      const response = await fetch(`${this.baseUrl}/health`, {
        headers: { Origin: WEB_BASE_URL, [TOKEN_HEADER]: this.secret },
      }).catch(() => null);
      if (response?.ok === true) return { ready: true };
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('Der Dienst war nach 30 Sekunden weder bereit noch beendet.');
  }

  private async waitUntilReady(): Promise<void> {
    const result = await this.outcome();
    if (!result.ready) throw new Error(`Der Dienst endete beim Start mit Code ${String(result.code)}.\n${this.log}`);
  }

  async api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: { Origin: WEB_BASE_URL, [TOKEN_HEADER]: this.secret, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}: ${await response.text()}`);
    return ((await response.json()) as { data: T }).data;
  }

  /** Wie `sidecar.rs`: `kill`, kein Gelegenheit zum Aufräumen. */
  async stop(): Promise<void> {
    const child = this.child;
    if (child === null) return;
    this.child = null;
    child.kill('SIGKILL');
    await this.exited;
  }

  async dispose(): Promise<void> {
    await this.stop();
    rmSync(this.dataHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  /** Prüfsumme **jeder** Datei im Datenordner (also auch `-wal`, `-shm`, falls vorhanden). Nur bei beendetem Dienst. */
  checksums(): Record<string, string> {
    if (this.child !== null) throw new Error('Prüfsummen nur bei beendetem Dienst.');
    return Object.fromEntries(
      this.files().map((file) => [relative(this.dataDir, file), createHash('sha256').update(readFileSync(file)).digest('hex')]),
    );
  }

  files(dir = this.dataHome): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? this.files(path) : [path];
    });
  }

  /** Hängt die Nachbildung an die Seite. Die Befehle laufen in diesem Prozess. */
  async attach(page: Page): Promise<void> {
    await page.exposeFunction('__req058Invoke', (command: string, args: Record<string, unknown>): unknown => {
      switch (command) {
        case 'takt_service_handshake':
          return { base_url: this.baseUrl, header_name: TOKEN_HEADER, secret: this.secret };
        case 'takt_os_user':
          return { name: WINDOWS_USER, qualified_name: null, source: 'windows', trusted: true };
        case 'takt_shell_state':
          return { directory: null, problems: [], service_exit: this.serviceExit, lock: this.lock };
        case 'takt_unlock':
          if (args['kind'] !== 'recovery') throw new Error('Diese Nachbildung kennt nur den Wiederherstellungsschlüssel.');
          this.unlockRecovery(String(args['secret']));
          return null;
        case 'takt_idle_activity':
          // Keine Inaktivitätserkennung: nicht Gegenstand dieses Weges.
          return { supported: false, sampledAtMs: Date.now(), lastInputAtMs: Date.now(), periods: [] };
        case 'takt_timer_signal':
          return null;
        case 'takt_installed_version':
          return '9999.0.0';
        default:
          throw new Error(`Diese Nachbildung der Hülle kennt den Befehl „${command}" nicht.`);
      }
    });
    await page.addInitScript(() => {
      const scope = globalThis as unknown as Record<string, unknown>;
      scope['__TAURI_INTERNALS__'] = {
        invoke: (command: string, args?: unknown) =>
          (scope['__req058Invoke'] as (c: string, a: unknown) => Promise<unknown>)(command, args ?? {}),
        transformCallback: () => {
          throw new Error('Diese Nachbildung der Hülle unterstützt keine Ereignisse.');
        },
      };
    });
  }
}

/**
 * The real service for the integration stage: composed app, full guard chain (host, origin,
 * token), encrypted database file and token file in a throwaway folder, served over HTTP on a
 * free loopback port.
 *
 * Stand-ins (everything else is product code):
 * - clock: a settable date instead of the system clock,
 * - data key: random bytes instead of the OS keystore that the Tauri shell reads,
 * - session secret and Windows user: invented values instead of the shell's stdin lines,
 * - logger: silent.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DataKeyService, ensureKeysFile } from '../../../apps/local-api/src/access/data-key.ts';
import { databaseFilePath, tokenFilePath } from '../../../apps/local-api/src/access/paths.ts';
import { createFileTokenStore } from '../../../apps/local-api/src/access/token-store.ts';
import { compose, type Composition } from '../../../apps/local-api/src/composition.ts';
import type { Logger } from '../../../apps/local-api/src/logger.ts';

/** Invented session secret; the real one is created by the Tauri shell. */
export const SESSION_SECRET = 'integration-session-secret-0123456789abcdef';
export const WINDOWS_USER = 'test.benutzer';
export const START_TIME = '2026-03-10T09:00:00.000Z';

// The service's own HTTP adapter, resolved by package name from where the service declares it.
const { createAdaptorServer } = createRequire(
  new URL('../../../apps/local-api/package.json', import.meta.url),
)('@hono/node-server') as {
  createAdaptorServer(options: {
    fetch(request: Request, env: object): Response | Promise<Response>;
  }): Server;
};

const quiet: Logger = {
  request: () => undefined,
  lifecycle: () => undefined,
};

export interface TestClock {
  now(): Date;
  set(iso: string): void;
  advance(seconds: number): void;
}

export function testClock(start = START_TIME): TestClock {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    set: (iso) => {
      current = new Date(iso).getTime();
    },
    advance: (seconds) => {
      current += seconds * 1000;
    },
  };
}

export interface IntegrationService {
  /** `http://127.0.0.1:<free port>` */
  readonly origin: string;
  readonly clock: TestClock;
  /** Throwaway app data folder; `<dir>/exports` exists and may be chosen as export target. */
  readonly dir: string;
  readonly exportDirectory: string;
  readonly databaseFile: string;
  /** The running composition; used to read the database independently of any response. */
  readonly composition: Composition;
  /** Reads rows straight from the open database. */
  rows<T = Record<string, unknown>>(sql: string, ...params: (string | number)[]): T[];
  /** Stops the service (server and database) and composes it anew on the same folder and key. */
  restart(): Promise<void>;
  stop(): Promise<void>;
}

export async function startIntegrationService(): Promise<IntegrationService> {
  const dir = await mkdtemp(join(tmpdir(), 'takt-integration-'));
  const exportDirectory = join(dir, 'exports');
  await mkdir(exportDirectory);

  const clock = testClock();
  const dataKey = randomBytes(32);
  const keys = ensureKeysFile(
    dir,
    JSON.stringify({
      version: 1,
      wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
      recovery: { confirmed: false },
    }),
  );
  const databaseFile = databaseFilePath(dir);

  async function boot() {
    let app: Composition['app'] | null = null;
    let composition: Composition | null = null;
    // The port must be known before composing: the host check compares against it.
    const server = createAdaptorServer({ fetch: (request, env) => app!.fetch(request, env) });
    const close = async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      composition?.database!.close();
    };

    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      const { port } = server.address() as AddressInfo;

      const dataKeys = new DataKeyService(dir, dataKey, keys);
      composition = compose({
        port,
        store: createFileTokenStore(tokenFilePath(dir), dataKeys.protector),
        sessionSecret: SESSION_SECRET,
        windowsUser: WINDOWS_USER,
        logger: quiet,
        clock: () => clock.now(),
        timeZone: 'Europe/Berlin',
        databaseLocation: databaseFile,
        appDataDir: dir,
        dataKeys,
      });
      await composition.database!.migrations.migrateToLatest();
      await composition.tokens.load(clock.now());
      app = composition.app;
      return { composition, origin: `http://127.0.0.1:${port}`, close };
    } catch (error) {
      // Leave nothing open behind a failed start; the original error is the one that counts.
      await close().catch(() => undefined);
      throw error;
    }
  }

  // A failed start (for example a full disk) must not leave the folder behind.
  let running: Awaited<ReturnType<typeof boot>> | null = await boot().catch(async (error: unknown) => {
    await rm(dir, { recursive: true, force: true });
    throw error;
  });
  const current = () => {
    if (running === null) throw new Error('The service is stopped.');
    return running;
  };

  return {
    get origin() {
      return current().origin;
    },
    get composition() {
      return current().composition;
    },
    clock,
    dir,
    exportDirectory,
    databaseFile,
    rows<T>(sql: string, ...params: (string | number)[]) {
      return current()
        .composition.database!.connection.prepare(sql)
        .all(...params) as T[];
    },
    async restart() {
      await current().close();
      running = null;
      running = await boot();
    },
    async stop() {
      await running?.close();
      running = null;
      await rm(dir, { recursive: true, force: true });
    },
  };
}

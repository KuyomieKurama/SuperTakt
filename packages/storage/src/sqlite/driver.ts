/**
 * SuperTakt — der SQLite-Treiber (REQ-020, REQ-026 D1/D2; löst E-035 ab).
 *
 * `better-sqlite3-multiple-ciphers` 13.2.0 (SQLite3 Multiple Ciphers, Schema
 * SQLCipher v4) ersetzt `node:sqlite`. `node:sqlite` hat keinen Codec: ein
 * `PRAGMA key` wird dort **stillschweigend angenommen und verschlüsselt nichts**
 * (Spike REQ-020 Q9, Beleg `evidence/q9-node-sqlite-pragma-key.txt`). Wer den
 * Treiber zurücktauscht, erhielte falsche Sicherheit — deshalb prüft
 * {@link openRawDatabase} nach dem Schlüsselschritt, dass die Datei auf dem
 * Datenträger wirklich keinen Klartextkopf trägt.
 *
 * ## Warum es diese Schicht gibt
 *
 * `packages/storage` und seine Tests sind gegen die Form von `node:sqlite`
 * geschrieben. Der Treiber weicht an vier gemessenen Stellen ab (Spike Q3,
 * `evidence/q3-differences.txt`); jede ist hier aufgefangen, damit
 * `errors.ts`, `migration.ts` und alle Ports unverändert bleiben:
 *
 *  - **D1 Fehler:** der Treiber wirft `SqliteError { code: 'SQLITE_CONSTRAINT_UNIQUE' }`;
 *    der Bestand liest `code === 'ERR_SQLITE_ERROR'` und das numerische
 *    `errcode`. {@link translateError} übersetzt über die Tabelle
 *    `sqlite-result-codes.json` (aus `sqlite3.h` des Treibers erzeugt,
 *    `scripts/gen-result-codes.mjs`).
 *  - **D2 Ganzzahlen:** der Treiber liefert Zahlen über 2^53 still gerundet.
 *    Gelesen wird mit `safeIntegers`; {@link narrow} macht daraus Zahlen im
 *    sicheren Bereich und wirft darüber hinaus — nie still falsch.
 *  - **D3 BLOB:** `Buffer` wird zur einfachen `Uint8Array`-Sicht.
 *  - **D4 Anweisungen ohne Spalten:** `get()`/`all()` auf `INSERT` wirft im
 *    Treiber; `node:sqlite` liefert `undefined`/`[]`.
 *
 * ## Das native Addon
 *
 * Im Entwicklungsbetrieb und in den Tests findet das Paket sein Addon selbst
 * (`prebuilds/<plattform>.node`). In der Einzeldatei-Anwendung (SEA) kann
 * `require()` nur eingebaute Module laden; dort übergibt der Dienst das Addon
 * über {@link useNativeBinding} (`apps/local-api/src/native-addon.ts`, Fundort
 * neben der Binärdatei: `native/better_sqlite3.node`).
 */
import BetterSqlite3 from 'better-sqlite3-multiple-ciphers';

import resultCodes from './sqlite-result-codes.json' with { type: 'json' };

/** Eine Verbindung, wie sie die Übernahme- und Prüfwerkzeuge brauchen (Rohform, ohne `node:sqlite`-Anpassung). */
export type { RawStatement };

export type DriverValue = string | number | bigint | null | Uint8Array;

/** Die Zeilenform, die `packages/storage` von `node:sqlite` gewohnt ist. */
export type DriverRow = Record<string, DriverValue>;

interface RawStatement {
  readonly reader: boolean;
  all(...params: unknown[]): Record<string, unknown>[];
  get(...params: unknown[]): Record<string, unknown> | undefined;
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  safeIntegers(enable?: boolean): RawStatement;
  raw(enable?: boolean): RawStatement;
  iterate(...params: unknown[]): IterableIterator<unknown>;
}

/** Was der Treiber an einer Verbindung bietet — nur, was dieses Paket braucht. */
export interface RawDatabase {
  readonly open: boolean;
  prepare(sql: string): RawStatement;
  exec(sql: string): RawDatabase;
  close(): RawDatabase;
  pragma(source: string, options?: { simple?: boolean }): unknown;
  function(
    name: string,
    options: { deterministic?: boolean; directOnly?: boolean; varargs?: boolean },
    fn: (...args: never[]) => unknown,
  ): RawDatabase;
}

type RawConstructor = new (path: string, options?: Record<string, unknown>) => RawDatabase;

const Driver = BetterSqlite3 as unknown as RawConstructor;

let nativeBinding: object | undefined;

/**
 * Setzt das bereits geladene Addon (nur in der SEA nötig). `undefined` stellt
 * die Suche des Pakets wieder her — der Grund, warum die Tests das prüfen können.
 */
export function useNativeBinding(binding: object | undefined): void {
  nativeBinding = binding;
}

const CODES = resultCodes as Readonly<Record<string, number>>;

/** D1. Ein Treiberfehler in der Form von `node:sqlite`; alles andere geht unverändert durch. */
export function translateError(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return error;
  const candidate = error as { name?: unknown; code?: unknown; message?: unknown };
  if (candidate.name !== 'SqliteError') return error;
  if (typeof candidate.code !== 'string' || typeof candidate.message !== 'string') return error;
  const translated = new Error(candidate.message) as Error & {
    code: string;
    errcode: number | undefined;
    errstr: string;
    sqliteCode: string;
  };
  translated.code = 'ERR_SQLITE_ERROR';
  translated.errcode = CODES[candidate.code];
  translated.errstr = candidate.code;
  // Der ursprüngliche Schlüssel bleibt für die Diagnose (z. B. SQLITE_NOTADB beim falschen Schlüssel).
  translated.sqliteCode = candidate.code;
  return translated;
}

/** Führt `fn` aus und übersetzt einen Treiberfehler (D1). */
export function guard<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    throw translateError(error);
  }
}

/** D2. Innerhalb des sicheren Bereichs eine Zahl, darüber ein lauter Fehler. */
export function narrow(value: unknown): unknown {
  if (typeof value !== 'bigint') return value;
  if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
    return Number(value);
  }
  const error = new RangeError(
    `Der Wert ist zu groß für eine JavaScript-Zahl: ${value}`,
  ) as RangeError & { code: string };
  error.code = 'ERR_OUT_OF_RANGE';
  throw error;
}

/** D3. Eine einfache `Uint8Array`-Sicht über denselben Speicher (keine Kopie). */
function plainBytes(value: unknown): unknown {
  return Buffer.isBuffer(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : value;
}

function rowOut(row: Record<string, unknown> | undefined): DriverRow | undefined {
  if (row === undefined) return undefined;
  const out = Object.create(null) as DriverRow;
  for (const key of Object.keys(row)) out[key] = plainBytes(narrow(row[key])) as DriverValue;
  return out;
}

export interface RunnableStatement {
  all(...params: readonly DriverValue[]): DriverRow[];
  get(...params: readonly DriverValue[]): DriverRow | undefined;
  run(...params: readonly DriverValue[]): { changes: number; lastInsertRowid: number | bigint };
}

/** D2–D4 über einer vorbereiteten Anweisung des Treibers. */
export function runnable(statement: RawStatement): RunnableStatement {
  statement.safeIntegers(true);
  return {
    all: (...params) =>
      guard(() => {
        if (!statement.reader) {
          statement.run(...params);
          return [];
        }
        return statement.all(...params);
      }).map((row) => rowOut(row) as DriverRow),
    get: (...params) =>
      guard(() => {
        if (!statement.reader) {
          statement.run(...params);
          return undefined;
        }
        return rowOut(statement.get(...params));
      }),
    run: (...params) => {
      const result = guard(() => statement.run(...params));
      return { changes: result.changes, lastInsertRowid: result.lastInsertRowid };
    },
  };
}

/** Die Länge des Datenschlüssels in Bytes (AES-256, SQLCipher v4). */
export const DATA_KEY_BYTES = 32;

/** Der Schlüssel, mit dem eine Datei geöffnet wird. Nie ein Passwort — das Passwort wird vorher abgeleitet. */
export interface DatabaseKey {
  readonly key: Uint8Array;
}

/**
 * Wendet Verfahren und Schlüssel an. Muss die **erste** Anweisung der Verbindung sein.
 *
 * Der Rohschlüsselweg (`x'<hex>'`) überspringt die Passwortableitung des
 * Treibers; das Salz steht im Dateikopf. Der Hexwert steht nur in dieser
 * Zeichenkette und wird nirgends protokolliert.
 */
export function applyKey(db: RawDatabase, { key }: DatabaseKey): void {
  if (key.length !== DATA_KEY_BYTES) throw new Error('Der Datenschlüssel muss 32 Bytes lang sein.');
  db.pragma("cipher = 'sqlcipher'");
  db.pragma('legacy = 4');
  db.pragma(`key = "x'${Buffer.from(key).toString('hex')}'"`);
}

/**
 * Öffnet eine Datei oder `:memory:` und setzt — bei einer Datei und mit
 * Schlüssel — das Verfahren. Der erste Lesezugriff beweist den Schlüssel: ein
 * falscher Schlüssel und eine Klartextdatei enden gleich in `SQLITE_NOTADB`.
 *
 * `:memory:` bleibt unverschlüsselt: SQLite3MC verweigert dort einen Schlüssel,
 * und die Datenbank erreicht nie einen Datenträger. Im Betrieb ist die echte
 * Datenbank immer eine Datei.
 */
export function openRawDatabase(
  location: string,
  encryption: DatabaseKey | null,
  options: { readonly busyTimeoutMs?: number } = {},
): RawDatabase {
  const db = guard(
    () =>
      new Driver(location, {
        ...(nativeBinding === undefined ? {} : { nativeBinding }),
        ...(options.busyTimeoutMs === undefined ? {} : { timeout: options.busyTimeoutMs }),
      }),
  );
  try {
    const onDisk = location !== ':memory:' && location !== '';
    if (encryption !== null && onDisk) applyKey(db, encryption);
    guard(() => db.prepare('SELECT count(*) FROM sqlite_master').get());
  } catch (error) {
    try {
      db.close();
    } catch {
      /* Der ursprüngliche Fehler ist der, der zählt. */
    }
    throw translateError(error);
  }
  return db;
}

type UserFunction = (...args: never[]) => unknown;

/**
 * Eine `node:sqlite`-förmige Verbindung über dem Treiber.
 *
 * Gedacht für Tests, Prüfskripte und die Wiederherstellung — **nicht** für
 * den Betrieb (der geht über `openConnection`). Eine Datei wird nur
 * verschlüsselt, wenn ein Schlüssel angegeben ist.
 */
export class DatabaseSync {
  readonly #db: RawDatabase;

  constructor(location: string, options?: { readonly key?: Uint8Array }) {
    this.#db = openRawDatabase(location, options?.key === undefined ? null : { key: options.key });
  }

  exec(sql: string): void {
    guard(() => this.#db.exec(sql));
  }

  prepare(sql: string): RunnableStatement {
    return runnable(guard(() => this.#db.prepare(sql)));
  }

  function(
    name: string,
    options: { readonly deterministic?: boolean; readonly directOnly?: boolean },
    fn: UserFunction,
  ): void {
    this.#db.function(name, { ...options }, fn);
  }

  close(): void {
    this.#db.close();
  }
}

export type StatementSync = RunnableStatement;

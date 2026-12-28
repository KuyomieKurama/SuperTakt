import { join } from 'node:path';

import type { Hono } from 'hono';

import {
  createBackupFilesPort,
  createClockPort,
  createFilePort,
  createSystemPort,
  createVersionCheckStatePort,
  openDatabase,
  toTimestamp,
  type OpenedDatabase,
} from '@takt/storage';

import { createApp } from './app.ts';
import { nodeSecretDigest, type SecretDigestPort } from './access/crypto.ts';
import { createAttachmentBlobPort } from './access/attachment-store.ts';
import type { DataKeyService } from './access/data-key.ts';
import { createDirectoryInsightPort } from './access/export-directory.ts';
import { createNoticeBoard, type NoticeBoard } from './access/notices.ts';
import { EMPTY_THROTTLE } from './access/throttle.ts';
import { createTokenService, type TokenService } from './access/token-service.ts';
import type { TokenStorePort } from './access/token-store.ts';
import { LAST_USED_PERSIST_INTERVAL_MS } from './config.ts';
import { createLogger, type Logger } from './logger.ts';
import type { AccessRuntime } from './runtime.ts';
import type { TaktEnv } from './http/guards.ts';
import type { AppContext } from './context.ts';
import { BACKUP_FOLDER } from './features/backup/backup.ts';
import type { ExportFaultInjection } from './features/export/export.ts';
import { createVersionChecker, type VersionChecker } from './features/version/version.ts';
import type { ReleaseSourcePort } from './features/version/source.ts';

export interface CompositionOptions {
  readonly port: number;
  readonly store: TokenStorePort;
  /**
   * Das Sitzungsgeheimnis im Klartext. Es wird hier **einmal** zu einem Abdruck
   * verrechnet und danach nicht mehr aufbewahrt — auch nicht im Zusammenbau.
   */
  readonly sessionSecret: string | null;
  /**
   * Windows-Benutzername aus der zweiten `stdin`-Zeile (E-042). Ohne Vorgabe:
   * Ein stiller Rückfall auf `USERNAME` oder auf eine leere Zeichenkette wäre
   * genau der Weg, auf dem fremde Arbeitszeit unter falschem Namen in eine
   * Abrechnung gelangt (B-8.1).
   */
  readonly windowsUser: string;
  readonly digest?: SecretDigestPort;
  readonly logger?: Logger;
  readonly notices?: NoticeBoard;
  readonly clock?: () => Date;
  /**
   * Pfad der Datenbankdatei oder `':memory:'`.
   *
   * Ohne Angabe wird **keine** geöffnet, und die Fachrouten hängen nicht. Das
   * ist der Zustand, in dem der Nachweispfad des Zugriffsverfahrens läuft: Er
   * prüft die Kette, nicht den Datenpfad.
   */
  readonly databaseLocation?: string;
  /**
   * Wo die Bildkopien der Anhänge liegen — das Anwendungsdatenverzeichnis
   * (E-018, E-071 Punkt 2, A-A-17).
   *
   * Er kommt aus dem Zusammenbau und nie aus einer Anfrage, genau wie
   * `databaseLocation` (B-1.6 Punkt 1). **Ohne Angabe gibt es keinen Ort**,
   * und dann gibt es keine Bildanhänge: `copyImage` antwortet mit
   * `write_failed` („Das Bild konnte nicht abgelegt werden."), `readImage`
   * mit `bad_name`. Das ist der Zustand jedes Prüfpfads mit `':memory:'` —
   * eine Antwort und kein Wurf.
   *
   * Seit T-159 nicht mehr `unreadable`: Dieser Satz sagte „Diese Datei lässt
   * sich nicht lesen." über eine Datei, die tadellos ist.
   */
  readonly appDataDir?: string;
  /** Datenordner der Fassungen bis v0.5.6; Zeilen von damals nennen E-Mail-Dateien mit dem Pfad dorthin (REQ-072). */
  readonly legacyAppDataDir?: string;
  /**
   * Datenschlüssel und Halter dazu (REQ-026). Gesetzt: Die Datenbank wird mit dem Schlüssel geöffnet (SQLCipher v4),
   * Bildkopien, E-Mail-Dateien und Archive laufen über den Halter. Ohne Angabe: Klartext — nur für Prüfpfade und Tests.
   */
  readonly dataKeys?: DataKeyService;
  /** Zeitzone für die Tagesgruppierung des Exports (E-025). */
  readonly timeZone?: string;
  /**
   * Für den Prüfpfad: ein Haken mitten im Exportlauf.
   *
   * Er ist über keine Anfrage erreichbar und wird ausschließlich hier gesetzt.
   * Begründung, warum er im Erzeugnis steht, in `features/export/export.ts`.
   */
  readonly exportFaults?: ExportFaultInjection;
  /**
   * Woher die zuletzt veröffentlichte Fassung kommt (E-066 Punkt 1).
   *
   * Ohne Angabe: die feste Adresse im Erzeugnis (A-V-1). Dieser Parameter ist
   * die **prüfbare Naht** und kein Regler: Er liegt im Prozess, wie jeder
   * andere Port dieses Zusammenbaus, und ist von außen nicht erreichbar — nicht
   * über eine Route, nicht über eine Einstellung, nicht über eine
   * Umgebungsvariable, nicht über ein Argument (der Sidecar kennt keine,
   * B-1.6 Punkt 1). `proof:release-safety` misst, dass im ausgelieferten
   * Zusammenbau kein Weg zu einer anderen Adresse führt.
   */
  readonly releaseSource?: ReleaseSourcePort;
}

export interface Composition {
  readonly runtime: AccessRuntime;
  readonly app: Hono<TaktEnv>;
  readonly tokens: TokenService;
  /** `null`, wenn keine Datenbank geöffnet wurde. Dann hängen keine Fachrouten. */
  readonly database: OpenedDatabase | null;
  readonly context: AppContext | null;
  /**
   * Die Versionsprüfung (E-069). **Gebaut, aber nicht gestartet.**
   *
   * `compose()` stellt keine Verbindung nach außen her — kein Nachweispfad und
   * kein Prüffall, der den Dienst zusammenbaut, sendet dadurch ein
   * Lebenszeichen (R-19 Punkt 3). Wer eine Anfrage will, ruft `start()`, und
   * das tut genau eine Stelle: `main.ts`.
   */
  readonly versionCheck: VersionChecker;
}

export function compose(options: CompositionOptions): Composition {
  const digest = options.digest ?? nodeSecretDigest;
  const logger = options.logger ?? createLogger();
  const notices = options.notices ?? createNoticeBoard();
  const clock = options.clock ?? (() => new Date());

  const tokens = createTokenService({
    store: options.store,
    digest,
    notices,
    lastUsedPersistIntervalMs: LAST_USED_PERSIST_INTERVAL_MS,
  });

  const runtime: AccessRuntime = {
    port: options.port,
    digest,
    tokens,
    sessionFingerprint: options.sessionSecret === null ? null : digest.digest(options.sessionSecret),
    windowsUser: options.windowsUser,
    notices,
    logger,
    clock,
    throttle: EMPTY_THROTTLE,
  };

  // Die Speicherung. Der Pfad kommt aus dem Anwendungsdatenverzeichnis (E-018)
  // und nie aus einer Anfrage oder einem Argument (B-1.6 Punkt 1).
  const clockPort = createClockPort(clock);

  const database =
    options.databaseLocation === undefined
      ? null
      : openDatabase({
          location: options.databaseLocation,
          now: () => clockPort.now(),
          ...(options.dataKeys === undefined || options.databaseLocation === ':memory:'
            ? {}
            : { encryption: { key: options.dataKeys.databaseKey() } }),
          ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
        });

  const context: AppContext | null =
    database === null
      ? null
      : {
          transactions: database.transactions,
          clock: clockPort,
          files: createFilePort(),
          timerRecovery: { entryId: null },
          directories: createDirectoryInsightPort(),
          // Die Bildkopien der Anhänge (E-071 Punkt 2). Derselbe Ort wie der
          // Bestand und dieselben Rechten (E-018, A-A-17); ohne Angabe kein
          // Ort und damit keine Bildanhänge.
          // Der Protokollschreiber ist derselbe wie überall. Er ist hier kein
          // Beiwerk: Ein Fehlschlag beim Entfernen einer Bildkopie hat keinen
          // anderen Empfänger (T-159, A-A-18).
          attachmentBlobs: createAttachmentBlobPort(options.appDataDir ?? null, logger, options.dataKeys?.protector ?? null, options.legacyAppDataDir ?? null),
          ...(options.dataKeys === undefined ? {} : { dataKeys: options.dataKeys }),
          // REQ-028: Die Sicherungen liegen im Datenordner. Ohne Datenordner (`:memory:`, Prüfpfade) gibt es sie nicht.
          ...(options.appDataDir === undefined
            ? {}
            : {
                backups: {
                  directory: join(options.appDataDir, BACKUP_FOLDER),
                  files: createBackupFilesPort(),
                  timeZone: options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
                },
              }),
          // Derselbe Protokollschreiber, den auch der Blob-Port bekommt. Er
          // steht im Zusammenhang für den einen Fall, den kein Adapter melden
          // kann: eine Entfernung, die **unterbleibt**, weil die
          // Eigentümerfrage nicht beantwortbar war (T-320, `context.ts`).
          logger,
          // E-010, E-042: Der Windows-Benutzername kommt über die zweite
          // `stdin`-Zeile herein und wird von hier bis in `export_run` und
          // `export_audit` durchgereicht. Es gibt auf dem ganzen Weg keine
          // Stelle, an der ein Aufrufer ihn setzen könnte — kein
          // Anwendungsfall nimmt ihn als Argument, keine Route liest ihn aus
          // einem Rumpf (B-8.1).
          // Der zweite Wert ist der Ort des Bestands (E-018, R-13). Er kommt
          // aus demselben Zusammenbau wie die geöffnete Datenbank und aus
          // keiner Anfrage; `':memory:'` heißt „kein Ort" und nicht „hier".
          system: createSystemPort(
            options.windowsUser,
            options.databaseLocation === ':memory:' ? null : (options.databaseLocation ?? null),
          ),
          ...(options.exportFaults === undefined ? {} : { exportFaults: options.exportFaults }),
        };

  /*
   * Die Versionsprüfung (A-18.2, E-069).
   *
   * ===========================================================================
   * Was sie über den Bestand weiß — und was davon eine Sperre ist
   * ===========================================================================
   *
   * Hier stand bis T-279: „Sie hängt an keiner Datenbank." **Was sie weiß,
   * liegt weiterhin im Arbeitsspeicher** — die zuletzt gemeldete Fassung, der
   * Zustand `unknown`/`known`, der Bezugspunkt des harten Bodens —, und was
   * übersprungen wurde, ist eine Einstellung wie jede andere und wird über
   * `/settings` gelesen.
   *
   * **Ein Wert geht in den Bestand: der Zeitpunkt der letzten Anfrage**
   * (`app_setting.last_version_check_at`, Migration 0022). Er ist seit T-285
   * eine **Tatsache** und keine Sperre: Er wird vor jeder ausgehenden Anfrage
   * geschrieben, nimmt am Round-Trip der Datensicherung teil (A-20.4) und wird
   * von keinem Betriebspfad zurückgelesen.
   *
   * Zwischen T-279 und T-285 wurde er gelesen und hielt den Boden über einen
   * Neustart hinweg. Das ist zurückgenommen, und zwar nicht als Nachlässigkeit:
   * Ein Programmstart prüft immer einmal (A-18.11 in der Lesart von T-285),
   * weil der Neustart die einzige Selbsthilfe des Benutzers ist, wenn die
   * Prüfung nicht greift. Die Verdrahtung unten hat deshalb **kein `read`**.
   *
   * ===========================================================================
   * Warum die Anbindung optional ist
   * ===========================================================================
   *
   * Weil `compose()` **ohne** Datenbank läuft: Fehlt `databaseLocation`, ist
   * `database` hier `null` — so fahren `proof:openapi` und
   * `proof:route-policy`. Ohne Port wird der Zeitpunkt nirgends gemerkt, und am
   * Verhalten der Prüfung ändert das nichts.
   *
   * ===========================================================================
   * Was hier ausdrücklich **nicht** entsteht
   * ===========================================================================
   *
   * Keine Route, kein Feld, keine Auskunft. Der Wert wandert von hier in genau
   * eine Richtung — vom Prüfer in die Tabelle. `GET /settings` kennt ihn nicht,
   * `PATCH /settings` kann ihn nicht setzen (A-V-14′, A-18.11).
   *
   * Der Adapter ist **hier** und nicht im Prüfer: Er ist die einzige Stelle,
   * die beide Seiten kennt — die `Date` des Prüfers und die eine
   * Zeitstempelform, die das Schema annimmt.
   */
  const versionCheckState = database === null ? null : createVersionCheckStatePort(database.connection);

  const versionCheck = createVersionChecker({
    logger,
    now: clock,
    ...(options.releaseSource === undefined ? {} : { source: options.releaseSource }),
    ...(versionCheckState === null
      ? {}
      : {
          store: {
            write: (at: Date) => versionCheckState.recordCheck(toTimestamp(at)),
          },
          enabled: {
            isEnabled: () => versionCheckState.isEnabled(),
          },
        }),
  });

  return {
    runtime,
    app: createApp(runtime, {
      ...(context === null ? {} : { context }),
      versionState: () => versionCheck.current(),
    }),
    tokens,
    database,
    context,
    versionCheck,
  };
}

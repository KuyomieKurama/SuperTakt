/** Das Sitzungsgeheimnis bleibt im Speicher und gehört weder in Browser-Speicher noch URLs.
 * CSP-Ausnahme: `style-src unsafe-inline` erlaubt dynamische Elementstile für Positionen und Größen; `script-src` bleibt ohne diese Freigabe.
 * Rust-Befehle und Antworttypen müssen mit dieser Schnittstelle übereinstimmen. */

import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { parseIdleActivity, type IdleActivity } from './idleActivity';
export type { IdleActivity, IdlePeriod } from './idleActivity';

export async function idleActivity(wake?: { enabled: boolean; thresholdMinutes: number }): Promise<IdleActivity> {
  requireShell();
  return parseIdleActivity(await invoke<unknown>('takt_idle_activity', { wake }));
}
import { parseOutlookCertificate, type OutlookCertificateResult } from './outlookCertificate';
export type { OutlookCertificateFacts, OutlookCertificateResult } from './outlookCertificate';

/** Womit sich die Oberfläche beim lokalen Dienst ausweist. */
export interface ServiceHandshake {
  /** Grundadresse aller Routen, etwa `http://127.0.0.1:17843/api/v1`. */
  readonly baseUrl: string;
  /** Name der Kopfzeile, in der der Nachweis steht. */
  readonly headerName: string;
  /** Das Sitzungsgeheimnis dieses Starts. Nie speichern, nie protokollieren. */
  readonly secret: string;
}

/**
 * Der Anmeldename vom Betriebssystem (E-010, A-8.5).
 *
 * Keine Benutzereingabe und keine Einstellung: Der Wert geht in den Export und
 * entscheidet dort mit darüber, wem Arbeitszeit zugerechnet wird. Es gibt
 * bewusst keine Gegenfunktion, die ihn setzt.
 *
 * Denselben Namen bekommt der lokale Dienst beim Start als zweite `stdin`-Zeile
 * (E-042) — er ist dort Pflicht, ohne ihn startet der Dienst nicht. Diese
 * Funktion ist also **nicht** der Weg, auf dem der Wert in den Export gelangt,
 * sondern der Weg, auf dem die Oberfläche ihn anzeigen kann.
 */
export interface OsUser {
  /** Der nackte Anmeldename, etwa `mmueller`. */
  readonly name: string;
  /** Derselbe Name mit Domäne, etwa `KONTOSO\\mmueller`, oder `null`. */
  readonly qualifiedName: string | null;
  /** Der Betriebssystemaufruf, aus dem der Wert stammt. */
  readonly source: string;
  /**
   * Ist der Wert ein Abrechnungswert?
   *
   * Unter Windows ja. Unter Linux und macOS steht hier `false`, weil es dort
   * kein `WindowsUser` gibt und der Wert nur der Entwicklung dient. Die
   * Oberfläche soll ihn dann nicht wie einen Abrechnungswert behandeln.
   */
  readonly trusted: boolean;
}

/** Ablageort der Anwendungsdaten und seine Rechte (E-018, B-7.2). */
export interface DirectoryReport {
  readonly path: string;
  readonly permissionsApplied: boolean;
  readonly permissionsDetail: string;
  /**
   * Netzlaufwerk oder Synchronisierungsordner — sonst `null` (B-7.1, R-13).
   *
   * Klartext: **was** gefunden wurde, mit dem Ordner im Satz. Was der Befund
   * bedeutet und was zu tun ist, ergänzt die Oberfläche.
   */
  readonly syncWarning: string | null;
  /**
   * Der technische Zusatz zum selben Befund (T-020b).
   *
   * Das, was man an die Systembetreuung weitergibt. Steht in der Oberfläche
   * **neben** der Warnung, nie an ihrer Stelle. Immer gesetzt, wenn
   * `syncWarning` gesetzt ist.
   */
  readonly syncDetail: string | null;
}

/**
 * Warum der lokale Dienst nicht mehr läuft.
 *
 * **Die Hülle meldet diesen Fall von sich aus** (T-020b). `sidecar.rs` schreibt
 * den Grund bei `CommandEvent::Terminated` in den Zustand und sendet danach
 * `SHELL_EVENTS.serviceExited` mit genau diesem Inhalt als Nutzlast. Wer darauf
 * hört, braucht keinen regelmäßigen Abruf — und die Sperrmeldung erscheint in
 * dem Moment, in dem sie gilt, statt beim nächsten Abruf.
 *
 * Die Reihenfolge auf der Rust-Seite ist zugesichert: erst `note_exit()`, dann
 * das Ereignis. Ein Empfänger, der daraufhin `shellState()` abruft, findet den
 * Grund dort bereits vor.
 */
export interface ServiceExit {
  readonly code: number | null;
  /**
   * Klartext für die Oberfläche. Enthält nie ein Geheimnis.
   *
   * Der Satz, den der Benutzer zuerst liest — in dem Moment, in dem seine
   * Anwendung nichts mehr speichert. Ohne Portnummer, ohne `stdin`, ohne
   * Beendigungscode: Die stehen im Zusatz und im Feld daneben.
   */
  readonly message: string;
  /**
   * Der technische Zusatz — das, was man weitergibt (T-020b). `null`, wenn es
   * nichts weiterzugeben gibt.
   */
  readonly detail: string | null;
  /** Warum der **Start** gescheitert ist (REQ-072). Fehlt es oder ist es `null`, gibt es keine eigenen Schritte dazu. */
  readonly cause?: StartFailureCause | null;
}

/** Die Ursachen aus `start_failure` in `sidecar.rs`. */
export type StartFailureCause =
  | 'upgrade_failed'
  | 'copy_failed'
  | 'disk_full'
  | 'newer_version'
  | 'busy'
  | 'unopenable';

/**
 * Was beim Start aufgefallen ist. Leer ist der Normalfall.
 *
 * **Wer das anzeigt:** `ShellStatus` aus `apps/web/src/components/ShellStatus.tsx`
 * (T-020). Der Baustein nimmt genau diese Gestalt entgegen, ohne dass
 * `apps/web` von diesem Paket abhängt — die Oberfläche läuft auch im reinen
 * Browser, in dem es die Hülle nicht gibt. Er trennt die drei Zustände nach
 * ihrer Dringlichkeit: `serviceExit` sperrt die Anwendung, `problems` bleibt
 * als Band über der Ansicht stehen, `directory.syncWarning` als ruhiger
 * Dauerhinweis.
 *
 * **Eine Dopplung, die die Oberfläche abfängt:** `lib.rs` legt
 * `directory.sync_warning` zusätzlich in `problems` ab. Das war richtig,
 * solange die Warnung sonst nirgends erschienen wäre; jetzt hat sie einen
 * eigenen Platz. `startupProblems()` filtert sie deshalb aus dieser Liste
 * heraus, damit sie nicht zweimal und nicht unter der zu lauten Überschrift
 * „nicht vollständig gestartet" steht.
 */
export interface ShellState {
  readonly directory: DirectoryReport | null;
  /**
   * Verständliche deutsche Sätze für die Fehleranzeige. Jeder Eintrag ist ein
   * Zustand aus Abschnitt 15 der Spezifikation und gehört sichtbar gemacht —
   * nicht in die Entwicklerkonsole.
   */
  readonly problems: readonly string[];
  readonly serviceExit: ServiceExit | null;
  /**
   * Der Dienst läuft noch nicht, weil der Datenbestand eine Eingabe braucht (REQ-026): ein Passwort, einen
   * Wiederherstellungsschlüssel oder — ohne Schlüsselspeicher des Systems — ein neu gewähltes Passwort.
   * Fehlt das Feld oder ist es `null`, wartet nichts auf den Benutzer.
   */
  readonly lock?: ShellLock | null;
  /** Der Dienst aktualisiert gerade den Datenbestand (REQ-072 U6) und antwortet solange nicht. */
  readonly upgrading?: boolean;
}

/** Was die Hülle vom Benutzer braucht, bevor der Dienst startet. Nie ein Pfad, nie eine Eingabe. */
export interface ShellLock {
  /** Erster Start ohne Schlüsselspeicher: Der Benutzer **wählt** ein Passwort (`password_new`). */
  readonly create: boolean;
  /** Ein Passwort öffnet den Bestand (`password`). */
  readonly password: boolean;
  /** Ein Wiederherstellungsschlüssel öffnet den Bestand (`recovery`). */
  readonly recovery: boolean;
  /** Der letzte Versuch ist gescheitert (ein Satz); sonst `null`. */
  readonly error: string | null;
  /** Kürzeste Länge eines neu gewählten Passworts in Zeichen. */
  readonly minPasswordChars: number;
}

/** Die Art der Eingabe für {@link unlock}. */
export type UnlockKind = 'password' | 'password_new' | 'recovery';

/** Gestalt der Rust-Antworten. Serde liefert `snake_case`. */
interface RawHandshake {
  readonly base_url: string;
  readonly header_name: string;
  readonly secret: string;
}

interface RawOsUser {
  readonly name: string;
  readonly qualified_name: string | null;
  readonly source: string;
  readonly trusted: boolean;
}

interface RawDirectoryReport {
  readonly path: string;
  readonly permissions_applied: boolean;
  readonly permissions_detail: string;
  readonly sync_warning: string | null;
  readonly sync_detail: string | null;
}

interface RawShellState {
  readonly directory: RawDirectoryReport | null;
  readonly problems: readonly string[];
  readonly service_exit: ServiceExit | null;
  readonly lock?: {
    readonly create: boolean;
    readonly password: boolean;
    readonly recovery: boolean;
    readonly error: string | null;
    readonly min_password_chars: number;
  } | null;
  readonly upgrading?: boolean;
}

/**
 * Läuft die Oberfläche in der Hülle?
 *
 * Die Prüfung geht über das von Tauri gesetzte Merkmal am Fenster und nicht
 * über die Herkunft: Die ist je nach Betriebssystem `tauri://localhost` oder
 * `http://tauri.localhost`, und im Entwicklungsbetrieb ist sie
 * `http://localhost:5173` — dieselbe wie ohne Hülle.
 */
export function isShellAvailable(): boolean {
  return typeof globalThis !== 'undefined' && '__TAURI_INTERNALS__' in globalThis;
}

function requireShell(): void {
  if (!isShellAvailable()) {
    throw new Error(
      'Diese Funktion braucht die SuperTakt-Anwendung. Im Browser allein steht sie nicht zur Verfügung.',
    );
  }
}

/** Adresse und Nachweis des lokalen Dienstes. */
export async function serviceHandshake(): Promise<ServiceHandshake> {
  requireShell();
  const raw = await invoke<RawHandshake>('takt_service_handshake');
  return { baseUrl: raw.base_url, headerName: raw.header_name, secret: raw.secret };
}

/**
 * Der Anmeldename vom Betriebssystem.
 *
 * Bei jedem Bedarf neu fragen und **nicht** zwischenspeichern: B-8.2 Punkt 1
 * verlangt eine Abfrage zum Exportzeitpunkt, keinen gehaltenen Wert. Ein
 * zwischengespeicherter Wert ist ab dem Zwischenspeichern Anwendungszustand
 * und damit änderbar.
 */
export async function osUser(): Promise<OsUser> {
  requireShell();
  const raw = await invoke<RawOsUser>('takt_os_user');
  return {
    name: raw.name,
    qualifiedName: raw.qualified_name,
    source: raw.source,
    trusted: raw.trusted,
  };
}

/** Ablageort, Rechte und alles, was beim Start aufgefallen ist. */
export async function shellState(): Promise<ShellState> {
  requireShell();
  const raw = await invoke<RawShellState>('takt_shell_state');
  return {
    directory:
      raw.directory === null
        ? null
        : {
            path: raw.directory.path,
            permissionsApplied: raw.directory.permissions_applied,
            permissionsDetail: raw.directory.permissions_detail,
            syncWarning: raw.directory.sync_warning,
            syncDetail: raw.directory.sync_detail,
          },
    problems: raw.problems,
    serviceExit: raw.service_exit,
    upgrading: raw.upgrading === true,
    lock:
      raw.lock === undefined || raw.lock === null
        ? null
        : {
            create: raw.lock.create,
            password: raw.lock.password,
            recovery: raw.lock.recovery,
            error: raw.lock.error,
            minPasswordChars: raw.lock.min_password_chars,
          },
  };
}

/**
 * Startet den Dienst mit einer Eingabe des Benutzers (REQ-026, D3/D5).
 *
 * Die Eingabe geht nur an die Hülle und von dort über `stdin` an den Dienst — nie in eine Adresse, nie in den
 * Speicher des Browsers, nie in ein Protokoll. Ob sie stimmt, entscheidet der Dienst: Bei einem Fehlschlag steht in
 * `shellState().lock.error` ein Satz, und die Hülle wartet auf die nächste Eingabe.
 */
export async function unlock(kind: UnlockKind, secret: string): Promise<void> {
  requireShell();
  try {
    await invoke<null>('takt_unlock', { kind, secret });
  } catch (cause) {
    // Tauri meldet einen Fehler der Hülle als Zeichenkette (ein deutscher Satz, nie die Eingabe).
    throw cause instanceof Error ? cause : new Error(String(cause));
  }
}

/**
 * Beendet den lokalen Dienst und danach die Anwendung.
 *
 * Erst rufen, wenn ein laufender Timer geklärt ist (E-036): Die Anwendung fragt
 * beim geordneten Beenden, ob er gestoppt werden soll, und der Benutzer
 * entscheidet. Diese Funktion ist der Schritt **danach**.
 *
 * Eine Ausnahme, und nur eine: Steht `shellState().serviceExit`, gibt es keinen
 * laufenden Timer mehr, den man klären könnte — der Dienst, der ihn geführt
 * hätte, ist weg. Die Sperrmeldung aus T-020 ruft deshalb direkt hierher.
 */
export async function quit(): Promise<void> {
  requireShell();
  await invoke<null>('takt_quit');
}

/**
 * Die Hülle fordert das geordnete Beenden an: Fensterkreuz oder Menü „SuperTakt beenden“ (`SHELL_EVENTS.quitRequested`).
 *
 * Der Aufrufer bekommt die Anforderung, bestätigt sie **sofort** mit {@link quitAcknowledge} und führt dann seine Schritte
 * aus (Beenden-Sicherung, zeitlich begrenzt; danach `quit()`). Bestätigt er nicht innerhalb weniger Sekunden, stoppt die Hülle
 * den Dienst und beendet selbst (`src-tauri/src/quit.rs`). Rückgabe: Funktion zum Abmelden.
 */
export async function onQuitRequested(handler: () => void): Promise<() => void> {
  requireShell();
  const unlisten = await listen<null>(SHELL_EVENTS.quitRequested, () => handler());
  return unlisten;
}

/** Meldet die Einstellungen über denselben Ereignisnamen wie die native macOS-Menüleiste. */
export async function openSettings(): Promise<void> {
  requireShell();
  await emit(SHELL_EVENTS.openSettings);
}

/** Meldet „Über SuperTakt" über denselben Ereignisnamen wie die native macOS-Menüleiste. */
export async function openAbout(): Promise<void> {
  requireShell();
  await emit(SHELL_EVENTS.openAbout);
}

/** Meldet ein Anwendungsmenü-Ereignis an die Oberfläche und liefert einen Abmelder zurück. */
export async function onShellEvent(event: typeof SHELL_EVENTS.openSettings | typeof SHELL_EVENTS.openAbout, handler: () => void): Promise<() => void> {
  requireShell();
  return listen<null>(event, () => handler());
}

/** Die drei explizit freigegebenen Fensteraktionen der eigenen M2-Leiste. */
export const windowControls = {
  minimize: async (): Promise<void> => { requireShell(); await getCurrentWindow().minimize(); },
  toggleMaximize: async (): Promise<void> => { requireShell(); await getCurrentWindow().toggleMaximize(); },
  close: async (): Promise<void> => { requireShell(); await getCurrentWindow().close(); },
  isMaximized: async (): Promise<boolean> => { requireShell(); return getCurrentWindow().isMaximized(); },
  onResized: async (handler: () => void): Promise<() => void> => { requireShell(); return getCurrentWindow().onResized(handler); },
  onFocusChanged: async (handler: (focused: boolean) => void): Promise<() => void> => { requireShell(); return getCurrentWindow().onFocusChanged((event) => handler(event.payload)); },
};

/**
 * Meldet der Hülle, ob ein Timer **läuft** (REQ-034): Unter Windows erscheint dann ein Zeichen am Taskleistensymbol,
 * unter macOS eine Plakette am Dock-Symbol; ohne laufenden Timer verschwindet es. Unter Linux gibt es kein Zeichen.
 *
 * Genau ein Wahrheitswert. Weder Aufgabentitel noch Zeit gehen über diese Grenze, und deshalb kann auch nichts davon
 * ins Symbol oder ins Protokoll der Hülle geraten (Datenschutz bei Bildschirmfreigabe). „Pausiert“ und „unbekannt“
 * sind `false`: Das Zeichen sagt nur, was gilt.
 */
export async function timerSignal(running: boolean): Promise<void> {
  requireShell();
  await invoke<null>('takt_timer_signal', { running });
}

/** Bestätigt der Hülle, dass die Oberfläche die Beenden-Anforderung führt; danach bremst die Hülle nicht mehr. */
export async function quitAcknowledge(): Promise<void> {
  requireShell();
  await invoke<null>('takt_quit_ack');
}

/** Bricht das geordnete Beenden ab (etwa weil der Benutzer eine Rückfrage verneint hat). Das nächste Kreuz beginnt von vorn. */
export async function quitCancel(): Promise<void> {
  requireShell();
  await invoke<null>('takt_quit_cancel');
}

/**
 * Ergebnis des Ordnerauswahldialogs. Drei Ausgänge, alle drei gehören
 * behandelt (B-5.1 Punkt 1, S-04).
 *
 * `unavailable` ist kein Fehler, sondern eine Umgebung: Die Oberfläche läuft
 * im reinen Browser oder in einer Hülle, deren Fähigkeitenliste `dialog:allow-open`
 * nicht führt. Sie fällt dann auf das Textfeld zurück — mit denselben
 * Prüfungen, nur ohne Systemdialog.
 */
export type DirectoryChoice =
  | { readonly outcome: 'chosen'; readonly path: string }
  | { readonly outcome: 'cancelled' }
  | { readonly outcome: 'unavailable'; readonly reason: string };

/** Was `plugin:dialog|open` entgegennimmt. Nur die Felder, die hier zählen. */
interface OpenDialogOptions {
  readonly title: string;
  readonly directory: true;
  readonly multiple: false;
  readonly recursive: false;
  readonly defaultPath?: string;
}

/** Ein Vorschlag für die Dateiauswahl. Eine Bequemlichkeit, keine Prüfung. */
interface DialogFilter {
  readonly name: string;
  readonly extensions: readonly string[];
}

/** Dasselbe für die Auswahl einer **Datei** statt eines Ordners (A-19.10). */
interface OpenFileDialogOptions {
  readonly title: string;
  readonly directory: false;
  readonly multiple: false;
  readonly recursive: false;
  readonly filters?: readonly DialogFilter[];
}

/**
 * Der Ordnerauswahldialog des Betriebssystems (B-5.1 Punkt 1, Befund S-04).
 *
 * ## Warum überhaupt ein Dialog
 *
 * Der Traversierungsschutz im Dienst hält — das ist gemessen. Der Dialog ist
 * nicht dafür da. Er ist dafür da, dass der Benutzer den Ordner **sieht**,
 * bevor er ihn wählt: Ein getippter Pfad geht an jeder Überlegung vorbei, die
 * E-018 angestellt hat, und die Exportdatei trägt lesbare Kundennotizen
 * (A-8.9, R-05, B-6.1).
 *
 * ## Warum `invoke` und nicht `@tauri-apps/plugin-dialog`
 *
 * Das npm-Paket ist eine dünne Hülle um genau diesen Aufruf. Es hier
 * einzuziehen hieße: eine weitere Abhängigkeit in der Lieferkette, die
 * `minimumReleaseAge`-Regel aus `pnpm-workspace.yaml` erneut wiegen, ein
 * weiterer Eintrag im Sperrbestand — für eine Funktion, die eine Zeile ist.
 * `@tauri-apps/api` liegt ohnehin hier.
 *
 * Die **Rust-Seite** braucht das Gegenstück trotzdem: `tauri-plugin-dialog` in
 * `Cargo.toml`, `.plugin(tauri_plugin_dialog::init())` in `lib.rs` und
 * `dialog:allow-open` — **nur** `open`, kein `save`, kein `message`, kein
 * `ask` — in `capabilities/default.json`. Fehlt eines davon, weist Tauri den
 * Aufruf ab, und diese Funktion meldet `unavailable` statt zu werfen. Die
 * Oberfläche bleibt dann bedienbar; sie sagt nur, dass sie den Dialog nicht
 * hat.
 *
 * @param current Der bisher eingestellte Ordner. Der Dialog startet dort,
 *   damit „gleiche Stelle, anderer Unterordner" ein Klick ist und kein
 *   Suchlauf. `null`, wenn noch keiner gewählt ist.
 */
export async function chooseExportDirectory(current: string | null): Promise<DirectoryChoice> {
  if (!isShellAvailable()) {
    return {
      outcome: 'unavailable',
      reason: 'Der Ordnerauswahldialog gehört zur SuperTakt-Anwendung. Im Browser allein gibt es ihn nicht.',
    };
  }

  const options: OpenDialogOptions = {
    title: 'Exportordner wählen',
    directory: true,
    multiple: false,
    recursive: false,
    ...(current === null || current.length === 0 ? {} : { defaultPath: current }),
  };

  let selection: unknown;
  try {
    selection = await invoke<unknown>('plugin:dialog|open', { options });
  } catch {
    // Der Grund wird bewusst **nicht** weitergereicht: Er kommt aus der
    // Tauri-Fähigkeitenprüfung, ist englisch und nennt interne Namen. Der
    // Benutzer bekommt den Satz, der ihm weiterhilft — das Textfeld steht
    // daneben und tut es auch.
    return {
      outcome: 'unavailable',
      reason: 'Diese Fassung von SuperTakt kann den Ordnerauswahldialog des Betriebssystems nicht öffnen.',
    };
  }

  // Abgebrochen liefert `null`. Mit `multiple: false` ist alles andere ein
  // einzelner Pfad; die Feldprüfung steht trotzdem, weil ein `unknown` aus der
  // Hülle nicht ungeprüft weitergegeben wird.
  if (typeof selection === 'string' && selection.length > 0) {
    return { outcome: 'chosen', path: selection };
  }
  return { outcome: 'cancelled' };
}

/* Versionsprüfung (Spezifikation Abschnitt 18)                         */

/**
 * Die installierte Fassung von Takt (A-18.1, Auflage A-V-15).
 *
 * Sie kommt aus den **eingeprägten** Angaben des Erzeugnisses
 * (`app.package_info().version` in `src-tauri/src/release.rs`) und nicht aus
 * einer Datei neben der ausführbaren Datei, nicht aus einer Umgebungsvariablen
 * und nicht vom lokalen Dienst. An ihr hängt, ob ein Hinweis erscheint und
 * welche Adresse geöffnet wird; läge sie daneben, könnte jeder Prozess im
 * Benutzerkonto sie herabsetzen und Takt dauerhaft eine
 * Aktualisierungsaufforderung zeigen lassen (T-136-3).
 *
 * Ohne Hülle gibt es sie nicht — dann wirft diese Funktion wie jede andere hier
 * und die Oberfläche zeigt schlicht nichts (A-18.11).
 */
export async function installedVersion(): Promise<string> {
  requireShell();
  return await invoke<string>('takt_installed_version');
}

/** Read-only inspection of the fixed local Outlook certificate (A-23). */
export async function outlookCertificate(): Promise<OutlookCertificateResult> {
  requireShell();
  return parseOutlookCertificate(await invoke<unknown>('takt_outlook_certificate'));
}

/** Called only after the user has confirmed this exact SHA-256 fingerprint. */
export async function trustOutlookCertificate(fingerprint: string): Promise<OutlookCertificateResult> {
  requireShell();
  if (!/^[A-F0-9]{64}$/.test(fingerprint)) throw new Error('Der bestätigte Fingerabdruck ist ungültig.');
  return parseOutlookCertificate(await invoke<unknown>('takt_trust_outlook_certificate', { fingerprint }));
}

/**
 * Was beim Öffnen der Release-Seite herauskam. Vier Ausgänge, alle vier
 * gehören behandelt — wie bei {@link DirectoryChoice} und aus demselben Grund:
 * Ein `try`/`catch` an der Aufrufstelle verwischte den Unterschied zwischen
 * „keine Hülle", „abgewiesen" und „ließ sich nicht öffnen".
 *
 * `rejected` ist der Fall, der zählt: Die Fassungsbezeichnung hat die
 * Formprüfung in `release.rs` nicht bestanden. Der abgewiesene Wert kommt
 * **nicht** mit — er ist fremder Text, und ein abgewiesener Wert in einer
 * Meldung wäre derselbe fremde Text an einer neuen Stelle (B-18.2).
 */
export type ReleasePageResult =
  | { readonly outcome: 'opened' }
  | { readonly outcome: 'rejected' }
  | { readonly outcome: 'failed' }
  | { readonly outcome: 'unavailable'; readonly reason: string };

/**
 * Öffnet die Release-Seite einer Fassung im Browser des Benutzers (A-18.8).
 *
 * ## Der Parameter ist **keine** Adresse, und das ist die ganze Absicherung
 *
 * Übergeben wird die Fassungsbezeichnung ohne führendes `v` — kein Schema,
 * kein Wirt, kein Pfad. Die Adresse setzt die Rust-Seite aus einer bei ihr fest
 * hinterlegten Zeichenkette zusammen, nachdem sie die Bezeichnung gegen
 * `^[0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9}(-[0-9A-Za-z.-]{1,64})?$` geprüft hat
 * (E-064 Punkt 4, Auflage A-V-16).
 *
 * **Hier wird die Form nicht ein zweites Mal geprüft.** T-136 hat gemessen,
 * dass `tauri-plugin-shell` auf dem Rust-Weg gar nichts prüft; die eine
 * Kontrolle steht deshalb dort, wo die Adresse entsteht, und nicht davor. Eine
 * zweite Fassung derselben Regel in TypeScript wäre eine zweite Meinung
 * darüber, was eine Fassung ist — genau die Bauart, die in T-119 fünf Wellen
 * lang eine Regression getragen hat.
 *
 * ## Was **nicht** geschieht
 *
 * Nichts wird geladen und nichts installiert (A-18.9). `open` startet den
 * eingestellten Browser mit einer Adresse; alles Weitere entscheidet der
 * Benutzer außerhalb von Takt.
 */
export async function openReleasePage(version: string): Promise<ReleasePageResult> {
  if (!isShellAvailable()) {
    return {
      outcome: 'unavailable',
      reason:
        'Die Release-Seite öffnet die SuperTakt-Anwendung. Im Browser allein steht dieser Weg nicht zur Verfügung.',
    };
  }

  try {
    await invoke<null>('takt_open_release', { version });
    return { outcome: 'opened' };
  } catch (cause) {
    // `release.rs` gibt bei Nichtbestehen der Form `Err("version_rejected")`
    // zurück — ein technischer Schlüssel ohne den abgewiesenen Wert. Er wird
    // hier in einen Ausgang übersetzt und nirgends angezeigt; den deutschen
    // Satz dazu schreibt die Oberfläche.
    return cause === 'version_rejected' ? { outcome: 'rejected' } : { outcome: 'failed' };
  }
}

/* Anhänge (Spezifikation Abschnitt 19, E-072)                          */

/**
 * Was beim Öffnen eines Anhangs herauskam.
 *
 * Vier Ausgänge, alle vier gehören behandelt — dieselbe Bauart wie
 * {@link ReleasePageResult} und aus demselben Grund: Ein `try`/`catch` an der
 * Aufrufstelle verwischte den Unterschied zwischen „keine Hülle",
 * „abgewiesen" und „ließ sich nicht öffnen".
 *
 * `rejected` trägt hier **einen Schlüssel** und nicht nur den Ausgang: Die
 * Prüfung in `src-tauri/src/attachment.rs` unterscheidet fünfzehn Fälle, und
 * die Oberfläche soll „diese Datei ist nicht mehr da" (`path_missing`) anders
 * sagen können als „Takt öffnet nur `http` und `https`"
 * (`link_scheme_rejected`) — das eine ist eine Beobachtung, das andere eine
 * Regel (A-19.15).
 *
 * Der **abgewiesene Wert** kommt nicht mit. Er ist fremder Text, und ein
 * abgewiesener Wert in einer Meldung wäre derselbe fremde Text an einer neuen
 * Stelle (Auflage A-A-8).
 */
export type AttachmentOpenResult =
  | { readonly outcome: 'opened' }
  | { readonly outcome: 'rejected'; readonly reason: string }
  | { readonly outcome: 'failed' }
  | { readonly outcome: 'unavailable'; readonly reason: string };

/** Der Satz für den reinen Browserbetrieb. Wortgleich an beiden Stellen. */
const NO_SHELL_FOR_ATTACHMENTS =
  'Anhänge öffnet die SuperTakt-Anwendung. Im Browser allein steht dieser Weg nicht zur Verfügung.';

/**
 * Übersetzt den technischen Schlüssel aus der Hülle in einen Ausgang.
 *
 * Die Liste steht **nicht** hier, sondern in `attachment.rs` als `Rejection`.
 * Diese Funktion prüft nur, ob überhaupt ein Schlüssel kam: Alles andere —
 * ein geworfenes Objekt, ein abgebrochener Aufruf — ist `failed`.
 */
function attachmentOutcome(cause: unknown): AttachmentOpenResult {
  if (typeof cause === 'string' && cause.length > 0 && cause !== 'open_failed') {
    return { outcome: 'rejected', reason: cause };
  }
  return { outcome: 'failed' };
}

/**
 * Öffnet einen Verweis im Browser des Benutzers (A-19.9).
 *
 * **Hier wird die Adresse nicht geprüft, und das ist Absicht.** T-136 hat
 * gemessen, dass `tauri-plugin-shell` auf dem Rust-Weg gar nichts prüft; die
 * eine Kontrolle steht deshalb dort, wo geöffnet wird — in `attachment.rs`,
 * bei **jedem** Aufruf. Eine zweite Fassung derselben Regel in TypeScript wäre
 * eine zweite Meinung darüber, was eine Adresse ist, und zwischen dieser Zeile
 * und dem Öffnen liegt ohnehin nichts, was sie retten könnte.
 *
 * Die Prüfung im **Eingabefeld** ist etwas anderes: Sie ist Bedienkomfort und
 * sagt dem Benutzer sofort, dass seine Eingabe nichts taugt. Sie ist keine
 * Kontrolle — zwischen Eingabe und Öffnen liegen der Bestand, eine Migration
 * und jeder künftige zweite Schreibpfad (E-072 Punkt 2).
 *
 * **Ohne Rückfrage** (Auflage A-A-7). Ein Browser ist der erwartete Ausgang.
 */
export async function openAttachmentLink(url: string): Promise<AttachmentOpenResult> {
  if (!isShellAvailable()) {
    return { outcome: 'unavailable', reason: NO_SHELL_FOR_ATTACHMENTS };
  }
  try {
    await invoke<null>('takt_open_attachment_link', { url });
    return { outcome: 'opened' };
  } catch (cause) {
    return attachmentOutcome(cause);
  }
}

/**
 * Öffnet eine Datei mit der Standardanwendung des Systems (A-19.9).
 *
 * **Vor diesem Aufruf steht die Rückfrage der Oberfläche** (E-072 Punkt 3,
 * Auflage A-A-6). Eine Datei mit der Standardanwendung zu öffnen ist dasselbe
 * wie ein Doppelklick im Dateimanager — bei einer `.bat`, einer `.exe` oder
 * einer `.ps1` ist es eine Ausführung, mit den Rechten des Benutzers und ohne
 * Rückfrage des Betriebssystems.
 *
 * Diese Funktion stellt die Frage **nicht**. Sie gehört in die Oberfläche,
 * weil sie dort den vollen Pfad durch die Behandlung für fremden Text schicken
 * kann und weil ein `window.confirm` das nicht könnte.
 */
export async function openAttachmentFile(path: string): Promise<AttachmentOpenResult> {
  if (!isShellAvailable()) {
    return { outcome: 'unavailable', reason: NO_SHELL_FOR_ATTACHMENTS };
  }
  try {
    await invoke<null>('takt_open_attachment_file', { path });
    return { outcome: 'opened' };
  } catch (cause) {
    return attachmentOutcome(cause);
  }
}

/**
 * Der Dateiauswahldialog des Betriebssystems für einen Anhang (A-19.10).
 *
 * Derselbe Dialog wie {@link chooseExportDirectory}, nur mit
 * `directory: false`. Der Zuwachs an Fläche ist **null**: `dialog:allow-open`
 * steht bereits in der Fähigkeitenliste, der Dialog liest nichts und schreibt
 * nichts, er gibt einen Pfad zurück (Auflage A-A-11).
 *
 * Und er ist zugleich die wirksamste Prüfung, die es hier gibt — allerdings
 * nur beim **Anlegen**: Der Benutzer hat die Datei gesehen und ausgewählt,
 * bevor sie im Bestand steht (Bedrohungsmodell 20.1). Zwischen Anlegen und
 * Öffnen liegt trotzdem der Bestand, und deshalb steht die Kontrolle im
 * Öffnen-Befehl und nicht hier.
 *
 * @param kind `image` schlägt Bilddateien vor, `file` jede Datei. Der
 *   Vorschlag ist eine Bequemlichkeit und **keine** Prüfung: Was ein Bild ist,
 *   entscheidet die Kopfsignatur im Dienst (Auflage A-A-16), nicht die Endung
 *   und nicht dieser Filter.
 */
export async function chooseAttachmentFile(kind: 'file' | 'image'): Promise<DirectoryChoice> {
  if (!isShellAvailable()) {
    return {
      outcome: 'unavailable',
      reason: 'Der Dateiauswahldialog gehört zur SuperTakt-Anwendung. Im Browser allein gibt es ihn nicht.',
    };
  }

  const options: OpenFileDialogOptions = {
    title: kind === 'image' ? 'Bild wählen' : 'Datei wählen',
    directory: false,
    multiple: false,
    recursive: false,
    ...(kind === 'image'
      ? {
          filters: [
            { name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] },
          ],
        }
      : {}),
  };

  let selection: unknown;
  try {
    selection = await invoke<unknown>('plugin:dialog|open', { options });
  } catch {
    return {
      outcome: 'unavailable',
      reason: 'Diese Fassung von SuperTakt kann den Dateiauswahldialog des Betriebssystems nicht öffnen.',
    };
  }

  if (typeof selection === 'string' && selection.length > 0) {
    return { outcome: 'chosen', path: selection };
  }
  return { outcome: 'cancelled' };
}

/**
 * Ereignisse, die das Menü der Hülle sendet.
 *
 * Die Oberfläche hört darauf und entscheidet, was geschieht — das Menü selbst
 * beendet nichts und öffnet nichts. Sonst gäbe es zwei Wege zum selben Ziel und
 * einer davon liefe am Bestätigungsdialog vorbei.
 */
export const SHELL_EVENTS = {
  /** „Takt beenden" wurde gewählt. Erst fragen, dann `quit()`. */
  quitRequested: 'takt://beenden-angefordert',
  /** „Einstellungen …" wurde gewählt. */
  openSettings: 'takt://einstellungen-oeffnen',
  /** „Über Takt" wurde gewählt. */
  openAbout: 'takt://ueber-oeffnen',
  /**
   * Der lokale Dienst hat sich beendet (T-020b). Nutzlast: `ServiceExit`.
   *
   * Das einzige Ereignis dieser Liste, das nicht aus dem Menü kommt und nicht
   * vom Benutzer ausgelöst wurde. Wer darauf hört, zeigt die Sperrmeldung —
   * ohne den Dienst schreibt Takt nichts mehr, und jede weitere Eingabe ist
   * verloren.
   *
   * Die Zeichenkette steht ein zweites Mal in `src-tauri/src/sidecar.rs` als
   * `SERVICE_EXITED_EVENT`. Dass beide gleich lauten, prüft der Rust-Test
   * `ereignisname_steht_auch_in_shell_ts` — er liest diese Datei zur
   * Übersetzungszeit ein.
   */
  serviceExited: 'takt://dienst-beendet',
} as const;

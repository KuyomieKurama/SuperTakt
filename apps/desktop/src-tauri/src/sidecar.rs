//! Geheimnis und Betriebssystem-Benutzername gemeinsam als zwei Zeilen über stdin übertragen, niemals als Argumente.
//! Seit REQ-026 folgen zwei Zeilen für den Datenschlüssel (`datakey.rs`): Schlüssel (oder Passwort/Wiederherstellungsschlüssel)
//! und der Text einer neuen `keys.json` beziehungsweise `-`.
//! Die Hülle beendet den Dienst ausdrücklich; bei einem Absturz muss zusätzlich das Ende der stdin-Verbindung den Dienst stoppen.

use std::path::PathBuf;
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

use crate::datakey::{KeyLines, Lock};

/// Name der Binärdatei aus `tauri.conf.json`, `bundle.externalBin`.
const SIDECAR: &str = "takt-local-api";

/// Das Ereignis, mit dem die Hülle den Ausfall des Dienstes meldet (T-020b).
///
/// **Warum es das braucht.** Ohne dieses Ereignis stand der Grund nur im
/// Zustand, und die Oberfläche erfuhr davon erst beim nächsten Abruf von
/// `takt_shell_state`. Eine Sperrmeldung, die so aktuell ist wie der letzte
/// Abruf, sperrt nichts — sie beschreibt hinterher. Und genau die Minuten
/// davor sind die, in denen der Benutzer weiterarbeitet und seine Zeit
/// verliert, weil nichts mehr geschrieben wird.
///
/// Die Gegenseite steht in `apps/desktop/src/shell.ts` unter
/// `SHELL_EVENTS.serviceExited`. Dass beide Seiten dieselbe Zeichenkette
/// führen, prüft `ereignisname_steht_auch_in_shell_ts`.
pub const SERVICE_EXITED_EVENT: &str = "takt://dienst-beendet";

/// Länge des Startgeheimnisses in Bytes vor der Hex-Darstellung.
///
/// 32 Byte werden zu 64 Zeichen. Der Dienst verlangt mindestens 32 Zeichen
/// (`MIN_SECRET_LENGTH` in `session-secret.ts`).
const SECRET_BYTES: usize = 32;

/// Längengrenze des Benutzernamens, gleichlautend mit `MAX_USER_LENGTH` auf der
/// Dienstseite. Hier geprüft, damit ein zu langer Name eine verständliche
/// Meldung ergibt statt eines Starts, der nach fünf Sekunden mit 78 endet.
const MAX_USER_LENGTH: usize = 256;

/// Der Zustand, den die Hülle über den Dienst führt.
pub struct Service {
    /// Das Startgeheimnis. Zugleich der Nachweis, mit dem sich die Oberfläche
    /// ausweist (T-011). Es berührt die Platte nie und gilt für einen Start.
    secret: String,
    child: Mutex<Option<CommandChild>>,
    startup_log_dir: Mutex<Option<PathBuf>>,
    stopping: std::sync::atomic::AtomicBool,
    /// Wurde der Dienst beendet, weil er von sich aus ausgestiegen ist?
    exit: Mutex<Option<ExitReason>>,
    /// Der Dienst wartet auf eine Eingabe des Benutzers (Passwort, Wiederherstellungsschlüssel). Solange das gilt, läuft er nicht.
    lock: Mutex<Option<Lock>>,
    /// Die Eingabe, mit der gerade ein Start läuft. Scheitert sie, kehrt sie als `lock` zurück — mit einem Satz dazu.
    attempt: Mutex<Option<Lock>>,
    /// Der Grund des Dienstes für Code 77, aus seiner Ausgabe gelesen (`data_protection reason=…`).
    data_fail: Mutex<Option<String>>,
}

/// Warum der Dienst nicht mehr läuft — in einer Form, die die Oberfläche
/// verständlich anzeigen kann.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ExitReason {
    pub code: Option<i32>,
    /// Klartext für die Oberfläche. Nennt nie ein Geheimnis.
    ///
    /// Der Satz, den der Benutzer zuerst liest — und er liest ihn in dem
    /// Moment, in dem seine Anwendung nichts mehr speichert. Er sagt, was
    /// passiert ist und was zu tun ist, und er tut es ohne Fachsprache.
    pub message: String,
    /// Der technische Zusatz — das, was man weitergibt (T-020b).
    ///
    /// Steht in der Oberfläche **neben** dem Klartext, nicht an seiner Stelle.
    /// Vorher stand „Der Port 17843 ist belegt" als erster Satz auf dem
    /// Bildschirm: für die Systembetreuung genau richtig, für den Anwender ein
    /// Fremdwort. `None`, wenn es nichts weiterzugeben gibt.
    pub detail: Option<String>,
}

/// Was die Oberfläche braucht, um mit dem Dienst zu sprechen.
#[derive(Debug, Clone, serde::Serialize)]
pub struct Handshake {
    pub base_url: String,
    pub header_name: String,
    pub secret: String,
}

impl Service {
    pub fn new() -> Result<Self, String> {
        Ok(Self {
            secret: new_secret()?,
            child: Mutex::new(None),
            startup_log_dir: Mutex::new(None),
            stopping: std::sync::atomic::AtomicBool::new(false),
            exit: Mutex::new(None),
            lock: Mutex::new(None),
            attempt: Mutex::new(None),
            data_fail: Mutex::new(None),
        })
    }

    pub fn handshake(&self) -> Handshake {
        Handshake {
            // Fester Port aus `apps/local-api/src/config.ts`. Ausdrücklich kein
            // Geheimnis (B-1.5) — der Schutz kommt aus Herkunftsprüfung und
            // Nachweis, nicht aus der Portnummer.
            base_url: "http://127.0.0.1:17843/api/v1".to_string(),
            header_name: "X-Takt-Token".to_string(),
            secret: self.secret.clone(),
        }
    }

    pub fn exit_reason(&self) -> Option<ExitReason> {
        self.exit.lock().ok().and_then(|guard| guard.clone())
    }

    /// Der Dienst wartet auf eine Eingabe.
    pub fn current_lock(&self) -> Option<Lock> {
        self.lock.lock().ok().and_then(|guard| guard.clone())
    }

    pub fn set_lock(&self, lock: Lock) {
        if let Ok(mut guard) = self.lock.lock() {
            *guard = Some(lock);
        }
    }

    /// Beginnt einen Versuch mit einer Eingabe: Der Wartezustand wandert in `attempt`.
    pub fn begin_attempt(&self) -> Option<Lock> {
        let lock = self.lock.lock().ok().and_then(|mut guard| guard.take());
        if let (Some(lock), Ok(mut attempt)) = (lock.clone(), self.attempt.lock()) {
            *attempt = Some(lock);
        }
        lock
    }

    /// Der Versuch ist gescheitert, ohne dass der Dienst gelaufen wäre (Startzeilen unzulässig o. Ä.).
    pub fn restore_lock(&self, error: String) {
        let lock = self.attempt.lock().ok().and_then(|mut guard| guard.take());
        if let Some(mut lock) = lock {
            lock.error = Some(error);
            self.set_lock(lock);
        }
    }

    /// Der Start ist abgebrochen, und es gibt keinen Dienst, der etwas melden könnte: sichtbar sperren.
    pub fn fail(&self, message: String) {
        self.note_exit(ExitReason { code: None, message, detail: None });
    }

    pub fn set_startup_log_dir(&self, dir: PathBuf) {
        if let Ok(mut log_dir) = self.startup_log_dir.lock() {
            *log_dir = Some(dir);
        }
    }

    pub(crate) fn write_startup_log(&self, message: &str) {
        if let Ok(log_dir) = self.startup_log_dir.lock() {
            if let Some(dir) = log_dir.as_deref() {
                crate::appdata::append_startup_log(dir, message);
            }
        }
    }

    fn note_exit(&self, reason: ExitReason) {
        if let Ok(mut guard) = self.exit.lock() {
            *guard = Some(reason);
        }
        if let Ok(mut guard) = self.child.lock() {
            *guard = None;
        }
    }

    /// Beendet den Dienst. Darf mehrfach aufgerufen werden.
    ///
    /// Wird beim Schließen des Fensters **und** beim Verlassen der
    /// Ereignisschleife gerufen; welcher zuerst kommt, hängt an der Plattform.
    /// Läuft der Dienst gerade (es gibt etwas zu sichern und zu beenden)?
    pub fn is_running(&self) -> bool {
        self.child.lock().map(|guard| guard.is_some()).unwrap_or(false)
    }

    pub fn stop(&self) {
        let taken = self.child.lock().ok().and_then(|mut guard| {
            self.stopping.store(true, std::sync::atomic::Ordering::SeqCst);
            guard.take()
        });
        if let Some(child) = taken {
            // `kill` schließt zugleich unser Ende der Röhre. Selbst wenn das
            // Signal nicht ankäme, endete der Dienst über das Ende von `stdin`.
            let _ = child.kill();
        }
    }
}

/// Erzeugt das Startgeheimnis aus der Zufallsquelle des Betriebssystems.
///
/// Hex, nicht Base64: Die Kodierung ist hier nur Transport über eine Zeile
/// `stdin` und trägt keine Fachbedeutung. Base64 im Sinne von A-8.9 ist etwas
/// anderes und gehört in `packages/domain` — nicht hierher.
fn new_secret() -> Result<String, String> {
    let mut bytes = [0u8; SECRET_BYTES];
    getrandom::fill(&mut bytes)
        .map_err(|error| format!("Die Zufallsquelle des Betriebssystems ist nicht verfügbar: {error}"))?;
    let mut out = String::with_capacity(SECRET_BYTES * 2);
    for byte in bytes {
        out.push_str(&format!("{byte:02x}"));
    }
    Ok(out)
}

/// Baut die beiden Startzeilen und prüft dabei den Benutzernamen.
///
/// Geprüft wird **vor** dem Start, nicht danach. Ein Name, den die Gegenseite
/// ablehnt, würde dort in einem Abbruch mit Code 78 enden — fünf Sekunden
/// später und ohne Hinweis darauf, dass es am Namen lag und nicht am Geheimnis.
///
/// Die Regel ist dieselbe wie in `isPlausibleUserName` auf der Dienstseite:
/// nicht leer, höchstens 256 Zeichen, keine Steuerzeichen. Das Zeilenende ist
/// dabei der eigentliche Punkt — ein Name mit `\n` darin würde das Protokoll
/// dieser Röhre aufbrechen und dem Dienst eine dritte Zeile unterschieben.
fn handshake_line(secret: &str, os_user: &str, keys: &KeyLines) -> Result<String, String> {
    let user = os_user.trim();

    if user.is_empty() {
        return Err(
            "Der Windows-Benutzername ließ sich nicht vom Betriebssystem lesen. SuperTakt startet den \
             lokalen Dienst nicht, weil ein Export ohne Urheber nicht nachvollziehbar wäre."
                .to_string(),
        );
    }
    if user.chars().count() > MAX_USER_LENGTH {
        return Err(format!(
            "Der vom Betriebssystem gelesene Benutzername ist länger als {MAX_USER_LENGTH} Zeichen. \
             SuperTakt startet den lokalen Dienst nicht."
        ));
    }
    if user.chars().any(|c| c.is_control()) {
        // Der Name wird bewusst **nicht** in die Meldung gesetzt: Eine Meldung,
        // die fremde Eingabe wörtlich wiedergibt, ist der bequemste Weg, ein
        // Protokoll zu fälschen.
        return Err(
            "Der vom Betriebssystem gelesene Benutzername enthält Steuerzeichen. SuperTakt startet den \
             lokalen Dienst nicht."
                .to_string(),
        );
    }

    Ok(format!("{secret}\n{user}\n{}\n{}\n", keys.key, keys.keys_file))
}

/// Startet den Sidecar und übergibt Startgeheimnis und Benutzernamen über `stdin`.
pub fn start(app: &AppHandle, os_user: &str, keys: &KeyLines) -> Result<(), String> {
    let service = app.state::<Service>();

    // Erst prüfen, dann starten. Umgekehrt hinge ein Kindprozess fünf Sekunden
    // an einer Röhre, aus der nie etwas Gültiges kommt.
    let line = handshake_line(&service.secret, os_user, keys)?;
    // Prozessstart und Beenden serialisieren, auch beim Schließen während der Vorbereitung.
    let mut child_slot = service.child.lock().map_err(|_| "Der Dienstzustand ist nicht verfügbar.")?;
    if service.stopping.load(std::sync::atomic::Ordering::SeqCst) {
        return Ok(());
    }

    let command = app
        .shell()
        // tauri-plugin-shell 2.3.6 sets CREATE_NO_WINDOW; recheck this on plugin upgrades.
        .sidecar(SIDECAR)
        .map_err(|error| format!("Der lokale Dienst wurde nicht gefunden: {error}"))?;

    let (mut events, mut child) = command
        .spawn()
        .map_err(|error| format!("Der lokale Dienst ließ sich nicht starten: {error}"))?;

    service.write_startup_log("[dienst] started");

    // Beide Zeilen, ein Schreibvorgang, sofort nach dem Start. Der Dienst
    // wartet fünf Sekunden darauf und beendet sich sonst
    // (`SESSION_SECRET_TIMEOUT_MS`).
    if let Err(error) = child.write(line.as_bytes()) {
        let _ = child.kill();
        return Err(format!("Die Startzeilen ließen sich nicht übergeben: {error}"));
    }
    *child_slot = Some(child);
    drop(child_slot);

    let handle = app.clone();
    let secret = service.secret.clone();
    let startup_log_dir = service.startup_log_dir.lock().ok().and_then(|dir| dir.clone());
    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(bytes) | CommandEvent::Stderr(bytes) => {
                    let text = String::from_utf8_lossy(&bytes);
                    // Letzte Verteidigungslinie. Der Dienst schwärzt seine
                    // Ausgabe bereits selbst; diese Zeile kostet nichts und
                    // fängt, was eine Meldung der Laufzeitumgebung mitschleppt.
                    let safe = text.replace(secret.as_str(), "<geschwärzt>");
                    if let Some(reason) = data_fail_reason(&safe) {
                        if let Ok(mut slot) = handle.state::<Service>().data_fail.lock() {
                            *slot = Some(reason);
                        }
                    }
                    eprintln!("[dienst] {}", safe.trim_end());
                    // Sidecar output can contain customer data, so the persistent log records only that it arrived.
                    if let Some(dir) = startup_log_dir.as_deref() {
                        crate::appdata::append_startup_log(dir, "[dienst] output received");
                    }
                }
                CommandEvent::Terminated(payload) => {
                    let service = handle.state::<Service>();
                    let data_fail = service.data_fail.lock().ok().and_then(|mut slot| slot.take());
                    // Eine falsche Eingabe sperrt die Anwendung nicht: Die Eingabe kommt zurück, mit einem Satz dazu.
                    if payload.code == Some(77) {
                        if let Some(token) = data_fail.as_deref().filter(|token| is_input_failure(token)) {
                            service.restore_lock(data_fail_sentence(token));
                            if let Ok(mut guard) = service.child.lock() {
                                *guard = None;
                            }
                            if let Some(dir) = startup_log_dir.as_deref() {
                                crate::appdata::append_startup_log(dir, "[dienst] unlock rejected");
                            }
                            continue;
                        }
                    }
                    let (message, detail) = match (payload.code, data_fail.as_deref()) {
                        (Some(77), Some(token)) => (data_fail_sentence(token), None),
                        (code, _) => explain_exit(code),
                    };
                    let reason = ExitReason {
                        code: payload.code,
                        message,
                        detail,
                    };
                    eprintln!("[dienst] beendet: {}", reason.message);
                    if let Some(dir) = startup_log_dir.as_deref() {
                        crate::appdata::append_startup_log(dir, "[dienst] terminated");
                    }

                    // Reihenfolge ist Inhalt: **erst** in den Zustand, **dann**
                    // melden. Ein Empfänger, der auf das Ereignis hin sofort
                    // `takt_shell_state` abruft, muss den Grund dort schon
                    // finden — sonst meldet die Hülle einen Ausfall und
                    // beschreibt im selben Atemzug eine Anwendung, der nichts
                    // fehlt.
                    handle.state::<Service>().note_exit(reason.clone());
                    let _ = handle.emit(SERVICE_EXITED_EVENT, reason);
                }
                _ => {}
            }
        }
    });

    Ok(())
}

/// Der Grund aus der Ausgabe des Dienstes: `data_protection reason=<name>` (`apps/local-api/src/main.ts`).
fn data_fail_reason(text: &str) -> Option<String> {
    let start = text.find("data_protection reason=")? + "data_protection reason=".len();
    let token: String = text[start..].chars().take_while(|c| c.is_ascii_lowercase() || *c == '_').collect();
    if token.is_empty() { None } else { Some(token) }
}

/// Gründe, bei denen der Benutzer etwas anderes eingeben kann.
fn is_input_failure(token: &str) -> bool {
    matches!(token, "wrong_password" | "wrong_recovery_key" | "password_required")
}

/// Gegenstück zu `SENTENCES` in `apps/local-api/src/access/data-startup.ts` — dieselben Sätze, auch ohne Pfade.
fn data_fail_sentence(token: &str) -> String {
    match token {
        "wrong_password" => "Das Passwort ist falsch.",
        "wrong_recovery_key" => "Der Wiederherstellungsschlüssel passt nicht zu diesem Datenbestand (oder ist falsch abgetippt).",
        "password_required" => "Der Datenbestand ist mit einem Passwort geschützt. Bitte das Passwort eingeben.",
        "keys_unreadable" => "Die Schlüsseldatei des Datenbestands fehlt oder ist nicht lesbar. SuperTakt startet nicht, damit nichts überschrieben wird.",
        "keys_newer_version" => "Der Datenbestand stammt aus einer neueren SuperTakt-Fassung. Bitte SuperTakt aktualisieren.",
        "migration_blocked" => "Die Daten aus dem alten Ordner „Takt“ konnten nicht übernommen werden. Der alte Ordner ist unverändert, es wurde nichts gelöscht.",
        "migration_conflict" => "Es gibt sowohl einen alten Ordner „Takt“ als auch einen Ordner „SuperTakt“ mit Daten. SuperTakt wählt nicht selbst; es wurde nichts verändert und nichts gelöscht.",
        "migration_not_verified" => "Die Übernahme der Daten ließ sich nicht nachprüfen. Der alte Ordner „Takt“ ist unverändert, es wurde nichts gelöscht.",
        "migration_source_changed" => "Der alte Ordner „Takt“ wurde während der Übernahme verändert (läuft noch eine zweite SuperTakt-Instanz?). Es wurde nichts gelöscht; bitte alle SuperTakt-Fenster schließen und erneut starten.",
        "folder_unusable" => "Der Datenordner ließ sich nicht anlegen.",
        _ => "SuperTakt konnte den Datenbestand nicht öffnen. Es wurde nichts verändert und nichts gelöscht.",
    }
    .to_string()
}

/// Die Beendigungscodes aus `apps/local-api/src/main.ts`, in Sätzen.
///
/// Der Benutzer sieht diese Texte. „Exit code 74" hilft ihm nicht — aber „Port
/// 17843" auch nicht, und das war der Fehler der ersten Fassung (T-020b).
/// Deshalb zwei Sätze für zwei Leser: der Klartext für den, der vor dem
/// Bildschirm sitzt, der Zusatz für den, den er anruft.
///
/// Der Beendigungscode selbst steht **nicht** mehr im Text. Er ist ein eigenes
/// Feld und wird von der Oberfläche als Fußnote gezeigt; im Satz wäre er genau
/// die Nummer, die niemandem hilft.
///
/// **Was hier nicht steht: „Beenden Sie Takt und starten Sie es neu."** Diesen
/// Satz zeigt die Oberfläche ohnehin als Schritt 2 ihrer Handlungsliste, und im
/// Dialog stünde er dann zweimal im Abstand von fünf Zentimetern. Der Klartext
/// nennt deshalb nur, was **dieser** Fall an Eigenem hat — bei Code 74 die
/// Frage, ob Takt schon läuft; sonst nichts.
fn explain_exit(code: Option<i32>) -> (String, Option<String>) {
    match code {
        Some(74) => (
            "SuperTakt konnte den lokalen Dienst nicht starten, weil ein anderes Programm den \
             Zugang belegt, über den SuperTakt mit sich selbst spricht. Am häufigsten ist das SuperTakt \
             selbst: Läuft es vielleicht schon in einem anderen Fenster?"
                .to_string(),
            Some(
                "Der Port 17843 auf 127.0.0.1 ist belegt. SuperTakt weicht bewusst nicht auf einen \
                 anderen Port aus, weil sich sonst ein fremdes Programm als SuperTakt ausgeben \
                 könnte."
                    .to_string(),
            ),
        ),
        Some(78) => (
            "SuperTakt konnte den lokalen Dienst nicht starten, weil ihm beim Start etwas fehlte, \
             das er zum Speichern braucht."
                .to_string(),
            Some(
                "Der Dienst hat Startgeheimnis oder Windows-Benutzernamen nicht über stdin \
                 erhalten, oder das Anwendungsdatenverzeichnis fehlt."
                    .to_string(),
            ),
        ),
        Some(77) => (
            "SuperTakt konnte den Datenbestand nicht öffnen. Es wurde nichts verändert und nichts gelöscht.".to_string(),
            Some("Der Dienst hat mit Code 77 beendet (Datenschlüssel, Schlüsseldatei oder Übernahme des alten Ordners).".to_string()),
        ),
        Some(0) => ("Der lokale Dienst wurde beendet.".to_string(), None),
        Some(_) | None => (
            "Der lokale Dienst von SuperTakt hat sich unerwartet beendet.".to_string(),
            None,
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keys() -> KeyLines {
        KeyLines { key: "b".repeat(64), keys_file: "-".to_string() }
    }

    #[test]
    fn grund_des_dienstes_wird_aus_der_ausgabe_gelesen() {
        let line = "{\"level\":\"error\",\"message\":\"x\",\"reason\":\"data_protection reason=wrong_password\"}";
        assert_eq!(data_fail_reason(line).as_deref(), Some("wrong_password"));
        assert_eq!(data_fail_reason("nichts davon"), None);
        assert!(is_input_failure("wrong_password") && is_input_failure("wrong_recovery_key"));
        assert!(!is_input_failure("migration_conflict"));
    }

    #[test]
    fn jeder_grund_hat_einen_satz_ohne_pfad() {
        for token in [
            "wrong_password", "wrong_recovery_key", "password_required", "keys_unreadable", "keys_newer_version",
            "migration_blocked", "migration_conflict", "migration_not_verified", "migration_source_changed", "folder_unusable", "unbekannt",
        ] {
            let sentence = data_fail_sentence(token);
            assert!(!sentence.is_empty());
            assert!(!sentence.contains('\\') && !sentence.contains("C:"), "kein Pfad im Satz");
        }
        let (text, _) = explain_exit(Some(77));
        assert!(text.contains("nichts verändert"));
    }

    #[test]
    fn closing_before_spawn_permanently_stops_the_service() {
        let service = Service::new().unwrap();
        service.stop();
        service.stop();
        assert!(service.stopping.load(std::sync::atomic::Ordering::SeqCst));
        assert!(service.child.lock().unwrap().is_none());
    }

    #[test]
    fn geheimnis_ist_lang_genug_und_jedes_mal_anders() {
        let first = new_secret().expect("Zufallsquelle");
        let second = new_secret().expect("Zufallsquelle");
        // Der Dienst verlangt mindestens 32 Zeichen.
        assert_eq!(first.len(), SECRET_BYTES * 2);
        assert!(first.len() >= 32);
        assert_ne!(first, second);
        assert!(first.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn beendigungscodes_sind_in_saetzen_erklaert() {
        let (klartext, zusatz) = explain_exit(Some(74));
        assert!(!klartext.is_empty());
        assert!(zusatz.expect("Zusatz zu 74").contains("17843"));

        let (klartext78, zusatz78) = explain_exit(Some(78));
        assert!(!klartext78.is_empty());
        let zusatz78 = zusatz78.expect("Zusatz zu 78");
        assert!(zusatz78.contains("Startgeheimnis"));
        assert!(zusatz78.contains("Benutzernamen"));

        assert!(!explain_exit(None).0.is_empty());
    }

    /// T-020b — der Satz, den der Anwender zuerst liest, spricht keine
    /// Fachsprache. Portnummer, Adresse und `stdin` gehören in den Zusatz.
    #[test]
    fn der_klartext_traegt_keine_technischen_bezeichner() {
        for code in [Some(74), Some(78), Some(0), Some(9), None] {
            let (klartext, _) = explain_exit(code);
            for begriff in ["17843", "127.0.0.1", "stdin", "Port", "Code"] {
                assert!(
                    !klartext.contains(begriff),
                    "„{begriff}“ steht im Klartext zu {code:?}: {klartext}"
                );
            }
        }
    }

    /// Ein unbekannter Code darf keine Nummer in den Satz schmuggeln — vorher
    /// tat er das über `format!("… (Code {other}).")`.
    #[test]
    fn ein_unbekannter_code_erscheint_nicht_im_satz() {
        let (klartext, zusatz) = explain_exit(Some(137));
        assert!(!klartext.contains("137"));
        assert!(zusatz.is_none());
    }

    /// Beide Seiten der Ereignisbrücke führen dieselbe Zeichenkette.
    ///
    /// Der Name steht in Rust und in TypeScript, und keine der beiden Seiten
    /// merkt es, wenn die andere ihn ändert — außer hier. Die Datei wird zur
    /// Übersetzungszeit eingelesen; verschiebt jemand sie, bricht der Bau.
    #[test]
    fn ereignisname_steht_auch_in_shell_ts() {
        let shell_ts = include_str!("../../src/shell.ts");
        assert!(
            shell_ts.contains(SERVICE_EXITED_EVENT),
            "„{SERVICE_EXITED_EVENT}“ fehlt in apps/desktop/src/shell.ts"
        );
    }

    #[test]
    fn startzeilen_sind_vier_zeilen_in_dieser_reihenfolge() {
        let line = handshake_line("a".repeat(64).as_str(), "mmueller", &keys()).expect("gültig");
        let mut parts = line.split('\n');
        assert_eq!(parts.next().unwrap().len(), 64);
        assert_eq!(parts.next().unwrap(), "mmueller");
        assert_eq!(parts.next().unwrap(), "b".repeat(64));
        assert_eq!(parts.next().unwrap(), "-");
        // Abschließendes Zeilenende: Der Leser wartet sonst auf den Rest.
        assert_eq!(parts.next().unwrap(), "");
        assert!(parts.next().is_none());
    }

    #[test]
    fn benutzername_mit_domaene_geht_unveraendert_durch() {
        let line = handshake_line(&"a".repeat(64), "KONTOSO\\mmueller", &keys()).expect("gültig");
        assert!(line.contains("\nKONTOSO\\mmueller\n"));
    }

    #[test]
    fn leerer_benutzername_startet_den_dienst_nicht() {
        let error = handshake_line(&"a".repeat(64), "   ", &keys()).unwrap_err();
        assert!(error.contains("nicht nachvollziehbar"));
    }

    #[test]
    fn steuerzeichen_im_namen_werden_abgewiesen() {
        // Der Fall, der das Protokoll dieser Röhre aufbräche: Der Dienst läse
        // `boese` als dritte Zeile — beziehungsweise gar nicht mehr das, was
        // die Hülle gemeint hat.
        let error = handshake_line(&"a".repeat(64), "mm\nboese", &keys()).unwrap_err();
        assert!(error.contains("Steuerzeichen"));
        // Und die Meldung gibt den Wert nicht wieder.
        assert!(!error.contains("boese"));
    }

    #[test]
    fn zu_langer_name_wird_abgewiesen() {
        let error = handshake_line(&"a".repeat(64), &"x".repeat(MAX_USER_LENGTH + 1), &keys()).unwrap_err();
        assert!(error.contains("länger"));
    }
}

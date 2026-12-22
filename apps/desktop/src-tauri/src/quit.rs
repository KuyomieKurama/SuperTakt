//! Geordnetes Beenden — ein Weg für Fensterkreuz und Menü „SuperTakt beenden“ (REQ-028 A2).
//!
//! Beide melden der Oberfläche `takt://beenden-angefordert`. Die Oberfläche bestätigt sofort (`takt_quit_ack`), macht dann
//! ihre Schritte (Beenden-Sicherung, zeitlich begrenzt) und beendet über `takt_quit`. Hier steht nur die Entscheidung, wann
//! die Hülle **nicht** auf die Oberfläche wartet. Nie hängen:
//!
//! * Antwortet die Oberfläche nicht innerhalb von [`ACK_TIMEOUT`] (nicht geladen, abgestürzt, ohne Zuhörer), stoppt die Hülle
//!   den Dienst und beendet. Das war vorher das Verhalten des Fensterkreuzes — es wird nicht schlechter, nur später.
//! * Hat die Oberfläche bestätigt und nach [`FORCE_AFTER`] ist die Anwendung noch da, gilt ein weiterer Klick auf das Kreuz
//!   als „jetzt wirklich“: Der Dienst wird gestoppt und das Fenster geschlossen.
//! * Läuft der Dienst nicht (Sperrbild, Fehlerzustand), gibt es nichts zu sichern: Das Fenster schließt sofort.
//!
//! Der Automat kennt weder Fenster noch Uhr noch Dienst; die Zeit wird hineingereicht. So ist er ohne Fenster testbar.

use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Eintrag in `shell.ts` (`SHELL_EVENTS.quitRequested`) und in `menu.rs` — der Rust-Test `ereignisname_steht_auch_in_shell_ts` prüft ihn.
pub const QUIT_REQUESTED_EVENT: &str = "takt://beenden-angefordert";

/// So lange wartet die Hülle auf die Bestätigung der Oberfläche, bevor sie selbst stoppt und beendet.
pub const ACK_TIMEOUT: Duration = Duration::from_secs(3);

/// Nach dieser Zeit seit der Bestätigung ist ein weiterer Klick auf das Kreuz das Machtwort des Benutzers.
pub const FORCE_AFTER: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    Idle,
    /// Angefordert, die Oberfläche hat noch nicht geantwortet.
    Requested { generation: u64 },
    /// Die Oberfläche hat bestätigt und führt das Beenden aus.
    Acknowledged { generation: u64, since: Instant },
}

/// Was die Hülle auf eine Anforderung hin tut.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    /// Nichts zu sichern oder Machtwort: Dienst stoppen, Fenster schließen lassen.
    CloseNow,
    /// Neue Anforderung: Ereignis senden und die Notbremse für diese Runde starten.
    Begin { generation: u64 },
    /// Läuft schon und die Oberfläche hat bestätigt: Ereignis noch einmal senden (sie darf sich zeigen), keine neue Notbremse.
    Repeat,
    /// Läuft schon, Bestätigung steht noch aus: nichts tun, die Notbremse läuft.
    Ignore,
}

#[derive(Debug)]
pub struct QuitCoordinator {
    state: Mutex<(u64, Phase)>,
}

impl Default for QuitCoordinator {
    fn default() -> Self {
        Self { state: Mutex::new((0, Phase::Idle)) }
    }
}

impl QuitCoordinator {
    /// `service_running`: Läuft der Dienst überhaupt? Sonst gibt es nichts zu sichern.
    pub fn request(&self, now: Instant, service_running: bool) -> Decision {
        let Ok(mut guard) = self.state.lock() else { return Decision::CloseNow };
        if !service_running {
            guard.1 = Phase::Idle;
            return Decision::CloseNow;
        }
        match guard.1 {
            Phase::Idle => {
                guard.0 += 1;
                let generation = guard.0;
                guard.1 = Phase::Requested { generation };
                Decision::Begin { generation }
            }
            Phase::Requested { .. } => Decision::Ignore,
            Phase::Acknowledged { since, .. } => {
                if now.saturating_duration_since(since) >= FORCE_AFTER {
                    guard.1 = Phase::Idle;
                    Decision::CloseNow
                } else {
                    Decision::Repeat
                }
            }
        }
    }

    /// Die Oberfläche hat die Anforderung gesehen und führt sie aus.
    pub fn acknowledge(&self, now: Instant) {
        if let Ok(mut guard) = self.state.lock() {
            if let Phase::Requested { generation } = guard.1 {
                guard.1 = Phase::Acknowledged { generation, since: now };
            }
        }
    }

    /// Die Oberfläche bricht ab (etwa der Benutzer verneint eine Rückfrage): Das nächste Kreuz beginnt von vorn.
    pub fn cancel(&self) {
        if let Ok(mut guard) = self.state.lock() {
            guard.1 = Phase::Idle;
        }
    }

    /// Für die Notbremse einer Runde: Ist diese Runde noch unbestätigt?
    pub fn is_unacknowledged(&self, generation: u64) -> bool {
        self.state.lock().map(|guard| guard.1 == Phase::Requested { generation }).unwrap_or(true)
    }
}

/// Beginnt das geordnete Beenden. Liefert `true`, wenn es läuft (das Fensterkreuz ist dann zu verhindern), `false`, wenn nichts
/// zu sichern ist oder der Benutzer nachdrücklich beenden will: Der Dienst ist dann gestoppt, das Fenster darf schließen.
pub fn begin(app: &tauri::AppHandle) -> bool {
    use tauri::{Emitter, Manager};
    let service = app.state::<crate::sidecar::Service>();
    let coordinator = app.state::<QuitCoordinator>();
    match coordinator.request(Instant::now(), service.is_running()) {
        Decision::CloseNow => {
            service.stop();
            false
        }
        Decision::Ignore => true,
        Decision::Repeat => {
            let _ = app.emit(QUIT_REQUESTED_EVENT, ());
            true
        }
        Decision::Begin { generation } => {
            let _ = app.emit(QUIT_REQUESTED_EVENT, ());
            let handle = app.clone();
            // Notbremse: schweigt die Oberfläche, stoppt und beendet die Hülle selbst.
            std::thread::spawn(move || {
                std::thread::sleep(ACK_TIMEOUT);
                if handle.state::<QuitCoordinator>().is_unacknowledged(generation) {
                    handle.state::<crate::sidecar::Service>().stop();
                    handle.exit(0);
                }
            });
            true
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ohne_laufenden_dienst_schliesst_das_fenster_sofort() {
        let quit = QuitCoordinator::default();
        assert_eq!(quit.request(Instant::now(), false), Decision::CloseNow);
    }

    #[test]
    fn erste_anforderung_beginnt_und_weitere_vor_der_bestaetigung_werden_ignoriert() {
        let quit = QuitCoordinator::default();
        let now = Instant::now();
        let Decision::Begin { generation } = quit.request(now, true) else { panic!("Begin erwartet") };
        assert!(quit.is_unacknowledged(generation));
        assert_eq!(quit.request(now, true), Decision::Ignore);
        assert!(quit.is_unacknowledged(generation));
    }

    #[test]
    fn bestaetigung_nimmt_der_notbremse_den_anlass() {
        let quit = QuitCoordinator::default();
        let now = Instant::now();
        let Decision::Begin { generation } = quit.request(now, true) else { panic!("Begin erwartet") };
        quit.acknowledge(now);
        assert!(!quit.is_unacknowledged(generation), "bestätigt: die Notbremse darf nicht mehr greifen");
        assert_eq!(quit.request(now + Duration::from_secs(1), true), Decision::Repeat);
    }

    #[test]
    fn ohne_bestaetigung_greift_die_notbremse_und_ein_zweiter_klick_wird_nicht_verschluckt() {
        let quit = QuitCoordinator::default();
        let now = Instant::now();
        let Decision::Begin { generation } = quit.request(now, true) else { panic!("Begin erwartet") };
        // Die Oberfläche schweigt: Nach ACK_TIMEOUT stoppt die Hülle selbst.
        assert!(quit.is_unacknowledged(generation));
        // Ist der Dienst dann gestoppt, läuft er nicht mehr: Das Fenster schließt sofort.
        assert_eq!(quit.request(now + ACK_TIMEOUT, false), Decision::CloseNow);
        // …und der Automat steht wieder am Anfang.
        assert!(matches!(quit.request(now + ACK_TIMEOUT, true), Decision::Begin { .. }));
    }

    #[test]
    fn nach_der_bestaetigung_ist_der_zweite_klick_erst_nach_force_after_ein_machtwort() {
        let quit = QuitCoordinator::default();
        let now = Instant::now();
        assert!(matches!(quit.request(now, true), Decision::Begin { .. }));
        quit.acknowledge(now);
        assert_eq!(quit.request(now + FORCE_AFTER - Duration::from_millis(1), true), Decision::Repeat);
        assert_eq!(quit.request(now + FORCE_AFTER, true), Decision::CloseNow);
    }

    #[test]
    fn abbrechen_setzt_zurueck_und_die_alte_runde_kann_nicht_mehr_bremsen() {
        let quit = QuitCoordinator::default();
        let now = Instant::now();
        let Decision::Begin { generation: first } = quit.request(now, true) else { panic!("Begin erwartet") };
        quit.acknowledge(now);
        quit.cancel();
        let Decision::Begin { generation: second } = quit.request(now, true) else { panic!("Begin erwartet") };
        assert_ne!(first, second);
        assert!(!quit.is_unacknowledged(first), "die alte Runde ist vorbei, ihre Notbremse bleibt ohne Wirkung");
        assert!(quit.is_unacknowledged(second));
    }

    #[test]
    fn bestaetigung_ohne_anforderung_aendert_nichts() {
        let quit = QuitCoordinator::default();
        quit.acknowledge(Instant::now());
        assert!(matches!(quit.request(Instant::now(), true), Decision::Begin { .. }));
    }

    #[test]
    fn ereignisname_steht_auch_in_shell_ts_und_menue() {
        let shell_ts = include_str!("../../src/shell.ts");
        let menu = include_str!("menu.rs");
        assert!(shell_ts.contains(QUIT_REQUESTED_EVENT), "fehlt in shell.ts");
        // Das Menü benutzt den Weg über `quit::begin`, keinen eigenen Ereignisnamen mehr.
        assert!(!menu.contains("beenden-angefordert"), "menu.rs sendet das Ereignis nicht selbst");
        assert!(menu.contains("quit::begin"), "menu.rs muss denselben Weg wie das Fensterkreuz nehmen");
    }
}

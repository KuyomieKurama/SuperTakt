//! Zeichen „Timer läuft“ am Symbol der Anwendung (REQ-034).
//!
//! Die Oberfläche kennt den Zustand des Timers und meldet ihn mit einem einzigen Wahrheitswert: [`takt_timer_signal`].
//! Die Hülle setzt daraufhin das Zeichen, das das Betriebssystem kennt:
//!
//! * **Windows:** Overlay-Symbol unten rechts am Taskleistensymbol (`set_overlay_icon`). Das Bild ist
//!   `icons/timer-running-overlay.rgba` (32×32, RGBA roh); es entsteht aus Farb-Tokens und Glyphe
//!   (`scripts/render-timer-overlay.mjs`, dort steht warum roh statt PNG). Ohne laufenden Timer wird es entfernt.
//! * **macOS:** Dock-Plakette (`set_badge_label`) mit einem Punkt. Kein Titel, keine Zeit.
//! * **Linux:** kein Zeichen. `set_progress_bar` gilt dort nur mit libunity, `set_badge_count` ist kein Zustandszeichen
//!   für „läuft“; REQ-034 T3 verlangt unter Linux kein Signal. Der Befehl antwortet trotzdem ohne Fehler.
//!
//! Was hier nie steht: Aufgabentitel, Zeit, Name. Der Befehl bekommt nur `running`, also kann auch nichts davon in ein
//! Zeichen oder in eine Protokollzeile geraten (Datenschutz bei Bildschirmfreigabe, T4).
//!
//! Ein Fehler blockiert nichts: Der Befehl gibt nie einen Fehler zurück. Er schreibt **eine** Zeile ins Startprotokoll
//! (beim Wechsel von „geht“ zu „geht nicht“, nicht bei jeder Wiederholung) und macht weiter.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager};

use crate::sidecar::Service;

/// Kantenlänge des Overlay-Bildes in Pixeln. Unter Windows zeichnet die Taskleiste es auf 16 logische Pixel herunter.
pub const OVERLAY_SIZE: u32 = 32;

/// Die Pixel, Zeile für Zeile von oben, RGBA. Länge wird beim Übersetzen geprüft — auch unter Linux.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
const OVERLAY_RGBA: &[u8] = include_bytes!("../icons/timer-running-overlay.rgba");
const _: () = assert!(OVERLAY_RGBA.len() == (OVERLAY_SIZE * OVERLAY_SIZE * 4) as usize);

/// Text der Dock-Plakette unter macOS: ein Punkt, nichts, was man ablesen könnte.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
const BADGE_LABEL: &str = "●";

/// Längste Fehlerzeile im Protokoll; alles dahinter wird abgeschnitten.
const MAX_ERROR_CHARS: usize = 160;

/// Die Protokollzeile bei einem Fehler. Feste Wörter, `running` und der Fehlertext des Betriebssystems — der Befehl
/// kennt weder Titel noch Zeit, also steht nichts davon darin. Steuerzeichen werden ersetzt, die Länge ist begrenzt.
fn failure_line(running: bool, error: &str) -> String {
    let clean: String = error
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .take(MAX_ERROR_CHARS)
        .collect();
    format!("[taskbar] signal_failed running={running} error={clean}")
}

/// Schreibt nur beim Übergang in den Fehlerzustand — sonst füllte ein dauerhaft fehlschlagender Aufruf (die Oberfläche
/// wiederholt das Zeichen jede Minute) das Startprotokoll.
#[derive(Default)]
pub struct FailureGate(AtomicBool);

impl FailureGate {
    /// `true`, wenn jetzt eine Zeile geschrieben werden soll.
    pub fn on_result(&self, ok: bool) -> bool {
        if ok {
            self.0.store(false, Ordering::Relaxed);
            false
        } else {
            !self.0.swap(true, Ordering::Relaxed)
        }
    }
}

#[cfg(target_os = "windows")]
fn apply(window: &tauri::WebviewWindow, running: bool) -> tauri::Result<()> {
    let icon = running.then(|| tauri::image::Image::new(OVERLAY_RGBA, OVERLAY_SIZE, OVERLAY_SIZE));
    window.set_overlay_icon(icon)
}

#[cfg(target_os = "macos")]
fn apply(window: &tauri::WebviewWindow, running: bool) -> tauri::Result<()> {
    window.set_badge_label(running.then(|| BADGE_LABEL.to_string()))
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn apply(_window: &tauri::WebviewWindow, _running: bool) -> tauri::Result<()> {
    Ok(())
}

/// Die Oberfläche meldet, ob ein Timer läuft (nicht: pausiert, nicht: unbekannt). Antwortet nie mit einem Fehler.
#[tauri::command]
pub fn takt_timer_signal(app: AppHandle, running: bool) {
    let result = match app.get_webview_window("main") {
        Some(window) => apply(&window, running).map_err(|error| error.to_string()),
        None => Err("Fenster main nicht gefunden".to_string()),
    };
    let gate = app.state::<FailureGate>();
    if gate.on_result(result.is_ok()) {
        if let Err(error) = result {
            let line = failure_line(running, &error);
            eprintln!("{line}");
            app.state::<Service>().write_startup_log(&line);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn das_overlay_hat_die_zugesagte_groesse() {
        assert_eq!(OVERLAY_RGBA.len(), 32 * 32 * 4);
    }

    fn pixel(x: usize, y: usize) -> &'static [u8] {
        let at = (y * OVERLAY_SIZE as usize + x) * 4;
        &OVERLAY_RGBA[at..at + 4]
    }

    #[test]
    fn das_overlay_ist_ein_rundes_zeichen_mit_durchsichtigen_ecken() {
        for (x, y) in [(0, 0), (31, 0), (0, 31), (31, 31)] {
            assert_eq!(pixel(x, y)[3], 0, "Ecke ({x},{y}) muss durchsichtig sein");
        }
        assert_eq!(pixel(16, 16)[3], 255, "die Mitte muss deckend sein");
    }

    #[test]
    fn das_overlay_traegt_die_farbe_des_erfolgstokens() {
        // --success-fg: #0f6b4c, Punkt in der Scheibe außerhalb des Dreiecks.
        assert_eq!(&pixel(8, 24)[..3], &[0x0f, 0x6b, 0x4c]);
    }

    #[test]
    fn die_plakette_traegt_weder_ziffer_noch_buchstaben() {
        assert!(BADGE_LABEL.chars().all(|c| !c.is_alphanumeric()));
    }

    #[test]
    fn die_fehlerzeile_nennt_nur_den_zustand_und_den_fehlertext() {
        assert_eq!(
            failure_line(true, "E_FAIL"),
            "[taskbar] signal_failed running=true error=E_FAIL"
        );
        assert_eq!(
            failure_line(false, "x"),
            "[taskbar] signal_failed running=false error=x"
        );
    }

    #[test]
    fn die_fehlerzeile_ist_einzeilig_und_begrenzt() {
        let line = failure_line(true, &format!("a\nb\r\n{}", "z".repeat(500)));
        assert!(!line.contains('\n') && !line.contains('\r'));
        assert!(line.chars().count() <= "[taskbar] signal_failed running=true error=".chars().count() + MAX_ERROR_CHARS);
    }

    #[test]
    fn der_befehl_nimmt_nur_einen_wahrheitswert_entgegen() {
        // Die Signatur ist die Zusage aus T4: kein Titel, keine Zeit. Ändert jemand sie, ändert sich dieser Typ
        // und der Test baut nicht mehr.
        let _: fn(AppHandle, bool) = takt_timer_signal;
    }

    #[test]
    fn die_sperre_schreibt_nur_beim_uebergang_in_den_fehler() {
        let gate = FailureGate::default();
        assert!(!gate.on_result(true), "kein Fehler, keine Zeile");
        assert!(gate.on_result(false), "erster Fehler: eine Zeile");
        assert!(!gate.on_result(false), "Wiederholung: still");
        assert!(!gate.on_result(false));
        assert!(!gate.on_result(true), "Erholung: keine Zeile");
        assert!(gate.on_result(false), "neuer Fehler nach Erholung: wieder eine Zeile");
    }
}

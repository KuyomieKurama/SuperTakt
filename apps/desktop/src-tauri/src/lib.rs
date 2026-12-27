//! Vor dem Sidecar-Start Datenverzeichnis absichern und Benutzername vom Betriebssystem lesen.
//! Geheimnis und Benutzername gemeinsam über stdin übertragen; die Fenster-Ereignisschleife darf dabei nicht blockieren.

mod appdata;
mod attachment;
mod datakey;
mod identity;
mod idle;
mod menu;
mod outlook_certificate;
mod quit;
mod release;
mod sidecar;
mod taskbar;

use tauri::{Manager, RunEvent, WindowEvent};

use appdata::DirectoryReport;
use identity::OsUser;
use sidecar::{ExitReason, Handshake, Service};

/// Was beim Start schiefgehen konnte, ohne dass Takt deswegen nicht startet.
///
/// Die Hülle bricht **nicht** ab, wenn die Rechte nicht gesetzt werden konnten
/// oder das Verzeichnis in einem Synchronisierungsordner liegt. Sie sagt es.
/// Ein Abbruch wäre hier falsch: Der Benutzer stünde ohne Anwendung und ohne
/// Möglichkeit da, den Zustand zu ändern (B-7.2 Punkt 3).
#[derive(Default, Clone)]
struct Startup {
    directory: Option<DirectoryReport>,
    problems: Vec<String>,
}

// Alle Aufrufer teilen das Vorbereitungsergebnis einschließlich Fehlern, ohne die Fenster-Ereignisschleife zu blockieren.
enum StartupResult {
    Pending(tauri::async_runtime::JoinHandle<Startup>),
    Ready(Startup),
}
struct StartupState(tauri::async_runtime::Mutex<StartupResult>);
impl StartupState {
    async fn ready(&self) -> Startup {
        let mut state = self.0.lock().await;
        if let StartupResult::Pending(task) = &mut *state {
            let result = task.await.unwrap_or_else(|_| Startup {
                directory: None,
                problems: vec!["Die Startvorbereitung ist fehlgeschlagen. Bitte starten Sie SuperTakt erneut.".into()],
            });
            *state = StartupResult::Ready(result);
        }
        match &*state {
            StartupResult::Ready(result) => result.clone(),
            StartupResult::Pending(_) => unreachable!(),
        }
    }
}

/// Zustand der Hülle für die Oberfläche.
#[derive(serde::Serialize)]
struct ShellState {
    directory: Option<DirectoryReport>,
    problems: Vec<String>,
    service_exit: Option<ExitReason>,
    /// Der Dienst wartet auf eine Eingabe (Passwort, Wiederherstellungsschlüssel); er läuft dann noch nicht.
    lock: Option<datakey::Lock>,
    /// Der Dienst bringt den Datenbestand gerade auf den Stand dieser Fassung; er antwortet solange nicht.
    upgrading: bool,
}

/// Das Sitzungsgeheimnis und die Anschrift des Dienstes.
///
/// Damit weist sich die **Oberfläche** aus, nicht mit dem Add-in-Token (T-011).
/// Der Wert lebt im Arbeitsspeicher und gilt für einen Start. Wer ihn liest,
/// kann in diesem Fenster alles, was die Oberfläche kann — deshalb ist die
/// Sicherheitsrichtlinie des Fensters in `tauri.conf.json` eng gesetzt und die
/// Fähigkeitenliste kurz.
#[tauri::command]
async fn takt_service_handshake(service: tauri::State<'_, Service>, startup: tauri::State<'_, StartupState>) -> Result<Handshake, String> {
    startup.ready().await;
    Ok(service.handshake())
}

/// Der Windows-Benutzername (E-010).
///
/// Eine **Abfrage**, kein gespeicherter Wert: B-8.2 Punkt 1 verlangt, dass der
/// Wert zum Zeitpunkt des Exports gefragt wird und weder in SQLite noch im
/// Anwendungszustand liegt. Es gibt bewusst keinen Gegenbefehl, der ihn setzt.
#[tauri::command]
fn takt_os_user() -> OsUser {
    identity::current()
}

/// Ablageort, Rechte und Warnungen (E-018, B-7.1, B-7.2).
#[tauri::command]
async fn takt_shell_state(app: tauri::AppHandle, startup: tauri::State<'_, StartupState>) -> Result<ShellState, String> {
    let startup = startup.ready().await;
    Ok(ShellState {
        directory: startup.directory.clone(),
        problems: startup.problems.clone(),
        service_exit: app.state::<Service>().exit_reason(),
        lock: app.state::<Service>().current_lock(),
        upgrading: app.state::<Service>().is_upgrading(),
    })
}

/// Startet den Dienst mit einer Eingabe des Benutzers: `password`, `password_new` oder `recovery` (REQ-026, D3/D5).
///
/// Die Eingabe geht über denselben Weg wie das Startgeheimnis (`stdin` des Dienstes), nie als Argument, und wird
/// weder protokolliert noch in einem Fehler wiederholt. Scheitert sie, kommt der Wartezustand mit einem Satz zurück
/// (`takt_shell_state().lock.error`); die Anwendung bleibt dabei nutzbar für einen neuen Versuch.
#[tauri::command]
fn takt_unlock(app: tauri::AppHandle, kind: String, secret: String) -> Result<(), String> {
    let service = app.state::<Service>();
    let Some(lock) = service.current_lock() else {
        return Err("SuperTakt wartet auf keine Eingabe.".to_string());
    };
    let allowed = match kind.as_str() {
        "password" => lock.password,
        "password_new" => lock.create,
        "recovery" => lock.recovery,
        _ => false,
    };
    if !allowed {
        return Err("Diese Art der Eingabe ist hier nicht vorgesehen.".to_string());
    }
    let lines = datakey::unlock_lines(&kind, &secret)?;
    drop(secret);
    service.begin_attempt();
    let user = identity::current();
    if let Err(error) = sidecar::start(&app, &user.name, &lines) {
        service.restore_lock(error.clone());
        return Err(error);
    }
    Ok(())
}

/// Beendet den Dienst und danach die Anwendung.
///
/// Der Weg über einen eigenen Befehl existiert, damit die Oberfläche einen
/// laufenden Timer vorher abfragen kann (E-036): Erst fragen, dann beenden.
#[tauri::command]
fn takt_quit(app: tauri::AppHandle) {
    app.state::<Service>().stop();
    app.exit(0);
}

/// Die Oberfläche hat `takt://beenden-angefordert` gesehen und führt das Beenden aus (Beenden-Sicherung, dann `takt_quit`).
/// Ab jetzt bremst die Hülle nicht mehr (siehe `quit.rs`).
#[tauri::command]
fn takt_quit_ack(app: tauri::AppHandle) {
    app.state::<quit::QuitCoordinator>().acknowledge(std::time::Instant::now());
}

/// Die Oberfläche bricht das Beenden ab (etwa weil der Benutzer eine Rückfrage verneint). Das nächste Kreuz beginnt von vorn.
#[tauri::command]
fn takt_quit_cancel(app: tauri::AppHandle) {
    app.state::<quit::QuitCoordinator>().cancel();
}

pub fn run() {
    let mut builder = tauri::Builder::default();

    // Muss als **erstes** Plugin stehen. Ein zweiter Takt-Start würde sonst
    // einen zweiten Sidecar auf dieselbe Datenbank setzen; der zweite bekäme
    // den Port nicht und beendete sich mit 74, aber der Benutzer stünde vor
    // einer Fehlermeldung statt vor seinem Fenster (B-1.6 Punkt 5).
    builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));

    let app = builder
        .plugin(tauri_plugin_shell::init())
        // Ordnerauswahl fuer den Exportordner (B-5.1 Punkt 1, Befund S-04).
        // Die Oberflaeche ruft `plugin:dialog|open` ueber
        // `apps/desktop/src/shell.ts`; freigegeben ist in
        // `capabilities/default.json` nur `dialog:allow-open`.
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let started = std::time::Instant::now();
            eprintln!("[start] phase=setup elapsed_ms=0");
            let service = Service::new().map_err(|error| -> Box<dyn std::error::Error> { error.into() })?;
            app.manage(service);
            app.manage(quit::QuitCoordinator::default());
            app.manage(taskbar::FailureGate::default());
            app.manage(idle::IdleMonitor::start_with_app(app.handle().clone()));
            menu::install(app.handle())?;
            let handle = app.handle().clone();
            let preparation = tauri::async_runtime::spawn_blocking(move || {
                let mut startup = Startup::default();

                // 3 — Datenverzeichnis, **vor** dem Dienst.
                match appdata::resolve(&appdata::current_environment()) {
                    Ok(dir) => match appdata::prepare(&dir) {
                        Ok(report) => {
                            appdata::rotate_startup_log(&dir);
                            handle.state::<Service>().set_startup_log_dir(dir.clone());
                            if !report.permissions_applied {
                                startup.problems.push(report.permissions_detail.clone());
                            }

                            // Die Ordnerwarnung geht **nicht** zusätzlich hierher
                            // (T-020b). Sie stand hier, solange sie sonst nirgends
                            // erschienen wäre; seit die Oberfläche sie an ihrem
                            // eigenen Platz zeigt, wäre die zweite Ablage doppelt —
                            // und die Überschrift dieser Liste, „Takt ist nicht
                            // vollständig gestartet", ist für sie schlicht falsch:
                            // Takt läuft, der Ordner liegt nur an einer Stelle, an
                            // der er nicht liegen sollte.
                            //
                            // `report.sync_warning` und `report.sync_detail`
                            // bleiben unverändert und gehen über `directory` an die
                            // Oberfläche.
                            startup.directory = Some(report);
                        }
                        // Ohne Pfad und Systemmeldung: Der Satz erscheint im Fenster (REQ-072 U5). Beides steht in der Ausgabe.
                        Err(error) => {
                            eprintln!("[start] Datenordner {} nicht nutzbar: {error}", dir.display());
                            startup.problems.push("Der Datenordner ließ sich nicht anlegen oder nicht öffnen.".to_string());
                        }
                    },
                    Err(reason) => startup.problems.push(reason.message().to_string()),
                }

                eprintln!("[start] phase=directory_ready elapsed_ms={}", started.elapsed().as_millis());
                if let Some(dir) = startup.directory.as_ref().map(|report| std::path::Path::new(&report.path)) {
                    appdata::append_startup_log(
                        dir,
                        &format!("[start] phase=directory_ready elapsed_ms={}", started.elapsed().as_millis()),
                    );
                }

                // 4 — Der Benutzername, vom Betriebssystem (E-010, B-8.1). Er geht
                // als zweite Startzeile an den Dienst (E-042) und ist dort Pflicht:
                // Ohne ihn startet er nicht, weil ein Export ohne Urheber nicht
                // nachvollziehbar wäre.
                //
                // The bare name, never `qualified_name`: `WindowsUser` carries the
                // user name without domain (A-28.4, E-120 F-14). The service strips
                // a domain once more at the handshake (`userNameWithoutDomain`).
                let os_user = identity::current();

                // 5 — Sidecar. Ein Fehlschlag beendet Takt nicht: Das Fenster soll
                // erscheinen und den Grund nennen können.
                //
                // Zuerst der Datenschlüssel (REQ-026): Schlüsselspeicher oder Eingabe des Benutzers.
                let key_plan = match startup.directory.as_ref() {
                    Some(report) => datakey::plan(std::path::Path::new(&report.path)),
                    None => {
                        handle.state::<Service>().fail_with_reason("folder_unusable");
                        return startup;
                    }
                };
                match key_plan {
                    datakey::Plan::NewerVersion => handle.state::<Service>().fail_with_reason("keys_newer_version"),
                    datakey::Plan::Ready(lines) => {
                        if let Err(error) = sidecar::start(&handle, &os_user.name, &lines) {
                            startup.problems.push(error);
                        }
                    }
                    datakey::Plan::Locked(lock) => handle.state::<Service>().set_lock(lock),
                    datakey::Plan::Failed(sentence) => handle.state::<Service>().fail(sentence),
                }

                eprintln!("[start] phase=sidecar_spawned elapsed_ms={}", started.elapsed().as_millis());
                if let Some(dir) = startup.directory.as_ref().map(|report| std::path::Path::new(&report.path)) {
                    appdata::append_startup_log(
                        dir,
                        &format!("[start] phase=sidecar_spawned elapsed_ms={}", started.elapsed().as_millis()),
                    );
                }
                startup
            });
            app.manage(StartupState(tauri::async_runtime::Mutex::new(StartupResult::Pending(preparation))));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            takt_service_handshake,
            takt_os_user,
            takt_shell_state,
            takt_unlock,
            takt_quit,
            takt_quit_ack,
            takt_quit_cancel,
            idle::takt_idle_activity,
            // Zeichen „Timer läuft“ am Taskleisten-/Dock-Symbol (REQ-034). Ein Wahrheitswert, kein Titel, keine Zeit.
            taskbar::takt_timer_signal,
            outlook_certificate::takt_outlook_certificate,
            outlook_certificate::takt_trust_outlook_certificate,
            // Versionsprüfung (Abschnitt 18). Beide Befehle stehen in
            // `release.rs`; die Begründung, warum der zweite **keine** Adresse
            // entgegennimmt, steht dort und nicht hier.
            release::takt_installed_version,
            release::takt_open_release,
            // Anhänge (Abschnitt 19, E-072). Zwei Befehle, je genau ein
            // `String`, getrennt nach Art (A-A-1) — ein gemeinsamer Befehl mit
            // einem Typkennzeichen wäre der Weg, eine Adresse durch die
            // Pfadprüfung zu schicken. Ein **Bild** hat keinen Befehl: Es
            // öffnet nichts nach draußen (E-072 Punkt 2). Die Begründung zu
            // jeder einzelnen Prüfung steht in `attachment.rs`.
            attachment::takt_open_attachment_link,
            attachment::takt_open_attachment_file
        ])
        .on_window_event(|window, event| match event {
            // Das Fensterkreuz geht denselben Weg wie das Menü „SuperTakt beenden“ (REQ-028 A2): Die Oberfläche macht die
            // Beenden-Sicherung und beendet über `takt_quit`. Die Hülle wartet nie unbegrenzt darauf — `quit::begin`.
            WindowEvent::CloseRequested { api, .. } => {
                if quit::begin(window.app_handle()) {
                    api.prevent_close();
                }
            }
            // Zweiter Halt: Das Fenster ist weg, der Dienst darf nicht überleben.
            WindowEvent::Destroyed => {
                window.app_handle().state::<Service>().stop();
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("SuperTakt ließ sich nicht aufbauen");

    app.run(|handle, event| {
        // Zweiter Halt. `Exit` kommt auch dann, wenn kein Fensterereignis
        // gelaufen ist — etwa bei `app.exit(0)` aus dem Menü.
        if matches!(event, RunEvent::Exit) {
            handle.state::<Service>().stop();
        }
    });
}

#[cfg(test)]
mod startup_tests {
    use super::*;

    #[test]
    fn preparation_is_shared_and_does_not_block_async_work() {
        let (send, receive) = std::sync::mpsc::channel();
        let worker = tauri::async_runtime::spawn_blocking(move || {
            receive.recv_timeout(std::time::Duration::from_secs(2)).unwrap();
            Startup { directory: None, problems: vec!["test finding".into()] }
        });
        let state = std::sync::Arc::new(StartupState(tauri::async_runtime::Mutex::new(StartupResult::Pending(worker))));
        tauri::async_runtime::block_on(async {
            let reader = state.clone();
            let result = tauri::async_runtime::spawn(async move { reader.ready().await });
            tauri::async_runtime::spawn(async move { send.send(()).unwrap(); }).await.unwrap();
            assert_eq!(result.await.unwrap().problems, vec!["test finding"]);
            assert_eq!(state.ready().await.problems, vec!["test finding"]);
        });
    }

    #[test]
    fn failed_worker_becomes_a_visible_startup_problem() {
        let worker = tauri::async_runtime::spawn_blocking(|| -> Startup { panic!("test worker failure") });
        let state = StartupState(tauri::async_runtime::Mutex::new(StartupResult::Pending(worker)));
        let result = tauri::async_runtime::block_on(state.ready());
        assert_eq!(result.problems.len(), 1);
        assert!(result.directory.is_none());
    }
}

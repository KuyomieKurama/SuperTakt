/*
 * Die sichtbare Menüleiste lebt seit REQ-029 im Webview. Nur macOS behält
 * zusätzlich dieses native Menü: Cmd+Q und die systemeigenen Bearbeiten-
 * Kürzel gehören dort zur globalen Menüleiste. Windows und Linux installieren
 * bewusst keines; sonst entstünde dort wieder eine zweite Menüleiste.
 */

#[cfg(target_os = "macos")]
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
#[cfg(target_os = "macos")]
use tauri::{AppHandle, Emitter, Manager};
#[cfg(target_os = "macos")]
use crate::quit;
#[cfg(target_os = "macos")]
use crate::sidecar::Service;

#[cfg(target_os = "macos")]
pub fn install(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let quit = MenuItemBuilder::with_id("takt.beenden", "SuperTakt beenden")
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;
    let settings = MenuItemBuilder::with_id("takt.einstellungen", "Einstellungen …")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;
    let about = MenuItemBuilder::with_id("takt.ueber", "Über SuperTakt").build(app)?;

    let application = SubmenuBuilder::new(app, "SuperTakt")
        .item(&settings).separator().item(&quit).build()?;
    let edit = SubmenuBuilder::new(app, "Bearbeiten")
        .item(&PredefinedMenuItem::undo(app, Some("Rückgängig"))?)
        .item(&PredefinedMenuItem::redo(app, Some("Wiederherstellen"))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some("Ausschneiden"))?)
        .item(&PredefinedMenuItem::copy(app, Some("Kopieren"))?)
        .item(&PredefinedMenuItem::paste(app, Some("Einfügen"))?)
        .item(&PredefinedMenuItem::select_all(app, Some("Alles auswählen"))?)
        .build()?;
    let help = SubmenuBuilder::new(app, "Hilfe").item(&about).build()?;
    app.set_menu(MenuBuilder::new(app).items(&[&application, &edit, &help]).build()?)?;

    app.on_menu_event(|app, event| match event.id().as_ref() {
        "takt.beenden" => {
            // Auch Cmd+Q bleibt auf dem einen REQ-028-Weg des Fensterkreuzes.
            if !quit::begin(app) {
                app.state::<Service>().stop();
                app.exit(0);
            }
        }
        "takt.einstellungen" => { let _ = app.emit("takt://einstellungen-oeffnen", ()); }
        "takt.ueber" => { let _ = app.emit("takt://ueber-oeffnen", ()); }
        _ => {}
    });
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn install(_app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    Ok(())
}


use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager};

use crate::quit;
use crate::sidecar::Service;

pub fn install(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let quit = MenuItemBuilder::with_id("takt.beenden", "SuperTakt beenden")
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;

    let settings = MenuItemBuilder::with_id("takt.einstellungen", "Einstellungen …")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;

    let about = MenuItemBuilder::with_id("takt.ueber", "Über SuperTakt").build(app)?;

    let application = SubmenuBuilder::new(app, "SuperTakt")
        .item(&settings)
        .separator()
        .item(&quit)
        .build()?;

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

    let menu = MenuBuilder::new(app)
        .items(&[&application, &edit, &help])
        .build()?;
    app.set_menu(menu)?;

    app.on_menu_event(|app, event| match event.id().as_ref() {
        "takt.beenden" => {
            // Derselbe Weg wie das Fensterkreuz (`quit::begin`): Die Oberfläche bekommt Gelegenheit, einen laufenden Timer
            // zu erfragen (E-036) und die Beenden-Sicherung zu machen, und beendet danach über `takt_quit`. Schweigt sie,
            // bremst die Hülle selbst. Gibt es nichts zu sichern, endet die Anwendung sofort.
            if !quit::begin(app) {
                app.state::<Service>().stop();
                app.exit(0);
            }
        }
        "takt.einstellungen" => {
            let _ = app.emit("takt://einstellungen-oeffnen", ());
        }
        "takt.ueber" => {
            let _ = app.emit("takt://ueber-oeffnen", ());
        }
        _ => {}
    });

    let _ = app.get_webview_window("main");
    Ok(())
}

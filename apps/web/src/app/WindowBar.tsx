import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Menu as Ark } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { Icon } from "../shared/ui/Icon";
import { isShellAvailable, windowControls } from "@takt/desktop/shell";
import { describeEditTarget, runEditCommand } from "./windowBarEdit";
import {
  altStep,
  editAvailability,
  globalShortcut,
  maximizeLabel,
  runWindowAction,
  shortcutText,
  type EditCommand,
  type WindowAction,
  type WindowFailure,
} from "./windowBarLogic";
import { windowBarTexts } from "./windowBarTexts";

export interface WindowBarProps {
  /** `null`: Die Arbeitsfläche läuft noch nicht (Verbinden, Sperrbild, Fehler); der Eintrag ist dann gesperrt. */
  readonly onSettings: (() => void) | null;
  readonly onAbout: (() => void) | null;
  readonly onWindowFailure: (failure: WindowFailure) => void;
  /** Ein Bearbeiten-Befehl aus dem Menü konnte nichts bewirken (etwa Einfügen ohne Zugriff auf die Zwischenablage). */
  readonly onEditFailure: (command: EditCommand) => void;
}

type MenuName = "application" | "edit" | "help";

const MENU_NAMES: readonly MenuName[] = ["application", "edit", "help"];

function isMac(): boolean {
  return typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
}

interface Entry {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  readonly reason?: string;
  readonly onSelect: () => void;
}

type MenuItemDef = Entry | "separator";

interface AppMenuProps {
  readonly name: MenuName;
  readonly label: string;
  readonly open: boolean;
  readonly mac: boolean;
  readonly items: readonly MenuItemDef[];
  readonly onOpenChange: (open: boolean) => void;
  readonly triggerRef: (node: HTMLButtonElement | null) => void;
  readonly onTriggerKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  readonly onContentKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  /** Wird erst ausgeführt, wenn das Menü geschlossen und der Fokus an Ark zurückgegeben ist. */
  readonly onChoose: (action: () => void) => void;
}

function AppMenu({ name, label, open, mac, items, onOpenChange, triggerRef, onTriggerKeyDown, onContentKeyDown, onChoose }: AppMenuProps) {
  return (
    <Ark.Root open={open} onOpenChange={(details) => onOpenChange(details.open)} positioning={{ placement: "bottom-start", gutter: 4 }}>
      <Ark.Trigger
        ref={triggerRef}
        className="windowbar__menu-trigger"
        role="menuitem"
        aria-haspopup="menu"
        aria-label={label}
        data-menu={name}
        onKeyDown={onTriggerKeyDown}
      >
        {label}
      </Ark.Trigger>
      <Portal>
        <Ark.Positioner className="popover-layer">
          <Ark.Content className="menu windowbar__menu" onKeyDown={onContentKeyDown}>
            {items.map((item, index) => {
              if (item === "separator") return <Ark.Separator key={`separator-${String(index)}`} className="menu__separator" />;
              const reasonId = `windowbar-reason-${item.id}`;
              const disabled = item.disabled === true;
              return (
                <Ark.Item
                  key={item.id}
                  value={item.id}
                  disabled={disabled}
                  className={item.danger === true ? "menu__item menu__item--danger" : "menu__item"}
                  onClick={() => { if (!disabled) onChoose(item.onSelect); }}
                  {...(disabled && item.reason !== undefined ? { title: item.reason, "aria-describedby": reasonId } : {})}
                >
                  <span className="menu__item-label">
                    {item.label}
                    {disabled && item.reason !== undefined ? <span id={reasonId} className="menu__item-reason">{item.reason}</span> : null}
                  </span>
                  {item.shortcut === undefined ? null : <kbd className="menu__item-shortcut">{shortcutText(item.shortcut, mac)}</kbd>}
                </Ark.Item>
              );
            })}
          </Ark.Content>
        </Ark.Positioner>
      </Portal>
    </Ark.Root>
  );
}

function insideBar(element: Element | null, bar: HTMLElement | null): boolean {
  if (element === null) return false;
  return (bar !== null && bar.contains(element)) || element.closest(".windowbar__menu") !== null;
}

/**
 * Einheitliche Fenster- und Menüleiste (REQ-029 M1–M5).
 *
 * Links beginnen direkt die Menüs (REQ-030: keine eigene Marke, die Seitenleiste trägt Logo und Name).
 * Der freie Kasten ist der einzige Drag-Bereich. Tauri erkennt dort Klick und
 * Doppelklick selbst über `data-tauri-drag-region`; interaktive Nachbarn tragen
 * das Attribut absichtlich nicht.
 *
 * Fokus: Alt oder F10 (Windows/Linux) nimmt den Fokus in die Leiste und merkt sich dabei das Element, das ihn
 * vorher hatte (`returnTarget`). Alt/F10 erneut oder Escape auf dem Auslöser geben ihn dorthin zurück; Escape
 * im geöffneten Panel schließt nur das Panel und lässt den Fokus auf dem Auslöser (wie unter Windows üblich).
 * Dasselbe gemerkte Element ist das Ziel der Bearbeiten-Befehle.
 */
export function WindowBar({ onSettings, onAbout, onWindowFailure, onEditFailure }: WindowBarProps) {
  const mac = useMemo(isMac, []);
  const text = windowBarTexts();
  const [open, setOpen] = useState<MenuName | null>(null);
  const [maximized, setMaximized] = useState(false);
  const [windowActive, setWindowActive] = useState(true);
  const [busy, setBusy] = useState<WindowAction | null>(null);
  const [pasteBlocked, setPasteBlocked] = useState(false);
  const [editVersion, setEditVersion] = useState(0);
  const rootRef = useRef<HTMLElement | null>(null);
  const triggerRefs = useRef<Record<MenuName, HTMLButtonElement | null>>({ application: null, edit: null, help: null });
  const lastMenu = useRef<MenuName>("application");
  const returnTarget = useRef<HTMLElement | null>(null);
  const altArmed = useRef(false);
  const maximizedRef = useRef(false);
  maximizedRef.current = maximized;

  const refreshMaximized = useCallback(() => {
    if (!isShellAvailable()) return;
    void windowControls.isMaximized().then(setMaximized).catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshMaximized();
    setWindowActive(document.hasFocus());
    const onBlur = () => { altArmed.current = false; setWindowActive(false); };
    const onFocus = () => setWindowActive(true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    let disposed = false;
    let disposeResize: (() => void) | undefined;
    let disposeFocus: (() => void) | undefined;
    if (isShellAvailable()) {
      void windowControls.onResized(refreshMaximized).then((off) => { if (disposed) off(); else disposeResize = off; }).catch(() => undefined);
      void windowControls.onFocusChanged(setWindowActive).then((off) => { if (disposed) off(); else disposeFocus = off; }).catch(() => undefined);
    }
    return () => {
      disposed = true;
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      disposeResize?.();
      disposeFocus?.();
    };
  }, [refreshMaximized]);

  /** Das Element merken, das den Fokus hatte, bevor die Leiste ihn nimmt. Innerhalb der Leiste bleibt der alte Merker. */
  const rememberReturnTarget = useCallback(() => {
    const active = document.activeElement;
    if (insideBar(active, rootRef.current)) return;
    returnTarget.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, []);

  /** Ark holt den Fokus beim Schließen per Microtask zum Auslöser zurück; unsere Rückgabe kommt danach. */
  const afterClose = useCallback((run: () => void) => { window.setTimeout(run, 0); }, []);

  const leaveMenubar = useCallback(() => {
    setOpen(null);
    afterClose(() => {
      const target = returnTarget.current;
      returnTarget.current = null;
      if (target !== null && target.isConnected) target.focus({ preventScroll: true });
      else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
  }, [afterClose]);

  const enterMenubar = useCallback(() => {
    rememberReturnTarget();
    setOpen(null);
    (triggerRefs.current[lastMenu.current] ?? triggerRefs.current.application)?.focus({ preventScroll: true });
  }, [rememberReturnTarget]);

  const action = useCallback((kind: WindowAction) => {
    if (!isShellAvailable() || busy !== null) return;
    setBusy(kind);
    void runWindowAction(kind, windowControls, maximizedRef.current).then((failure) => {
      if (failure === null) { if (kind === "maximize") refreshMaximized(); }
      else onWindowFailure(failure);
    }).finally(() => setBusy(null));
  }, [busy, onWindowFailure, refreshMaximized]);

  // Die Tastaturbehandlung hängt einmal am Fenster und liest die jeweils neueste Aktion über den Merker.
  const latest = useRef({ action, onSettings });
  latest.current = { action, onSettings };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        // Alt gehörte zu einem Tastenkürzel der Seite; das Loslassen darf den Fokus nicht in die Leiste holen.
        altArmed.current = false;
        return;
      }
      const shortcut = globalShortcut(event, mac);
      if (shortcut === "settings") {
        event.preventDefault();
        latest.current.onSettings?.();
        return;
      }
      if (shortcut === "quit") {
        // Derselbe Weg wie das Fensterkreuz: `close()` löst `CloseRequested` aus, `quit::begin` führt (REQ-028).
        event.preventDefault();
        latest.current.action("close");
        return;
      }
      if (mac) return;
      const step = altStep(altArmed.current, { type: "keydown", key: event.key, ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey });
      altArmed.current = step.armed;
      if (step.toggle) {
        event.preventDefault();
        if (insideBar(document.activeElement, rootRef.current)) leaveMenubar();
        else enterMenubar();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (mac) return;
      const step = altStep(altArmed.current, { type: "keyup", key: event.key, ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey });
      altArmed.current = step.armed;
      if (step.toggle) {
        event.preventDefault();
        if (insideBar(document.activeElement, rootRef.current)) leaveMenubar();
        else enterMenubar();
      }
    };
    const onPointerDown = () => { altArmed.current = false; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [enterMenubar, leaveMenubar, mac]);

  const selectMenu = useCallback((name: MenuName, next: boolean) => {
    if (next) {
      lastMenu.current = name;
      rememberReturnTarget();
      setEditVersion((version) => version + 1);
    }
    setOpen(next ? name : null);
  }, [rememberReturnTarget]);

  /** Pfeil links/rechts wechselt den Auslöser (mit Umlauf); ist ein Panel offen, öffnet das Nachbarmenü. */
  const moveMenu = useCallback((name: MenuName, direction: -1 | 1, keepOpen: boolean) => {
    const next = MENU_NAMES[(MENU_NAMES.indexOf(name) + direction + MENU_NAMES.length) % MENU_NAMES.length]!;
    lastMenu.current = next;
    if (keepOpen) {
      setEditVersion((version) => version + 1);
      setOpen(next);
      return;
    }
    setOpen(null);
    triggerRefs.current[next]?.focus({ preventScroll: true });
  }, []);

  const triggerKeyDown = useCallback((name: MenuName) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft") { event.preventDefault(); moveMenu(name, -1, false); }
    else if (event.key === "ArrowRight") { event.preventDefault(); moveMenu(name, 1, false); }
    else if (event.key === "Escape") { event.preventDefault(); leaveMenubar(); }
  }, [leaveMenubar, moveMenu]);

  const contentKeyDown = useCallback((name: MenuName) => (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") { event.preventDefault(); moveMenu(name, -1, true); }
    else if (event.key === "ArrowRight") { event.preventDefault(); moveMenu(name, 1, true); }
    // Escape schließt das Panel (Ark) und lässt den Fokus auf dem Auslöser. Ark gibt ihn per Microtask zurück; nach einem
    // Wechsel zwischen Panels geschah das nicht verlässlich (1 von 60 Läufen), daher setzt die Leiste ihn selbst.
    else if (event.key === "Escape") afterClose(() => triggerRefs.current[name]?.focus({ preventScroll: true }));
  }, [afterClose, moveMenu]);

  /** Aktion erst nach dem Schließen des Menüs ausführen: Dann hat Ark seinen Fokus-Rückgriff auf den Auslöser beendet. */
  const choose = useCallback((run: () => void) => { afterClose(run); }, [afterClose]);

  const runEdit = useCallback((command: EditCommand) => {
    const target = returnTarget.current;
    void runEditCommand(command, target).then((done) => {
      if (!done) throw new Error("edit-failed");
    }).catch(() => {
      if (command === "paste") setPasteBlocked(true);
      onEditFailure(command);
    });
  }, [onEditFailure]);

  const settingsEntry: Entry = {
    id: "settings", label: text.settings, shortcut: "Ctrl+,",
    ...(onSettings === null ? { disabled: true, reason: text.notReady } : {}),
    onSelect: () => onSettings?.(),
  };
  const aboutEntry: Entry = {
    id: "about", label: text.about,
    ...(onAbout === null ? { disabled: true, reason: text.notReady } : {}),
    onSelect: () => onAbout?.(),
  };

  // `editVersion` zählt jedes Öffnen: Der Zustand des Feldes wird beim Öffnen gelesen, nicht bei jedem Rendern.
  const editContext = useMemo(
    () => describeEditTarget(returnTarget.current, { pasteBlocked, mac }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editVersion, pasteBlocked, mac],
  );
  const editEntry = (command: EditCommand, id: string, label: string, shortcut: string): Entry => {
    const availability = editAvailability(command, editContext);
    return {
      id, label, shortcut,
      ...(availability.enabled ? {} : { disabled: true, reason: availability.reason ?? "" }),
      onSelect: () => runEdit(command),
    };
  };

  const applicationItems: readonly MenuItemDef[] = [
    settingsEntry,
    "separator",
    { id: "quit", label: text.quit, shortcut: "Ctrl+Q", danger: true, onSelect: () => action("close") },
  ];
  const editItems: readonly MenuItemDef[] = [
    editEntry("undo", "undo", text.undo, "Ctrl+Z"),
    editEntry("redo", "redo", text.redo, "Ctrl+Shift+Z"),
    "separator",
    editEntry("cut", "cut", text.cut, "Ctrl+X"),
    editEntry("copy", "copy", text.copy, "Ctrl+C"),
    editEntry("paste", "paste", text.paste, "Ctrl+V"),
    editEntry("selectAll", "select-all", text.selectAll, "Ctrl+A"),
  ];
  const helpItems: readonly MenuItemDef[] = [aboutEntry];

  const menus: readonly { readonly name: MenuName; readonly label: string; readonly items: readonly MenuItemDef[] }[] = [
    { name: "application", label: "SuperTakt", items: applicationItems },
    { name: "edit", label: text.menuEdit, items: editItems },
    { name: "help", label: text.menuHelp, items: helpItems },
  ];

  const maximizeText = maximizeLabel(maximized);
  const busyProps = (kind: WindowAction): { "aria-busy": boolean; "aria-disabled": boolean } => ({ "aria-busy": busy === kind, "aria-disabled": busy === kind });

  return (
    <header
      ref={(node) => { rootRef.current = node; }}
      className={windowActive ? "windowbar" : "windowbar windowbar--inactive"}
      // REQ-030: Kein sichtbares Symbol und kein Schriftzug mehr; der Name der Leiste bleibt für Screenreader.
      aria-label="SuperTakt"
      // Capture: noch bevor der Klick den Fokus verschiebt, wird das Feld gemerkt, auf das sich ein Bearbeiten-Befehl bezieht.
      onPointerDownCapture={rememberReturnTarget}
    >
      <nav className="windowbar__menubar" role="menubar" aria-label={text.barLabel}>
        {menus.map((menu) => (
          <AppMenu
            key={menu.name}
            name={menu.name}
            label={menu.label}
            open={open === menu.name}
            mac={mac}
            items={menu.items}
            onOpenChange={(next) => selectMenu(menu.name, next)}
            triggerRef={(node) => { triggerRefs.current[menu.name] = node; }}
            onTriggerKeyDown={triggerKeyDown(menu.name)}
            onContentKeyDown={contentKeyDown(menu.name)}
            onChoose={choose}
          />
        ))}
      </nav>
      <div className="windowbar__drag" data-tauri-drag-region="deep" aria-hidden="true" />
      <div className="windowbar__controls" role="group" aria-label={text.controlsLabel}>
        <button type="button" className="windowbar__control" aria-label={text.minimize} title={text.minimize} {...busyProps("minimize")} onClick={() => action("minimize")}><Icon name="minimize" size={16} /></button>
        <button type="button" className="windowbar__control" aria-label={maximizeText} title={maximizeText} {...busyProps("maximize")} onClick={() => action("maximize")}><Icon name={maximized ? "restore" : "maximize"} size={16} /></button>
        <button type="button" className="windowbar__control windowbar__control--close" aria-label={text.close} title={text.close} {...busyProps("close")} onClick={() => action("close")}><Icon name="x" size={16} /></button>
      </div>
    </header>
  );
}

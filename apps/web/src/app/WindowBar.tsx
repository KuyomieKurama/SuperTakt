import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { Menu as Ark } from "@ark-ui/react/menu";
import { Portal } from "@ark-ui/react/portal";
import { Icon } from "../shared/ui/Icon";
import { isShellAvailable, windowControls } from "@takt/desktop/shell";

export interface WindowBarProps {
  readonly onSettings: () => void;
  readonly onAbout: () => void;
  readonly onWindowFailure: (action: "minimized" | "maximized" | "restored" | "closed") => void;
}

type MenuName = "application" | "edit" | "help";

const MENU_NAMES: readonly MenuName[] = ["application", "edit", "help"];

function isMac(): boolean {
  return typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
}

function shortcut(key: string): string {
  return isMac() ? key.replace("Strg+", "⌘") : key;
}

function edit(command: "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll"): void {
  // `execCommand` ist hier bewusst der Browser-Standardweg: Er trifft genau das
  // gerade fokussierte native Textfeld und erfindet keine zweite Bearbeitungshistorie.
  document.execCommand(command);
}

interface AppMenuProps {
  readonly label: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly triggerRef: (node: HTMLButtonElement | null) => void;
  readonly onTriggerKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  readonly children: ReactNode;
}

function AppMenu({ label, open, onOpenChange, triggerRef, onTriggerKeyDown, children }: AppMenuProps) {
  return (
    <Ark.Root open={open} onOpenChange={(details) => onOpenChange(details.open)} positioning={{ placement: "bottom-start", gutter: 4 }}>
      <Ark.Trigger
        ref={triggerRef}
        className="windowbar__menu-trigger"
        role="menuitem"
        aria-haspopup="menu"
        aria-label={label}
        onKeyDown={onTriggerKeyDown}
      >
        {label}
      </Ark.Trigger>
      <Portal>
        <Ark.Positioner className="popover-layer">
          <Ark.Content className="menu windowbar__menu" aria-label={`${label}-Menü`}>
            {children}
          </Ark.Content>
        </Ark.Positioner>
      </Portal>
    </Ark.Root>
  );
}

interface MenuActionProps {
  readonly label: string;
  readonly shortcut?: string;
  readonly danger?: boolean;
  readonly onSelect: () => void;
}

function MenuAction({ label, shortcut: shortcutText, danger = false, onSelect }: MenuActionProps) {
  return (
    <Ark.Item value={label} className={danger ? "menu__item menu__item--danger" : "menu__item"} onClick={onSelect}>
      <span className="menu__item-label">{label}</span>
      {shortcutText === undefined ? null : <kbd className="menu__item-shortcut">{shortcut(shortcutText)}</kbd>}
    </Ark.Item>
  );
}

/**
 * Einheitliche Fenster- und Menüleiste (REQ-029 M1–M5).
 *
 * Der freie Kasten ist der einzige Drag-Bereich. Tauri erkennt dort Klick und
 * Doppelklick selbst über `data-tauri-drag-region`; interaktive Nachbarn tragen
 * das Attribut absichtlich nicht.
 */
export function WindowBar({ onSettings, onAbout, onWindowFailure }: WindowBarProps) {
  const [open, setOpen] = useState<MenuName | null>(null);
  const [maximized, setMaximized] = useState(false);
  const [busy, setBusy] = useState<"minimize" | "maximize" | "close" | null>(null);
  const triggerRefs = useRef<Record<MenuName, HTMLButtonElement | null>>({ application: null, edit: null, help: null });
  const lastMenu = useRef<MenuName>("application");

  const refreshMaximized = useCallback(() => {
    if (!isShellAvailable()) return;
    void windowControls.isMaximized().then(setMaximized).catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshMaximized();
    if (!isShellAvailable()) return;
    let disposeResize: (() => void) | undefined;
    let disposeFocus: (() => void) | undefined;
    void windowControls.onResized(refreshMaximized).then((off) => { disposeResize = off; }).catch(() => undefined);
    void windowControls.onFocusChanged(() => undefined).then((off) => { disposeFocus = off; }).catch(() => undefined);
    return () => { disposeResize?.(); disposeFocus?.(); };
  }, [refreshMaximized]);

  useEffect(() => {
    const focusMenubar = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (!event.altKey && event.key !== "F10")) return;
      if (event.altKey && event.key !== "Alt" && event.key !== "F10") return;
      event.preventDefault();
      const target = triggerRefs.current[lastMenu.current] ?? triggerRefs.current.application;
      target?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", focusMenubar);
    return () => window.removeEventListener("keydown", focusMenubar);
  }, []);

  const selectMenu = useCallback((name: MenuName, next: boolean) => {
    if (next) lastMenu.current = name;
    setOpen(next ? name : null);
  }, []);

  const moveMenu = useCallback((name: MenuName, direction: -1 | 1) => {
    const next = MENU_NAMES[(MENU_NAMES.indexOf(name) + direction + MENU_NAMES.length) % MENU_NAMES.length]!;
    lastMenu.current = next;
    setOpen(null);
    triggerRefs.current[next]?.focus({ preventScroll: true });
  }, []);

  const triggerKeyDown = useCallback((name: MenuName) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft") { event.preventDefault(); moveMenu(name, -1); }
    else if (event.key === "ArrowRight") { event.preventDefault(); moveMenu(name, 1); }
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(name); }
    else if (event.key === "Escape") { event.preventDefault(); setOpen(null); }
  }, [moveMenu]);

  const action = useCallback((kind: "minimize" | "maximize" | "close") => {
    if (!isShellAvailable()) return;
    setBusy(kind);
    const request = kind === "minimize" ? windowControls.minimize : kind === "maximize" ? windowControls.toggleMaximize : windowControls.close;
    void request().then(() => {
      if (kind === "maximize") refreshMaximized();
    }).catch(() => onWindowFailure(kind === "minimize" ? "minimized" : kind === "maximize" ? (maximized ? "restored" : "maximized") : "closed"))
      .finally(() => setBusy(null));
  }, [maximized, onWindowFailure, refreshMaximized]);

  return (
    <header className="windowbar">
      <div className="windowbar__brand" aria-label="SuperTakt">
        <img src="/favicon-192.png" alt="" />
        <span>SuperTakt</span>
      </div>
      <nav className="windowbar__menubar" role="menubar" aria-label="Anwendungsmenü">
        <AppMenu label="SuperTakt" open={open === "application"} onOpenChange={(next) => selectMenu("application", next)} triggerRef={(node) => { triggerRefs.current.application = node; }} onTriggerKeyDown={triggerKeyDown("application")}>
          <MenuAction label="Einstellungen …" shortcut="Strg+," onSelect={onSettings} />
          <Ark.Separator className="menu__separator" />
          <MenuAction label="SuperTakt beenden" shortcut="Strg+Q" danger onSelect={() => action("close")} />
        </AppMenu>
        <AppMenu label="Bearbeiten" open={open === "edit"} onOpenChange={(next) => selectMenu("edit", next)} triggerRef={(node) => { triggerRefs.current.edit = node; }} onTriggerKeyDown={triggerKeyDown("edit")}>
          <MenuAction label="Rückgängig" shortcut="Strg+Z" onSelect={() => edit("undo")} />
          <MenuAction label="Wiederherstellen" shortcut="Strg+Umschalt+Z" onSelect={() => edit("redo")} />
          <Ark.Separator className="menu__separator" />
          <MenuAction label="Ausschneiden" shortcut="Strg+X" onSelect={() => edit("cut")} />
          <MenuAction label="Kopieren" shortcut="Strg+C" onSelect={() => edit("copy")} />
          <MenuAction label="Einfügen" shortcut="Strg+V" onSelect={() => edit("paste")} />
          <MenuAction label="Alles auswählen" shortcut="Strg+A" onSelect={() => edit("selectAll")} />
        </AppMenu>
        <AppMenu label="Hilfe" open={open === "help"} onOpenChange={(next) => selectMenu("help", next)} triggerRef={(node) => { triggerRefs.current.help = node; }} onTriggerKeyDown={triggerKeyDown("help")}>
          <MenuAction label="Über SuperTakt" onSelect={onAbout} />
        </AppMenu>
      </nav>
      <div className="windowbar__drag" data-tauri-drag-region="deep" aria-hidden="true" />
      <div className="windowbar__controls" aria-label="Fenstersteuerung">
        <button type="button" className="windowbar__control" aria-label="Minimieren" title="Minimieren" disabled={busy === "minimize"} aria-busy={busy === "minimize"} onClick={() => action("minimize")}><Icon name="minimize" size={16} /></button>
        <button type="button" className="windowbar__control" aria-label={maximized ? "Wiederherstellen" : "Maximieren"} title={maximized ? "Wiederherstellen" : "Maximieren"} disabled={busy === "maximize"} aria-busy={busy === "maximize"} onClick={() => action("maximize")}><Icon name={maximized ? "restore" : "maximize"} size={16} /></button>
        <button type="button" className="windowbar__control windowbar__control--close" aria-label="Schließen" title="Schließen" disabled={busy === "close"} aria-busy={busy === "close"} onClick={() => action("close")}><Icon name="x" size={16} /></button>
      </div>
    </header>
  );
}

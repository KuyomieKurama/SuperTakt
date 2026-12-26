import { DESIGN_THEMES } from './design-themes.generated.ts';
/**
 * Takt — Einstellungen (A-9, E-009, E-011). Tabelle `app_setting`.
 */

import type { ExportTemplateId, Timestamp } from './kernel.ts';
import type { RoundingMode } from './rounding.ts';

/** `system` ist eine ausdrückliche Wahl und kein fehlender Wert. */
export type Theme = 'system' | 'light' | 'dark';

/** Gestaltung unabhängig vom Farbmodus (A-21.4). */
export { DESIGN_THEMES } from './design-themes.generated.ts';
export type DesignTheme = (typeof DESIGN_THEMES)[number];
export type Density = 'comfortable' | 'compact';
/** Stärke der nicht essenziellen Bewegungen in der Oberfläche. */
export const MOTION_INTENSITIES = ['reduced', 'subtle', 'expressive'] as const;
export type MotionIntensity = (typeof MOTION_INTENSITIES)[number];

/** Width of the columns on a board with several columns (A-27.18). */
export const KANBAN_COLUMN_WIDTHS = ['narrow', 'normal', 'wide'] as const;
export type KanbanColumnWidth = (typeof KANBAN_COLUMN_WIDTHS)[number];

/** A missing or unknown value means `normal`: a view setting must not stop a screen from loading. */
export function toKanbanColumnWidth(value: unknown): KanbanColumnWidth {
  return KANBAN_COLUMN_WIDTHS.find((width) => width === value) ?? 'normal';
}

/** Language of the main interface (A-28.2). The add-in and service messages stay German. */
export const UI_LANGUAGES = ['de', 'en'] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

/** Das Add-in-Token liegt außerhalb der Datenbank in einer eigenen Datei. */
export interface AppSettings {
  /**
   * Zielordner für Exportdateien (E-011). `null` bedeutet: noch nicht gewählt,
   * Export nicht möglich. Der Pfad ist Benutzereingabe und wird bei jedem Lauf
   * neu geprüft, nicht nur beim Setzen (R-11).
   */
  readonly exportDirectory: string | null;
  readonly activeExportTemplateId: ExportTemplateId | null;
  /** Umschaltbar; der verwendete Modus wird je Exportlauf mitgeschrieben (E-008). */
  readonly roundingMode: RoundingMode;
  readonly locale: string;
  readonly theme: Theme;
  readonly designTheme: DesignTheme;
  readonly density: Density;
  readonly motionIntensity: MotionIntensity;
  readonly kanbanColumnWidth: KanbanColumnWidth;
  readonly promptOnTimerStop: boolean;
  readonly idleDetectionEnabled: boolean;
  readonly idleKeepTimerRunning: boolean;
  readonly idleThresholdMinutes: number;
  /**
   * Überspringt dauerhaft genau eine Fassung. Den gespeicherten Fremdwert beim Lesen und Schreiben
   * prüfen; ungültig bedeutet „nichts übersprungen“.
   * Dieser Wert darf niemals in eine URL eingehen.
   */
  readonly skippedVersion: string | null;
  /** `false`: no version request and no outgoing connection, not even at start (A-28.1). */
  readonly versionCheckEnabled: boolean;
  readonly uiLanguage: UiLanguage;
  /** Eingeklappte Kanban-Spalten (A-27.16). Unbekannte Kennungen sind wirkungslos. */
  readonly collapsedColumnIds: readonly string[];
  readonly updatedAt: Timestamp;
}

/** Änderung an den Einstellungen. Nicht gesetzte Felder bleiben unverändert. */
export interface AppSettingsUpdate {
  readonly exportDirectory?: string | null;
  readonly activeExportTemplateId?: ExportTemplateId | null;
  readonly roundingMode?: RoundingMode;
  readonly locale?: string;
  readonly theme?: Theme;
  readonly designTheme?: DesignTheme;
  readonly density?: Density;
  readonly motionIntensity?: MotionIntensity;
  readonly kanbanColumnWidth?: KanbanColumnWidth;
  readonly promptOnTimerStop?: boolean;
  readonly idleDetectionEnabled?: boolean;
  readonly idleKeepTimerRunning?: boolean;
  readonly idleThresholdMinutes?: number;
  /** `null` setzt „nichts übersprungen" zurück. Nicht gesetzt heißt unverändert. */
  readonly skippedVersion?: string | null;
  readonly versionCheckEnabled?: boolean;
  readonly uiLanguage?: UiLanguage;
  /** Ersetzt die ganze Liste. */
  readonly collapsedColumnIds?: readonly string[];
  readonly now: Timestamp;
}

/**
 * Nur belegte Merkmale liefern. Eine fehlende Angabe ist keine Entwarnung; Pfadheuristiken der
 * Oberfläche bleiben davon getrennt.
 */
export type LocationTrait = 'unc' | 'network' | 'sync_folder' | 'system_dir';

/**
 * Kompatibilitätsalias für dieselben Standortmerkmale, unabhängig vom Verwendungszweck des
 * Ordners.
 */
export type ExportDirectoryTrait = LocationTrait;

/**
 * Vor jedem Schreiben erneut prüfen. `unreachable` bedeutet fehlende Antwort, nicht nachgewiesene
 * Abwesenheit.
 */
export type ExportDirectoryCheck =
  | { readonly ok: true; readonly resolvedPath: string }
  | { readonly ok: false; readonly reason: 'not_set' | 'missing' | 'not_writable' | 'not_a_directory' }
  | {
      readonly ok: false;
      readonly reason: 'unreachable';
      /** Wie lange gewartet wurde, bevor abgebrochen wurde. Für die Meldung. */
      readonly waitedMs: number;
    };

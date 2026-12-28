/**
 * Vollständiges, JSON-kompatibles Abbild des fachlichen SQLite-Bestands.
 *
 * Die Spaltenlisten sind absichtlich ausgeschrieben. Eine Sicht oder eine neue
 * Spalte wird dadurch nicht versehentlich Teil des öffentlichen Dateiformats;
 * eine Formaterweiterung braucht eine bewusste neue Fassung.
 */

import type {
  ArchiveRow,
  ArchiveScalar,
  DataArchivePort,
  DataArchiveTable,
  DataArchiveTables,
} from '../ports.ts';
import type { SqlConnection, SqlRow, SqlValue } from './database.ts';

interface TableDefinition {
  readonly columns: readonly string[];
  readonly orderBy: string;
}

const TABLES: Readonly<Record<DataArchiveTable, TableDefinition>> = Object.freeze({
  todo_priority: { columns: ['id', 'name', 'weight', 'color', 'created_at', 'updated_at'], orderBy: 'weight DESC, id' },
  todo_status: { columns: ['id', 'name', 'position', 'is_default', 'color', 'created_at', 'updated_at'], orderBy: 'position, id' },
  tag_folder: { columns: ['id', 'parent_id', 'name', 'created_at', 'updated_at'], orderBy: 'created_at, id' },
  tag: { columns: ['id', 'folder_id', 'name', 'color', 'created_at', 'updated_at', 'name_key'], orderBy: 'created_at, id' },
  // REQ-039, Fassung 15: Protokoll der Tag-Farb-Migration (alter Wert, Grund, neuer Schlüssel). Ältere Archive führen es nicht;
  // beim Einlesen wird es aus der Abbildungsregel erzeugt.
  tag_color_migration: { columns: ['tag_id', 'old_value', 'reason', 'new_color', 'distributed'], orderBy: 'tag_id' },
  todo: { columns: ['id', 'title', 'call_number', 'status_id', 'completed_at', 'created_at', 'updated_at', 'due_date', 'due_time', 'estimate_minutes', 'no_export', 'no_evidence', 'priority_id'], orderBy: 'created_at, id' },
  todo_mail: { columns: ['todo_id', 'identity', 'metadata', 'received_at', 'created_at'], orderBy: 'todo_id, identity' },
  addin_mail_receipt: { columns: ['request_key', 'fingerprint', 'todo_id', 'response'], orderBy: 'request_key' },
  todo_note: { columns: ['todo_id', 'body', 'updated_at'], orderBy: 'todo_id' },
  todo_tag: { columns: ['todo_id', 'tag_id', 'created_at'], orderBy: 'todo_id, tag_id' },
  time_entry: { columns: ['id', 'todo_id', 'started_at', 'ended_at', 'note', 'export_status', 'export_count', 'source', 'created_at', 'updated_at'], orderBy: 'started_at, id' },
  timer_idle: { columns: ['id', 'session_id', 'todo_id', 'started_at', 'returned_at', 'note', 'previous_periods'], orderBy: 'id' },
  timer_heartbeat: { columns: ['time_entry_id', 'seen_at'], orderBy: 'time_entry_id' },
  todo_attachment_kind: { columns: ['kind'], orderBy: 'kind' },
  /**
   * Die vier Spalten aus Migration 0023 stehen hier, weil A-20.4 den
   * **fachlichen Bestand** verlangt und nicht die Zeilen, an die jemand zuerst
   * denkt: Ohne `origin` ist ein Anhang aus einer fremden E-Mail nach einem
   * Round-Trip von einem selbst eingetragenen nicht mehr zu unterscheiden, und
   * ohne `rebuilt` sieht eine nachgebaute `.eml` aus wie die ursprüngliche
   * Nachricht (A-A-84, A-A-97 — beide verlangen den Round-Trip ausdrücklich).
   *
   * **Was hier nicht steht, sind die Bytes.** Eine übernommene E-Mail-Datei
   * liegt als Datei im Anwendungsdatenverzeichnis; das Archiv trägt bisher nur
   * die Bildkopien. Der Zustand ist benannt und nicht verschwiegen — die
   * Sicherung meldet ihn als Warnung (A-A-90, `exportDataArchive`).
   */
  todo_attachment: { columns: ['id', 'todo_id', 'kind', 'title', 'target', 'position', 'created_at', 'origin', 'origin_sender', 'display_name', 'rebuilt'], orderBy: 'todo_id, position, id' },
  // REQ-071, version 19: older archives have no checklist.
  todo_checklist_item: { columns: ['id', 'todo_id', 'text', 'done', 'position'], orderBy: 'todo_id, position, id' },
  // REQ-074, version 20: older archives have no repeating todos.
  todo_recurrence: { columns: ['todo_id', 'repeat_interval', 'unit', 'weekdays', 'anchor_day'], orderBy: 'todo_id' },
  todo_successor: { columns: ['todo_id', 'successor_id', 'created_revision', 'current_revision'], orderBy: 'todo_id' },
  pool: { columns: ['id', 'name', 'match_mode', 'include_subfolders', 'position', 'created_at', 'updated_at', 'placement', 'completion', 'export_state'], orderBy: 'position, id' },
  pool_rule: { columns: ['pool_id', 'role', 'tag_id', 'folder_id', 'status_id'], orderBy: 'pool_id, role, tag_id, folder_id, status_id' },
  // REQ-038, Fassung 14: Ablage-Aktion je Spalte. Ältere Archive führen beide Tabellen nicht (= keine Aktion).
  pool_drop_action: { columns: ['pool_id', 'status_id', 'completion'], orderBy: 'pool_id' },
  pool_drop_tag: { columns: ['pool_id', 'role', 'tag_id'], orderBy: 'pool_id, role, tag_id' },
  default_tag: { columns: ['tag_id', 'position', 'created_at'], orderBy: 'position, tag_id' },
  export_template: { columns: ['id', 'name', 'is_builtin', 'definition', 'created_at', 'updated_at'], orderBy: 'created_at, id' },
  export_run: { columns: ['id', 'template_id', 'template_snapshot', 'file_path', 'file_sha256', 'byte_size', 'entry_count', 'total_quarters', 'rounding_mode', 'windows_user', 'created_at'], orderBy: 'created_at, id' },
  export_run_group: { columns: ['id', 'export_run_id', 'todo_id', 'day', 'seconds', 'quarters'], orderBy: 'export_run_id, day, todo_id' },
  export_run_entry: { columns: ['export_run_group_id', 'time_entry_id', 'duration_seconds'], orderBy: 'export_run_group_id, time_entry_id' },
  export_audit: { columns: ['id', 'time_entry_id', 'event', 'previous_status', 'new_status', 'export_run_id', 'export_run_group_id', 'actor', 'reason', 'occurred_at'], orderBy: 'occurred_at, id' },
  /*
   * `last_version_check_at` steht hier seit T-279, und der Grund ist nicht
   * Vollständigkeit um ihrer selbst willen.
   *
   * `replaceAll` leert die Tabelle und schreibt genau die hier genannten
   * Spalten zurück. Eine Spalte, die fehlt, wird beim Einspielen also nicht
   * etwa übergangen — sie wird **auf NULL gesetzt**. Für den Bezugspunkt des
   * harten Bodens (A-V-11) hieße das: Jeder Import hebt den Boden auf, und
   * wer ihn aufheben will, spielt eine Datensicherung ein. Genau die Lücke,
   * gegen die Migration 0022 geschrieben ist, wäre über den Umweg der
   * eigenen Datensicherung wieder offen — still, denn die Prüfung meldet
   * nichts.
   *
   * Der Wert wandert damit über den Round-Trip nach A-20.4 wie jeder andere.
   * Er ist trotzdem **keine Einstellung**: keine Route liest ihn, keine
   * schreibt ihn (siehe `VersionCheckStatePort`).
   *
   * **Der Absatz darüber ist der Stand von T-279 und trägt seit T-285 nicht
   * mehr** (E-106, nachgelesen in T-364): Der Boden aus A-V-11 gilt innerhalb
   * eines Laufs und hängt an einem Wert im Arbeitsspeicher; ein Programmstart
   * fragt immer einmal. **Kein Einspielen kann den Boden mehr aufheben** —
   * nicht, weil die Spalte hier steht, sondern weil sie niemand mehr liest.
   * Der Grund, warum sie trotzdem hier steht, ist seither allein der
   * Round-Trip: Was aus dem Archiv nicht zurückkommt, ist verloren.
   *
   * **Was mitreist, kann veraltet sein** (A-A-124). Der Zeitpunkt friert ein,
   * sobald der Prüfer seinen Speicher nach einem Wurf ablegt — gemessen 52
   * Stunden in einem Lauf von 63 Anfragen —, und auf einem fremden Rechner
   * beschreibt er eine Anfrage, die dieses Erzeugnis nie gestellt hat. Das
   * Archiv sagt ihn trotzdem, wie er dasteht: Ihn hier zu unterschlagen hieße,
   * eine Zeile des Bestands beim Round-Trip zu verlieren, und die Freiheit von
   * veralteten Zeitpunkten gehört an die Stelle, die sie schreibt, nicht an
   * die, die sie abzieht.
   */
  app_setting: { columns: ['id', 'export_directory', 'active_export_template_id', 'rounding_mode', 'locale', 'theme', 'updated_at', 'skipped_version', 'design_theme', 'density', 'motion_intensity', 'prompt_on_timer_stop', 'idle_detection_enabled', 'idle_threshold_minutes', 'idle_keep_timer_running', 'last_version_check_at', 'version_check_enabled', 'ui_language', 'collapsed_column_ids', 'kanban_column_width'], orderBy: 'id' },
});

const INSERT_ORDER: readonly DataArchiveTable[] = [
  'todo_status', 'todo_priority', 'tag_folder', 'tag', 'tag_color_migration', 'todo_attachment_kind', 'todo', 'todo_note', 'todo_mail', 'addin_mail_receipt',
  'todo_tag', 'time_entry', 'timer_heartbeat', 'timer_idle', 'todo_attachment', 'todo_checklist_item', 'todo_recurrence', 'todo_successor', 'pool', 'pool_rule', 'pool_drop_action', 'pool_drop_tag',
  'default_tag', 'export_template', 'export_run', 'export_run_group',
  'export_run_entry', 'export_audit', 'app_setting',
];

const DELETE_ORDER: readonly DataArchiveTable[] = [...INSERT_ORDER].reverse();

function scalar(value: SqlValue): ArchiveScalar {
  if (value === null || typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') {
    const converted = Number(value);
    if (Number.isSafeInteger(converted)) return converted;
  }
  throw new Error('Das Datenarchiv enthält einen nicht unterstützten Binärwert.');
}

function archiveRow(row: SqlRow, columns: readonly string[]): ArchiveRow {
  const result: Record<string, ArchiveScalar> = {};
  for (const column of columns) {
    const value = row[column];
    if (value === undefined) throw new Error(`Die Archivspalte ${column} fehlt.`);
    result[column] = scalar(value);
  }
  return result;
}

interface TriggerDefinition {
  readonly name: string;
  readonly sql: string;
}

function triggerDefinitions(conn: SqlConnection): readonly TriggerDefinition[] {
  return conn.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql IS NOT NULL ORDER BY name",
  ).all().flatMap((row) =>
    typeof row['name'] === 'string' && typeof row['sql'] === 'string'
      ? [{ name: row['name'], sql: row['sql'] }]
      : []
  );
}

const quotedIdentifier = (value: string): string => `"${value.replaceAll('"', '""')}"`;

export function createDataArchivePort(conn: SqlConnection): DataArchivePort {
  return {
    async readAll(): Promise<DataArchiveTables> {
      const result = {} as Record<DataArchiveTable, readonly ArchiveRow[]>;
      for (const [table, definition] of Object.entries(TABLES) as [DataArchiveTable, TableDefinition][]) {
        const sql = `SELECT ${definition.columns.join(', ')} FROM ${table} ORDER BY ${definition.orderBy}`;
        result[table] = conn.prepare(sql).all().map((row) => archiveRow(row, definition.columns));
      }
      return result;
    },

    async replaceAll(tables: DataArchiveTables): Promise<void> {
      const idle = tables.timer_idle[0];
      const running = tables.time_entry.find(row => row['ended_at'] === null);
      if (idle !== undefined && running !== undefined) {
        const returned = idle['returned_at'];
        // A returned idle phase can retain its original open timer while the
        // user decides how to allocate it. Older archives contain a successor
        // timer that starts at the return instead, so accept both shapes.
        const valid = running['id'] === idle['session_id']
          ? String(running['started_at']) <= String(idle['started_at'])
          : returned !== null && String(running['started_at']) >= String(returned);
        if (!valid) throw new Error('Laufender Timer und Inaktivitätsphase im Datenarchiv überschneiden sich ungültig.');
      }
      // Vollständig prüfen, bevor der erste bestehende Datensatz angefasst wird.
      for (const table of INSERT_ORDER) {
        const columns = TABLES[table].columns;
        for (const row of tables[table]) {
          if (
            columns.some((column) => !Object.hasOwn(row, column)) ||
            Object.keys(row).some((column) => !columns.includes(column)) ||
            Object.values(row).some((value) => value !== null && typeof value !== 'string' &&
              (typeof value !== 'number' || !Number.isFinite(value)))
          ) {
            throw new Error(`Das Datenarchiv enthält eine ungültige Zeile in ${table}.`);
          }
        }
      }

      // Während des Round-Trips gelten nicht nur Löschsperren: Manche
      // Invariant-Trigger untersagen Zwischenzustände, die im gespeicherten
      // Endzustand erlaubt sind (beispielsweise ein altes Timer-Lebenszeichen
      // neben einer inzwischen beendeten Buchung). Alle Definitionen stammen
      // aus dem lokalen, migrierten Schema und werden wortgleich zurückgelegt.
      const triggers = triggerDefinitions(conn);
      conn.exec('PRAGMA defer_foreign_keys = ON;');
      for (const trigger of triggers) conn.exec(`DROP TRIGGER ${quotedIdentifier(trigger.name)};`);

      for (const table of DELETE_ORDER) conn.prepare(`DELETE FROM ${table}`).run();

      for (const table of INSERT_ORDER) {
        const columns = TABLES[table].columns;
        const placeholders = columns.map(() => '?').join(', ');
        const statement = conn.prepare(
          `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
        );
        for (const row of tables[table]) {
          statement.run(...columns.map((column) => row[column] ?? null));
        }
      }

      for (const trigger of triggers) conn.exec(`${trigger.sql};`);
    },
  };
}

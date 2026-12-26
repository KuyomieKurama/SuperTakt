import { DESIGN_THEMES, NO_DROP_ACTION, isPaletteColor } from '@takt/domain';
/**
 * Felder ausdrücklich abbilden, damit neue Datenbankspalten nicht unbemerkt in Antworten oder
 * Exportwerte gelangen.
 */

import type {
  AppSettings,
  Attachment,
  AttachmentId,
  AttachmentKind,
  AttachmentOrigin,
  DefaultTag,
  ExportAuditEntry,
  ExportAuditEvent,
  ExportAuditId,
  ExportRun,
  ExportRunGroupId,
  ExportRunId,
  ExportStatus,
  ExportTemplateEnvelope,
  ExportTemplateId,
  CalendarDay,
  PaletteColor,
  Pool,
  PoolDropAction,
  PoolId,
  PoolCompletionFilter,
  PoolExportFilter,
  PoolPlacement,
  PoolTagTerm,
  RoundingMode,
  RunningTimeEntry,
  StatusId,
  Tag,
  TagFolder,
  TagFolderId,
  TagId,
  TaktFieldError,
  TimeEntry,
  TimeEntryId,
  TodoId,
  UnassignedTimeEntry,
  TimeEntrySource,
  Timestamp,
  Todo,
  TodoNote,
  TodoStatus,
} from '@takt/domain';
import { isAttachmentOrigin, normalizeVersion, toKanbanColumnWidth } from '@takt/domain';

import { boolean, integer, text, textOrNull, type SqlRow, type SqlValue } from './database.ts';

/**
 * Markierte Kennungen sind zur Laufzeit Zeichenketten. Diese Umdeutung ist der
 * eine Ort, an dem die Marke vergeben wird — nach dem Lesen aus der Datenbank,
 * die keine Typen kennt.
 */
const brand = <T extends string>(value: string): T => value as T;

export const asTimestamp = (value: string): Timestamp => brand<Timestamp>(value);

export function toTodoStatus(row: SqlRow): TodoStatus {
  return {
    id: brand<StatusId>(text(row, 'id')),
    name: text(row, 'name'),
    position: integer(row, 'position'),
    isDefault: boolean(row, 'is_default'),
    color: textOrNull(row, 'color'),
    createdAt: asTimestamp(text(row, 'created_at')),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

/**
 * Ein Todo **ohne** seinen internen Vermerk (A-7.2, R-06).
 *
 * Es gibt keine Abfrage in diesem Paket, die `todo` und `todo_note` verbindet
 * und dann hierher führt. Wer den Vermerk will, ruft `TodoNotePort.load` auf,
 * und dieser Aufruf ist im Quelltext auffindbar.
 */
export function toTodo(row: SqlRow, tagIds: readonly TagId[]): Todo {
  return {
    id: brand(text(row, 'id')),
    title: text(row, 'title'),
    callNumber: textOrNull(row, 'call_number'),
    statusId: brand<StatusId>(text(row, 'status_id')),
    completedAt: mapNullable(textOrNull(row, 'completed_at'), asTimestamp),
    /**
     * Die Frist (A-19.1, E-070). `null` heißt „keine Frist" und ist ein
     * vollwertiger Zustand — kein Platzhalterdatum, an keiner Stelle
     * (E-074 Punkt 2).
     *
     * Der **Zustand** (überfällig / heute fällig / später fällig) steht hier
     * nicht: Er wird gerechnet, nie gespeichert (E-070 Punkt 3), und diese
     * Datei liest, was gespeichert ist.
     */
    dueTime: textOrNull(row, 'due_time'),
    estimateMinutes: row['estimate_minutes'] == null ? null : integer(row, 'estimate_minutes'),
    noExport: row['no_export'] === 1,
    noEvidence: row['no_evidence'] === 1,
    priorityId: textOrNull(row, 'priority_id'),
    dueDate: mapNullable(textOrNull(row, 'due_date'), brand<CalendarDay>),
    tagIds,
    createdAt: asTimestamp(text(row, 'created_at')),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

/**
 * Ein Anhang (A-19.8 bis A-19.14).
 *
 * `kind` wird hier **umgedeutet und nicht geprüft**. Die Prüfung steht beim
 * Aufrufer (`repo-attachments.ts`, `isAttachmentKind`), und sie steht dort aus
 * einem Grund: Diese Datei bildet ab, sie urteilt nicht. Eine Zeile mit einer
 * Art, die die Domäne nicht kennt, wird übergangen — sie hier zu einem Wurf zu
 * machen hieße, ein Todo unöffenbar zu machen, weil jemand am Bestand
 * vorbeigeschrieben hat.
 */
export function toAttachment(row: SqlRow): Attachment {
  return {
    id: brand<AttachmentId>(text(row, 'id')),
    todoId: brand(text(row, 'todo_id')),
    kind: text(row, 'kind') as AttachmentKind,
    title: textOrNull(row, 'title'),
    target: text(row, 'target'),
    position: integer(row, 'position'),
    createdAt: asTimestamp(text(row, 'created_at')),
    /*
     * Herkunft und Nachbau-Kennzeichen (A-A-84, A-A-97, Migration 0023).
     *
     * **Ein unbekannter Wert wird `user`**, nicht „unbekannt" und nicht ein
     * Wurf. Die Begründung ist E-105 in der Gegenrichtung: Eine Zeile, die aus
     * einer neueren Fassung stammt oder an der Tür vorbei geschrieben wurde
     * (VG-3), soll den **vorsichtigeren** Zustand bekommen — und vorsichtig
     * ist hier `user`, weil `email` eine Aussage über die Herkunft **behauptet**,
     * die dann niemand gemacht hat. Ein Anhang, der fälschlich „stammt aus
     * einer E-Mail von …" trüge, wäre eine falsche Auskunft an genau der
     * Stelle, an der A-A-85 eine richtige verlangt.
     */
    origin: isAttachmentOrigin(text(row, 'origin')) ? (text(row, 'origin') as AttachmentOrigin) : 'user',
    originSender: textOrNull(row, 'origin_sender'),
    displayName: textOrNull(row, 'display_name'),
    rebuilt: boolean(row, 'rebuilt'),
  };
}

export function toTodoNote(row: SqlRow): TodoNote {
  return {
    todoId: brand(text(row, 'todo_id')),
    text: text(row, 'body'),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

/** Ein gespeicherter Tag-Farbwert, der kein Paletten-Schlüssel ist, kommt nicht als Farbe heraus (REQ-039). */
function toPaletteColorOrNull(value: string | null): PaletteColor | null {
  return isPaletteColor(value) ? value : null;
}

export function toTag(row: SqlRow): Tag {
  return {
    id: brand<TagId>(text(row, 'id')),
    folderId: mapNullable(textOrNull(row, 'folder_id'), brand<TagFolderId>),
    name: text(row, 'name'),
    color: toPaletteColorOrNull(textOrNull(row, 'color')),
    legacyColor: 'legacy_color' in row ? textOrNull(row, 'legacy_color') : null,
    createdAt: asTimestamp(text(row, 'created_at')),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

export function toTagFolder(row: SqlRow): TagFolder {
  return {
    id: brand<TagFolderId>(text(row, 'id')),
    parentId: mapNullable(textOrNull(row, 'parent_id'), brand<TagFolderId>),
    name: text(row, 'name'),
    createdAt: asTimestamp(text(row, 'created_at')),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

/**
 * Der Anzeigeort einer Regel (E-054).
 *
 * Alles, was nicht wörtlich `board` oder `both` ist, wird zu `pool` — dieselbe
 * Bauart wie bei `match_mode` daneben und aus demselben Grund: Ein Mapper
 * urteilt nicht, er liest, und ein unbekannter Wert darf keine Regel auf eine
 * Fläche stellen, die niemand gewählt hat. Ein Bestand vor Migration 0009 hat
 * die Spalte gar nicht; auch dann ist die Antwort `pool`, und das ist die
 * richtige.
 */
function toPoolPlacement(value: SqlValue | undefined): PoolPlacement {
  return value === 'board' || value === 'both' ? value : 'pool';
}

/**
 * Die Erledigt-Achse einer Regel (T-076).
 *
 * Dieselbe Bauart wie `toPoolPlacement` daneben: Alles, was nicht wörtlich
 * `done` oder `open` ist, wird zu `any` — dem **Neutralwert**. Ein Mapper
 * urteilt nicht, er liest; und ein unbekannter Wert darf keine Bedingung
 * erfinden, die niemand gesetzt hat. Ein Bestand vor Migration 0011 hat die
 * Spalte gar nicht, und auch dann ist `any` die richtige Antwort.
 */
export function toPoolCompletion(value: SqlValue | undefined): PoolCompletionFilter {
  return value === 'done' || value === 'open' ? value : 'any';
}

/** Die Exportstatus-Achse einer Regel (T-076). Siehe `toPoolCompletion`. */
export function toPoolExportState(value: SqlValue | undefined): PoolExportFilter {
  return value === 'open' || value === 'exported' ? value : 'any';
}

/**
 * Die übrigen Regelachsen, die als eigene Zeilen in `pool_rule` stehen (T-076).
 *
 * Freiwillig und leer als Vorgabe: `toPool(row, [])` bleibt damit ein
 * gültiger Aufruf, und ein Aufrufer, der nur die erforderlichen Tags kennt,
 * bekommt eine Regel, die genau das sagt — statt eine, die eine Achse
 * behauptet, die er nie gelesen hat.
 */
export interface PoolRuleParts {
  readonly excludedTags?: readonly PoolTagTerm[];
  readonly statusIds?: readonly StatusId[];
  readonly dropAction?: PoolDropAction;
}

export function toPool(
  row: SqlRow,
  rule: readonly PoolTagTerm[],
  parts: PoolRuleParts = {},
): Pool {
  return {
    id: brand<PoolId>(text(row, 'id')),
    name: text(row, 'name'),
    matchMode: text(row, 'match_mode') === 'all' ? 'all' : 'any',
    includeSubfolders: boolean(row, 'include_subfolders'),
    placement: toPoolPlacement(row['placement']),
    position: integer(row, 'position'),
    rule,
    excludedTags: parts.excludedTags ?? [],
    statusIds: parts.statusIds ?? [],
    completion: toPoolCompletion(row['completion']),
    exportState: toPoolExportState(row['export_state']),
    dropAction: parts.dropAction ?? NO_DROP_ACTION,
    createdAt: asTimestamp(text(row, 'created_at')),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

/**
 * Eine Zeile aus `pool_rule` mit `role` `required` oder `excluded`.
 *
 * Statuszeilen kommen hier **nicht** an: Sie tragen keinen Term, sondern eine
 * Kennung, und `repo-tags.ts` liest sie als solche. Ein Mapper, der beides
 * könnte, müsste einen dritten Rückgabefall haben, den kein Aufrufer je
 * bekäme.
 */
export function toPoolRuleTerm(row: SqlRow): PoolTagTerm {
  const tagId = textOrNull(row, 'tag_id');
  if (tagId !== null) return { kind: 'tag', tagId: brand<TagId>(tagId) };
  return { kind: 'folder', folderId: brand<TagFolderId>(text(row, 'folder_id')) };
}

/**
 * Eine Regel als Feldangabe in `details` (R-3 H-2, R-1 Befund 1, T-089).
 *
 * ---------------------------------------------------------------------------
 * Warum die Kennung in `field` steht
 * ---------------------------------------------------------------------------
 *
 * `TaktFieldError` hat drei Felder: `field`, `code`, `message`. Bei einer
 * Löschanfrage gibt es kein Eingabefeld, dem etwas vorzuwerfen wäre — die
 * Anfrage besteht aus einem Pfadbestandteil und sonst nichts. `field` ist
 * damit der einzige Platz in der Hülle, der eine maschinenlesbare Angabe
 * tragen kann, und die Kennung der Regel ist genau das, was die Oberfläche
 * braucht: Sie soll dorthin verweisen können, wo der Benutzer den Term
 * herausnimmt.
 *
 * Der Vertrag lautet deshalb, und er steht so auch in der
 * Schnittstellenbeschreibung: **`code` ist `pool_rule`, `field` ist die
 * Kennung des Pools, `name` ist sein Name, `message` nennt ihn im Satz.** Ein
 * Aufrufer liest `details.filter((d) => d.code === 'pool_rule')` und hat
 * Kennung, Namen und Satz.
 *
 * ---------------------------------------------------------------------------
 * Warum der Name zweimal dasteht (W-11 aus R-2a)
 * ---------------------------------------------------------------------------
 *
 * Weil er zwei verschiedene Aufgaben hat. `message` ist ein fertiger Satzteil
 * für eine Oberfläche, die nichts weiter kann als ihn zeigen. `name` ist der
 * bloße Name für eine, die einen eigenen Satz baut — „die Regeln „Ost“,
 * „Nord“ und „Abrechnung“" statt dreimal „Regel „…“".
 *
 * Die Alternative wäre gewesen, die Oberfläche den Namen aus `message`
 * herausschneiden zu lassen. Das ist eine ungeschriebene Abmachung über den
 * Wortlaut eines fremden Textes, und sie bricht still, sobald dieser Text sich
 * ändert (T-097 Annahme 1). Ein Feld bricht laut.
 *
 * **`message` bleibt Zeichen für Zeichen, wie es war.** Die Änderung nimmt
 * nichts weg; wer `name` nicht kennt, merkt nichts.
 *
 * Der Name kommt aus dem eigenen Bestand und nicht aus der Anfrage; er verrät
 * dem Aufrufer nichts, was ihm die Pool-Liste nicht ohnehin sagt (B-2.4).
 */
export function poolReference(row: SqlRow): TaktFieldError {
  const name = text(row, 'name');
  return {
    field: text(row, 'id'),
    code: 'pool_rule',
    name,
    message: `Regel „${name}“`,
  };
}

/**
 * Wie viele Regelnamen eine Sperre höchstens nennt (R-3a H-3).
 *
 * ---------------------------------------------------------------------------
 * Warum es überhaupt eine Grenze gibt
 * ---------------------------------------------------------------------------
 *
 * Bis T-101 hatte keine der drei Abfragen ein `LIMIT`, und für die Zahl der
 * Pools gibt es nirgends eine Obergrenze. Der Kommentar dazu begründete den
 * Verzicht damit, daß `pool_rule` „eine Handvoll von Hand eingerichteter
 * Zeilen" hält — das ist die Annahme, die eine Grenze ersetzen soll, und
 * Annahmen dieser Art altern. Bei 200 Zeichen je Name steht sonst der ganze
 * Bestand in **einem** Satz eines Löschdialogs.
 *
 * ---------------------------------------------------------------------------
 * Warum die Kürzung im Text steht und nicht nur im `LIMIT`
 * ---------------------------------------------------------------------------
 *
 * Eine Liste, die still bei zwanzig aufhört, ist die stille Kürzung aus Befund
 * B-3b: Der Benutzer nimmt zwanzig Regeln heraus, versucht es wieder, und die
 * Sperre steht immer noch. Die Abfrage holt deshalb **eine Zeile mehr** als sie
 * zeigt; kam sie, sagt der Meldungstext es. Die Oberfläche braucht dafür keine
 * Änderung — sie zeigt den Satz des Dienstes, wie er dasteht
 * (`errorText.ts`, R-3a).
 */
export const RULE_REFERENCE_LIMIT = 20;

/** Für `LIMIT` in der Abfrage: eine Zeile mehr, um die Kürzung zu **bemerken**. */
export const RULE_REFERENCE_PROBE = RULE_REFERENCE_LIMIT + 1;

/**
 * Die Regelnamen für `details`, gekürzt und mit dem Hinweis dazu.
 *
 * `rows` kommt aus einer Abfrage mit `LIMIT RULE_REFERENCE_PROBE`. Sind es so
 * viele, gibt es mindestens eine weitere Regel, und `notice` trägt den Satz,
 * der an die Meldung gehängt wird. Sonst ist `notice` leer, und der Text bleibt
 * Wort für Wort der von vorher.
 */
export function poolReferences(rows: readonly SqlRow[]): {
  readonly details: readonly TaktFieldError[];
  readonly notice: string;
} {
  const shown = rows.slice(0, RULE_REFERENCE_LIMIT);
  return {
    details: shown.map((row) => poolReference(row)),
    notice:
      rows.length > RULE_REFERENCE_LIMIT
        ? ` Es sind mehr als ${String(RULE_REFERENCE_LIMIT)}; genannt werden die ersten ${String(RULE_REFERENCE_LIMIT)}.`
        : '',
  };
}

/**
 * Eine **abgeschlossene** Buchung.
 *
 * Wirft, wenn `ended_at` fehlt. Das ist Absicht: `TimeEntry` sagt per Vertrag
 * zu, dass Ende und Dauer vorhanden sind, und eine laufende Buchung ist
 * `RunningTimeEntry`. Ein `?? ''` an dieser Stelle erzeugte eine Buchung mit
 * Dauer 0 in einer Abrechnung — genau die Sorte stiller Fehler, die E-008
 * ausschließt.
 */
export function toTimeEntry(row: SqlRow): TimeEntry {
  const endedAt = textOrNull(row, 'ended_at');
  if (endedAt === null) {
    throw new Error('Eine laufende Buchung ist kein TimeEntry.');
  }
  return {
    id: brand<TimeEntryId>(text(row, 'id')),
    todoId: brand(text(row, 'todo_id')),
    startedAt: asTimestamp(text(row, 'started_at')),
    endedAt: asTimestamp(endedAt),
    durationSeconds: integer(row, 'duration_seconds'),
    note: text(row, 'note'),
    exportStatus: text(row, 'export_status') === 'exported' ? 'exported' : 'open',
    exportCount: integer(row, 'export_count'),
    source: toSource(text(row, 'source')),
    todoNoExport: row['todo_no_export'] === 1,
    todoNoEvidence: row['todo_no_evidence'] === 1,
    createdAt: asTimestamp(text(row, 'created_at')),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

/** A-6.10: Abgeschlossene Zeit ohne Todo. Wirft bei einer Zeile mit Todo oder ohne Ende — das wäre ein Fehler der Abfrage. */
export function toUnassignedTimeEntry(row: SqlRow): UnassignedTimeEntry {
  const endedAt = textOrNull(row, 'ended_at');
  if (endedAt === null || textOrNull(row, 'todo_id') !== null) {
    throw new Error('Nur abgeschlossene Zeit ohne Todo ist nicht zugeordnet.');
  }
  return {
    id: brand<TimeEntryId>(text(row, 'id')),
    todoId: null,
    startedAt: asTimestamp(text(row, 'started_at')),
    endedAt: asTimestamp(endedAt),
    durationSeconds: integer(row, 'duration_seconds'),
    note: text(row, 'note'),
    source: toSource(text(row, 'source')),
    createdAt: asTimestamp(text(row, 'created_at')),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

/** Eine abgeschlossene Buchung, mit oder ohne Todo — für den Timerstopp, der beides liefern kann. */
export function toTimeEntryOrUnassigned(row: SqlRow): TimeEntry | UnassignedTimeEntry {
  return textOrNull(row, 'todo_id') === null ? toUnassignedTimeEntry(row) : toTimeEntry(row);
}

export function toRunningTimeEntry(row: SqlRow): RunningTimeEntry {
  const todoId = textOrNull(row, 'todo_id');
  return {
    id: brand<TimeEntryId>(text(row, 'id')),
    todoId: todoId === null ? null : brand<TodoId>(todoId),
    startedAt: asTimestamp(text(row, 'started_at')),
    note: text(row, 'note'),
    source: 'timer',
  };
}

function toSource(value: string): TimeEntrySource {
  return value === 'manual' ? 'manual' : 'timer';
}

export function toExportStatus(value: string): ExportStatus {
  return value === 'exported' ? 'exported' : 'open';
}

export function toRoundingMode(value: string): RoundingMode {
  return value === 'nearest' ? 'nearest' : 'up';
}

export function toExportTemplate(row: SqlRow): ExportTemplateEnvelope {
  return {
    id: brand<ExportTemplateId>(text(row, 'id')),
    name: text(row, 'name'),
    isBuiltin: boolean(row, 'is_builtin'),
    // `definition` ist in der Domäne `unknown` (E-005): Das Vorlagenformat
    // gehört dem Motor, nicht dem Schema. Hier wird es deshalb nur gelesen und
    // nicht gedeutet — die Prüfung macht `validateExportTemplateDefinition`.
    definition: JSON.parse(text(row, 'definition')) as unknown,
    createdAt: asTimestamp(text(row, 'created_at')),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

export function toExportRun(row: SqlRow): ExportRun {
  return {
    id: brand<ExportRunId>(text(row, 'id')),
    templateId: brand<ExportTemplateId>(text(row, 'template_id')),
    templateSnapshot: JSON.parse(text(row, 'template_snapshot')) as unknown,
    filePath: text(row, 'file_path'),
    fileSha256: text(row, 'file_sha256'),
    bytes: integer(row, 'byte_size'),
    entryCount: integer(row, 'entry_count'),
    totalQuarters: integer(row, 'total_quarters'),
    roundingMode: toRoundingMode(text(row, 'rounding_mode')),
    windowsUser: text(row, 'windows_user'),
    createdAt: asTimestamp(text(row, 'created_at')),
  };
}

/**
 * Der Ereignistyp des Protokolls, drei Werte seit E-047.
 *
 * Ausgeschrieben und nicht als zweiwertige Kurzform: Vor E-047 stand hier
 * `value === 'reset' ? 'reset' : 'exported'`, und eine `not_billed`-Zeile aus
 * der Datenbank kam als „exportiert" heraus — die Ausbuchung sähe im Protokoll
 * wie ein Export aus, also genau die Verwechslung, die E-047 aufhebt.
 *
 * Der Rückfall auf `exported` für unbekannte Werte bleibt, wie er war: Er ist
 * durch einen Prüfpfad festgehalten (`mappers.test.ts`), und ein
 * Zeichenkettenwert außerhalb der drei Literale kann ohnehin nur entstehen,
 * wenn jemand am CHECK der Tabelle vorbei geschrieben hat.
 */
function toExportAuditEvent(value: string): ExportAuditEvent {
  switch (value) {
    case 'reset':
      return 'reset';
    case 'not_billed':
      return 'not_billed';
    default:
      return 'exported';
  }
}

export function toExportAuditEntry(row: SqlRow): ExportAuditEntry {
  const event: ExportAuditEvent = toExportAuditEvent(text(row, 'event'));
  return {
    id: brand<ExportAuditId>(text(row, 'id')),
    timeEntryId: brand<TimeEntryId>(text(row, 'time_entry_id')),
    event,
    previousStatus: toExportStatus(text(row, 'previous_status')),
    newStatus: toExportStatus(text(row, 'new_status')),
    exportRunId: mapNullable(textOrNull(row, 'export_run_id'), brand<ExportRunId>),
    exportRunGroupId: mapNullable(textOrNull(row, 'export_run_group_id'), brand<ExportRunGroupId>),
    actor: text(row, 'actor'),
    reason: text(row, 'reason'),
    occurredAt: asTimestamp(text(row, 'occurred_at')),
  };
}

export function toAppSettings(row: SqlRow): AppSettings {
  return {
    exportDirectory: textOrNull(row, 'export_directory'),
    activeExportTemplateId: mapNullable(
      textOrNull(row, 'active_export_template_id'),
      brand<ExportTemplateId>,
    ),
    roundingMode: toRoundingMode(text(row, 'rounding_mode')),
    locale: text(row, 'locale'),
    theme: toTheme(text(row, 'theme')),
    designTheme: DESIGN_THEMES.find(value => value === row['design_theme']) ?? 'classic',
    density: row['density'] === 'compact' ? 'compact' : 'comfortable',
    motionIntensity: row['motion_intensity'] === 'reduced' || row['motion_intensity'] === 'expressive' ? row['motion_intensity'] : 'subtle',
    kanbanColumnWidth: toKanbanColumnWidth(row['kanban_column_width']),
    promptOnTimerStop: row['prompt_on_timer_stop'] !== 0,
    idleDetectionEnabled: row['idle_detection_enabled'] !== 0,
    idleKeepTimerRunning: row['idle_keep_timer_running'] !== 0,
    idleThresholdMinutes: integer(row, 'idle_threshold_minutes'),
    /*
     * Die übersprungene Fassung wird **beim Lesen** geprüft (T-136-4).
     *
     * Sie ist Benutzereingabe und steht in einer Datei, die kopiert, gesichert
     * und aus einer fremden Quelle mitgebracht werden kann. Ein unbrauchbarer
     * Wert heißt hier „nichts übersprungen" — kein Wurf, keine Fehlermeldung,
     * kein Wert, der weitergereicht wird. Schaden im schlimmsten Fall: ein
     * unterdrückter Hinweis.
     *
     * `normalizeVersion` schneidet dabei ein führendes `v` ab. Damit steht in
     * dieser Eigenschaft dieselbe Schreibweise wie in der Antwort der
     * Versionsprüfung, und die Gleichheitsprüfung in `decideUpdateNotice`
     * vergleicht nicht `v1.2.3` gegen `1.2.3`.
     */
    skippedVersion: normalizeVersion(textOrNull(row, 'skipped_version')),
    // Default on unless explicitly 0; `isEnabled` of the version-check port reads it the same way (E-132 point 4).
    versionCheckEnabled: row['version_check_enabled'] !== 0,
    uiLanguage: row['ui_language'] === 'en' ? 'en' : 'de',
    collapsedColumnIds: toStringList(row['collapsed_column_ids']),
    updatedAt: asTimestamp(text(row, 'updated_at')),
  };
}

/** Eine unlesbare Liste heißt „nichts eingeklappt“; eine Ansichtseinstellung hält den Start nicht auf. */
function toStringList(value: unknown): readonly string[] {
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

function toTheme(value: string): AppSettings['theme'] {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function toDefaultTag(row: SqlRow): DefaultTag {
  return {
    tagId: brand<TagId>(text(row, 'tag_id')),
    position: integer(row, 'position'),
  };
}

/** `null` bleibt `null`. Kein Wert wird erfunden, auch kein leerer. */
function mapNullable<T>(value: string | null, map: (input: string) => T): T | null {
  return value === null ? null : map(value);
}

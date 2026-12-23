import { request } from "../../api/client";
import type {
  ForeignText,
  Id,
  PoolMovement,
  RunningTimeEntry,
  TimeEntry,
  Timestamp,
  UnassignedTimeEntry,
} from "../../api/types";

/* Was der Dienst über den Timer antwortet                              */

export interface RunningTimerView {
  readonly entry: RunningTimeEntry;
  /** Empty for a timer without a todo (A-6.10). */
  readonly todoTitle: ForeignText;
  /** Sekunden seit dem Start, zum Zeitpunkt der Anfrage. Vom Dienst gerechnet. */
  readonly elapsedSeconds: number;
}

/** `confirmation_required` ist eine Rückfrage, kein Fehler. */
export type StartTimerResult =
  | {
      readonly kind: "started";
      readonly started: RunningTimeEntry;
      readonly stopped: TimeEntry | UnassignedTimeEntry | null;
      /** A-2.5: war das Todo erledigt und ist durch den Start wieder aktiv? */
      readonly doneCleared: boolean;
      /** Nur beim Wiederöffnen oder der ersten abgeschlossenen Buchung kann eine Poolbewegung entstehen. */
      readonly poolMovement: PoolMovement | null;
    }
  | {
      readonly kind: "confirmation_required";
      readonly running: RunningTimeEntry;
      readonly runningTodoTitle: ForeignText;
    };

/** Ein Stopp kann Poolzugehörigkeiten ändern, hebt „Erledigt“ aber nicht auf. */
export type StopTimerResult =
  | RecordedStop
  | {
      readonly kind: "discarded";
      /** Beim regulären Stopp werden nur zu kurze Buchungen verworfen. */
      readonly reason: "timer_too_short";
      /** Immer `null`: Ohne Buchung bewegt sich nichts. */
      readonly poolMovement: null;
    };

/** Der gebuchte Ausgang. Wortgleich an beiden Routen und deshalb einmal. */
interface RecordedStop {
  readonly kind: "recorded";
  readonly entry: TimeEntry | UnassignedTimeEntry;
  /** Wie diese Buchung das Todo durch die Pools bewegt — oder `null`. */
  readonly poolMovement: PoolMovement | null;
}

/** `orphan_discarded` bezeichnet bewusstes Verwerfen, `timer_too_short` eine zu kurze Buchung. */
export type ResolveOrphanedTimerResult =
  | RecordedStop
  | {
      readonly kind: "discarded";
      readonly reason: "timer_too_short" | "orphan_discarded";
      /** Immer `null`: Ohne Buchung bewegt sich nichts. */
      readonly poolMovement: null;
    };

export interface OrphanedTimerView {
  readonly running: RunningTimeEntry;
  readonly todoTitle: ForeignText;
  readonly heartbeatAt: Timestamp | null;
  /** Was gebucht würde, wenn „bis zum Lebenszeichen“ gewählt wird. */
  readonly bookableSeconds: number;
}

export type OrphanResolution = "book_until_heartbeat" | "discard";

/* A-24 — die Inaktivität                                               */

export interface IdleSession {
  readonly previousPeriods?: readonly Omit<IdleSession, "previousPeriods" | "todoTitle">[];
  readonly id: Id;
  readonly todoId: Id | null;
  readonly todoTitle: ForeignText;
  readonly note: ForeignText;
  readonly startedAt: Timestamp;
  readonly returnedAt: Timestamp | null;
}
/** A-24.4: a section is a todo, a pause (`todoId: null`) or a new todo created together with the booking (REQ-051). */
export type IdleAllocation =
  | { readonly todoId: Id | null; readonly seconds: number; readonly note: ForeignText }
  | { readonly newTodo: { readonly title: string; readonly callNumber: string | null }; readonly seconds: number; readonly note: ForeignText };
export interface IdleResolution { readonly recordedSeconds: number; readonly breakSeconds: number; readonly resumed: boolean; readonly alreadyResolved: boolean }

/* Die Routen                                                           */

/** `signal` (optional, REQ-036): bricht die Anfrage ab; ohne Signal unverändert. */
export function getRunningTimer(signal?: AbortSignal): Promise<RunningTimerView | null> {
  // Die Optionen bleiben ein Objektliteral (mit Spread): proof:callers liest nur Literale (REQ-037).
  return request<RunningTimerView | null>("/timer", { ...(signal === undefined ? {} : { signal }) });
}

/** Bei laufendem Timer liefert `stopRunning: false` eine Rückfrage mit Status 200. */
export function startTimer(todoId: Id | null, stopRunning = false): Promise<StartTimerResult> {
  return request<StartTimerResult>("/timer/start", {
    method: "POST",
    body: { todoId, stopRunning },
  });
}

/** REQ-057: the answer to a switch — the start, plus how the replaced timer ended. */
export type SwitchTimerResult = Extract<StartTimerResult, { readonly kind: "started" }> & {
  readonly stop: StopTimerResult;
};

/**
 * A-6.8 / REQ-057: stop the named running timer and start the next one in one step. A refusal changes nothing;
 * `conflict` also means that `runningTimer.id` is no longer the one running.
 */
export function switchTimer(
  todoId: Id | null,
  runningTimer: { readonly id: Id; readonly note: ForeignText; readonly endedAt?: Timestamp },
): Promise<SwitchTimerResult> {
  return request<SwitchTimerResult>("/timer/start", {
    method: "POST",
    body: { todoId, stopRunning: true, runningTimer },
  });
}

/** `endedAt` (A-28.6): the real end, named by the user when the timer ran for more than 24 hours. */
export function stopTimer(note: ForeignText, endedAt?: Timestamp): Promise<StopTimerResult> {
  return request<StopTimerResult>("/timer/stop", {
    method: "POST",
    body: endedAt === undefined ? { note } : { note, endedAt },
  });
}

/** E-036 — Lebenszeichen. Mindestens jede Minute, solange ein Timer läuft. */
export function touchTimerHeartbeat(): Promise<{ seenAt: Timestamp }> {
  return request<{ seenAt: Timestamp }>("/timer/heartbeat", { method: "POST", body: {} });
}

export function getOrphanedTimer(): Promise<OrphanedTimerView | null> {
  return request<OrphanedTimerView | null>("/timer/orphaned");
}

export function resolveOrphanedTimer(
  resolution: OrphanResolution,
): Promise<ResolveOrphanedTimerResult> {
  return request<ResolveOrphanedTimerResult>("/timer/orphaned/resolve", {
    method: "POST",
    body: { resolution },
  });
}

// Inaktivität: dieselbe zentrale API-Grenze wie die übrigen Timeraktionen.
export const getIdleSession = () => request<IdleSession | null>('/timer/idle');
export const beginIdleSession = (input: { entryId: Id; startedAt: Timestamp; returnedAt?: Timestamp }) => request<IdleSession | null>('/timer/idle/begin', { method: 'POST', body: input });
export const returnFromIdle = (id: Id, returnedAt?: Timestamp) => request<IdleSession | null>('/timer/idle/return', { method: 'POST', body: { id, ...(returnedAt === undefined ? {} : { returnedAt }) } });
export const resolveIdleSession = (id: Id, allocations: readonly IdleAllocation[], resume: boolean) => request<IdleResolution>('/timer/idle/resolve', { method: 'POST', body: { id, allocations, resume } });

/* A-6.10 — Zeit ohne Aufgabe                                           */

/** A target: an existing todo, or a new one the service creates in the same step (Z6). */
export type AssignmentTarget =
  | { readonly todoId: Id }
  | { readonly newTodo: { readonly title: string; readonly callNumber: string | null } };

export type AssignmentPart = AssignmentTarget & { readonly seconds: number; readonly note: ForeignText };

export interface UnassignedTimeList {
  readonly count: number;
  readonly entries: readonly UnassignedTimeEntry[];
}

export interface AssignedRunningTimer {
  readonly running: RunningTimeEntry;
  readonly todoTitle: ForeignText;
  readonly doneCleared: boolean;
  readonly poolMovement: PoolMovement | null;
}

export type StopAndAssignResult =
  | { readonly kind: "assigned"; readonly entries: readonly TimeEntry[] }
  | { readonly kind: "discarded"; readonly reason: "timer_too_short" };

export function assignRunningTimer(target: AssignmentTarget): Promise<AssignedRunningTimer> {
  return request<AssignedRunningTimer>("/timer/assign", { method: "POST", body: target });
}

/** `endedAt`: the moment of the stop click; the timer keeps running until this call succeeds. */
export function stopAndAssignTimer(parts: readonly AssignmentPart[], endedAt?: Timestamp): Promise<StopAndAssignResult> {
  return request<StopAndAssignResult>("/timer/stop-and-assign", {
    method: "POST",
    body: endedAt === undefined ? { parts } : { endedAt, parts },
  });
}

export function listUnassignedTimeEntries(signal?: AbortSignal): Promise<UnassignedTimeList> {
  return request<UnassignedTimeList>("/time-entries/unassigned", { ...(signal === undefined ? {} : { signal }) });
}

export function assignUnassignedTimeEntry(id: Id, parts: readonly AssignmentPart[]): Promise<{ readonly entries: readonly TimeEntry[] }> {
  return request<{ readonly entries: readonly TimeEntry[] }>(`/time-entries/unassigned/${encodeURIComponent(id)}/assign`, {
    method: "POST",
    body: { parts },
  });
}

/** `?ansicht=` value of the time tracking route that shows the list „Nicht zugeordnet“ (A-6.10). */
export const UNASSIGNED_VIEW = "nicht-zugeordnet";

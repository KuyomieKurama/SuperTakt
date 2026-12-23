import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { errorCode, errorMessage, isServiceError } from "../../api/client";
import {
  assignRunningTimer,
  getOrphanedTimer,
  getRunningTimer,
  resolveOrphanedTimer,
  startTimer,
  stopAndAssignTimer,
  stopTimer,
  switchTimer,
  touchTimerHeartbeat,
  type OrphanedTimerView,
  type RunningTimerView,
  type StopTimerResult,
  type SwitchTimerResult,
} from "./api";
import type { ForeignText, Id } from "../../api/types";
import type { AssignmentPart, AssignmentTarget } from "./api";
import { getTodo } from "../todos/api";
import { getSettings } from "../settings/api";
import { FormDialog, TextField } from "../../shared/ui/FormDialog";
import { NoteField } from "../../shared/ui/NoteField";
import { resolvePromptOnStop, startUnassignedStop } from "./stopPlan";
import {
  calendarDayOf,
  formatDateTime,
  formatDuration,
  formatStopwatch,
  fromLocalInputValue,
  toLocalInputValue,
} from "../../lib/format";
import {
  bookingEndProblem,
  exceedsBookingLimit,
  latestBookingEnd,
  secondsToBook,
} from "../../lib/bookingEnd";
import { labels } from "../../lib/labels";
import { ServiceText } from "../../shared/ui/ServiceText";
import { timerTexts } from "./texts";
import { bookingSentence, withMovement } from "../../lib/movement";
import { loadDayGroupInsight } from "../../app/dayGroup";
import { useRefresh } from "../../app/RefreshContext";
import { useToasts } from "../../app/ToastContext";
import { quotedName } from "../../lib/foreign";
import { usePreferences } from "../settings/PreferencesContext";
import { useIdleTimer } from "./useIdleTimer";
import { IdleRecovery } from "./IdleRecovery";
import { stopMessage } from "./stopMessage";
import { useReactivation } from "./useReactivation";
import { AssignDialog } from "./AssignTimeDialog";
import { assignTexts } from "./assignTexts";
import { taskbarState, useTaskbarSignal } from "./taskbarSignal";
import { Button } from "../../shared/ui/Primitives";
import { Icon } from "../../shared/ui/Icon";

/**
 * Takt — der Timer, überall erreichbar (A-13.4, I-04, I-05).
 *
 * Der Timer ist global, weil er global ist: Er läuft weiter, während der
 * Benutzer die Ansicht wechselt, und es gibt höchstens einen (A-6.8). Ihn je
 * Ansicht zu halten hieße, dieselbe Wahrheit mehrfach zu führen.
 *
 * Hier liegen auch die drei Dialoge, die zum Timer gehören — Stoppen mit
 * Leistung, die Rückfrage nach A-6.8 und die verwaiste Buchung nach E-036.
 * Sie gehören dorthin, wo der Timer ist, und nicht in die Ansicht, aus der sie
 * gerade angestoßen wurden: Sonst verschwindet der Dialog beim
 * Ansichtswechsel, und die Leistung mit ihm.
 *
 * **`elapsedSeconds` kommt vom Dienst.** Die Oberfläche zählt zwischen zwei
 * Antworten nur weiter; sie rechnet die Dauer nicht aus zwei Wanduhrzeiten
 * aus. Gebucht wird ohnehin, was der Dienst misst.
 */

export interface TimerApi {
  readonly running: RunningTimerView | null;
  /** Sekunden seit dem Start, fortgezählt. Nur für die Anzeige. */
  readonly elapsedSeconds: number;
  readonly loading: boolean;
  /** A start without a todo is on its way (A-6.10): the bar button shows its busy state. */
  readonly starting: boolean;
  /** Läuft der Timer auf genau diesem Todo? */
  readonly isRunningFor: (todoId: Id) => boolean;
  /** I-04 — startet den Timer. Kümmert sich um A-6.8 und A-2.5 selbst. */
  readonly start: (todoId: Id, todoTitle: ForeignText) => void;
  /** A-6.10, Z1 — startet einen Timer ohne Aufgabe; A-6.8 gilt wie beim Start auf einem Todo. */
  readonly startWithoutTodo: () => void;
  /** A-6.10, Z2 — öffnet den Zuweisungsdialog für den laufenden Timer ohne Aufgabe. */
  readonly assignRunning: () => void;
  /** A-22.1 — fragt je nach Einstellung nach der Leistung oder stoppt direkt. */
  readonly requestStop: () => void;
  /** Startet oder stoppt, je nachdem was gerade gilt. */
  readonly toggle: (todoId: Id, todoTitle: ForeignText) => void;
  readonly refresh: () => void;
  readonly orphan: OrphanedTimerView | null;
  /**
   * Todos, deren „Erledigt“ die Anwendung selbst aufgehoben hat (A-2.5).
   *
   * Der Zustand „Erledigt aufgehoben“ steht in keiner Tabelle — im Datenmodell
   * gibt es nur gesetzt oder nicht gesetzt. Er ist trotzdem nötig: Ohne ihn
   * sähe die Karte hinterher aus, als wäre sie nie erledigt gewesen, und der
   * Wechsel bliebe unerklärt (T-005n, Abschnitt 1). Er gilt für diese Sitzung
   * und endet, sobald der Benutzer das Kennzeichen selbst anfasst.
   */
  readonly reactivated: ReadonlySet<Id>;
  readonly clearReactivated: (todoId: Id) => void;
}

const TimerContext = createContext<TimerApi | null>(null);

export function shouldAskForStopNote(promptOnTimerStop: boolean, noEvidence: boolean): boolean {
  return promptOnTimerStop && !noEvidence;
}

/** A failure shown in one of the timer dialogs, with its origin for `lang` (A-28.2). */
interface DialogFailure {
  readonly message: string;
  readonly fromService: boolean;
  /** A refused switch: the dialog keeps the old timer id, so confirming again cannot succeed. */
  readonly conflict?: boolean;
}

function dialogFailure(cause: unknown): DialogFailure {
  return { message: errorMessage(cause), fromService: isServiceError(cause) };
}

/**
 * The service refuses a plain stop after more than 24 hours (A-28.6). The UI then asks for the
 * end instead of showing a dead-end error (welle-18-fluss.md 4.1, clock drift included).
 */
function needsNamedEnd(cause: unknown): boolean {
  const code = errorCode(cause);
  return code === "timer_stop_end_required" || code === "time_entry_too_long";
}

/** The end question of a long stop, prefilled with start + 24 h (A-28.6). */
interface EndQuestion {
  readonly startedAt: string;
  /** Value of the `datetime-local` field. */
  readonly value: string;
  /** A submit was attempted; only then does the field show its message (SC 3.3.1). */
  readonly attempted: boolean;
}

function endQuestionFor(startedAt: string): EndQuestion {
  return { startedAt, value: toLocalInputValue(latestBookingEnd(startedAt)), attempted: false };
}

/** The named end, or `null` while the field is not valid. */
function endOf(question: EndQuestion): string | null {
  const end = fromLocalInputValue(question.value);
  return bookingEndProblem(question.startedAt, end, true) === null ? end : null;
}

function LongStopFields({
  question,
  label,
  onChange,
}: {
  readonly question: EndQuestion;
  readonly label: string;
  readonly onChange: (value: string) => void;
}) {
  const text = timerTexts();
  const end = fromLocalInputValue(question.value);
  const problem = bookingEndProblem(question.startedAt, end, true);
  const seconds = secondsToBook(question.startedAt, end);
  return (
    <>
      <p className="dialog__consequence dialog__consequence--warning">
        <Icon name="alert-triangle" size={14} />
        <span>{text.longStopLead}</span>
      </p>
      <TextField
        label={label}
        type="datetime-local"
        value={question.value}
        onChange={onChange}
        required
        hint={text.longStopHint(formatDateTime(question.startedAt))}
        {...(question.attempted && problem !== null ? { error: labels().bookingEndProblem[problem] } : {})}
      />
      {/* Recomputed on change; not a live region (welle-18-fluss.md 4.2). */}
      <p className="dialog__hint tabular">
        {seconds === null ? null : text.longStopReadout(formatDuration(seconds))}
      </p>
    </>
  );
}

export function useTimer(): TimerApi {
  const api = useContext(TimerContext);
  if (api === null) {
    throw new Error("useTimer is only available inside TimerProvider.");
  }
  return api;
}

/** The timestamp `seconds` after `startedAt`, in the exact form the service accepts for a named end. */
function secondsAfter(startedAt: string, seconds: number): string {
  return new Date(Date.parse(startedAt) + seconds * 1000).toISOString().replace(".000Z", "Z");
}

const HEARTBEAT_MS = 45_000;
const POLL_MS = 60_000;

interface Anchor {
  readonly atMs: number;
  readonly seconds: number;
}

interface StartConflict {
  /** `null`: the timer to start has no todo (A-6.10). */
  readonly todoId: Id | null;
  readonly todoTitle: ForeignText;
  readonly runningTitle: ForeignText;
  /** The timer the user was asked about; the switch is refused if another one runs by then (REQ-057). */
  readonly running: { readonly id: Id; readonly todoId: Id | null; readonly startedAt: string };
}

export function TimerProvider({ children }: { readonly children: ReactNode }) {
  const toasts = useToasts();
  const { bump } = useRefresh();
  const { promptOnTimerStop, loaded: preferencesLoaded, idleDetectionEnabled, idleThresholdMinutes } = usePreferences();
  const directStopPending = useRef(false);
  const promptRef = useRef({ value: promptOnTimerStop, loaded: preferencesLoaded });
  promptRef.current = { value: promptOnTimerStop, loaded: preferencesLoaded };
  /**
   * REQ-049 Z5 — „Leistung beim Stoppen abfragen“ zum Zeitpunkt der Entscheidung. Sind die Einstellungen schon da,
   * gilt der Wert der Oberfläche (er folgt dem Umschalten sofort). Sonst steht dort nur der Ladestandard „an“ — ein
   * gespeichertes „aus“ würde überstimmt und der Dialog erschiene doch. Dann fragt diese Stelle den Dienst; scheitert
   * das, ist der Wert unbekannt: Die Funktion wirft, der Aufrufer meldet den Fehler und stoppt nicht (kein Rückfall auf „an“).
   */
  const resolvePrompt = useCallback(async (): Promise<boolean> => {
    return resolvePromptOnStop(promptRef.current, async () => (await getSettings()).settings.promptOnTimerStop);
  }, []);

  const [running, setRunning] = useState<RunningTimerView | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [orphan, setOrphan] = useState<OrphanedTimerView | null>(null);

  const [stopOpen, setStopOpen] = useState(false);
  const [stopNote, setStopNote] = useState("");
  /** `null`: a normal stop. Otherwise the timer ran for more than 24 hours (A-28.6). */
  const [stopEnd, setStopEnd] = useState<EndQuestion | null>(null);
  /** With the Leistung prompt off, the long-stop dialog asks only for the end (A-22). */
  const [stopAsksNote, setStopAsksNote] = useState(true);
  /**
   * A-6.10: the assignment dialog. While it is open the timer keeps running. `endedAt` is the moment of the
   * stop click, fixed at whole seconds after the start so the parts add up to exactly the booked duration.
   */
  const [assignOpen, setAssignOpen] = useState<
    | { readonly mode: "running" }
    | { readonly mode: "stop"; readonly seconds: number; readonly endedAt: string; readonly note: ForeignText; readonly askForNote: boolean }
    | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [dialogError, setDialogError] = useState<DialogFailure | null>(null);

  const [conflict, setConflict] = useState<StartConflict | null>(null);
  const [conflictNote, setConflictNote] = useState("");
  const [conflictEnd, setConflictEnd] = useState<EndQuestion | null>(null);

  const [orphanChoice, setOrphanChoice] = useState<"book_until_heartbeat" | "discard">(
    "book_until_heartbeat",
  );

  const runningRef = useRef<RunningTimerView | null>(null);
  runningRef.current = running;
  const elapsedRef = useRef(0);

  /* Laden und Fortzählen                                              */

  const refresh = useCallback(() => {
    void getRunningTimer()
      .then((view) => {
        setRunning(view);
        setAnchor(view === null ? null : { atMs: Date.now(), seconds: view.elapsedSeconds });
      })
      .catch(() => {
        /* Der Verbindungsfehler wird an der Hülle sichtbar, nicht hier. */
      })
      .finally(() => setLoading(false));
  }, []);

  /*
    A-2.5, I-05 — die wiedereröffneten Todos und der Satz, der den Start
    ansagt. Eigene Datei, weil es eine eigene Sache ist (`useReactivation.ts`).
  */
  const { reactivated, clearReactivated, announceStart } = useReactivation(refresh);

  const idleChanged = useCallback(() => { refresh(); bump(); }, [refresh, bump]);
  const idle = useIdleTimer({ running, enabled: idleDetectionEnabled, thresholdMinutes: idleThresholdMinutes,
    blocked: busy || stopOpen || assignOpen !== null || conflict !== null || orphan !== null, changed: idleChanged });
  const pausedForIdle = idle.session !== null;
  // REQ-034/035: Das Zeichen am Taskleisten-/Dock-Symbol folgt der Kopfzeile (läuft = true; pausiert oder keiner = false).
  const taskbar = useTaskbarSignal(taskbarState({ loading, hasRunningTimer: running !== null, pausedForIdle }), pausedForIdle);
  const actionPending = useRef(false);
  const guardIdle = useCallback((action: () => void) => {
    if (actionPending.current || busy || stopOpen || assignOpen !== null || conflict !== null || orphan !== null) return;
    actionPending.current = true;
    void idle.check().then(pending => { if (pending === null) action(); })
      .catch((cause: unknown) => toasts.failure(timerTexts().checkFailed, errorMessage(cause), isServiceError(cause)))
      .finally(() => { actionPending.current = false; });
  }, [idle.check, busy, stopOpen, assignOpen, conflict, orphan, toasts]);

  useEffect(() => {
    refresh();
    void getOrphanedTimer()
      .then(setOrphan)
      .catch(() => setOrphan(null));
  }, [refresh]);

  useEffect(() => {
    if (running === null || pausedForIdle) return;
    const handle = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(handle);
  }, [running, pausedForIdle]);

  /** E-036 — Lebenszeichen. Deckelt den Schaden eines Absturzes auf ein Intervall. */
  useEffect(() => {
    if (running === null || pausedForIdle) return;
    const handle = window.setInterval(() => {
      void touchTimerHeartbeat().catch(() => undefined);
    }, HEARTBEAT_MS);
    return () => window.clearInterval(handle);
  }, [running, pausedForIdle]);

  /** Ein Timer kann auch anderswo entstehen. Selten nachfragen genügt. Das Zeichen am Taskleistensymbol fragt eigens und schmaler nach (`taskbarSignal.ts`, REQ-035 T2b). */
  useEffect(() => {
    const handle = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(handle);
  }, [refresh]);

  const elapsedSeconds = useMemo(() => {
    if (anchor === null) return 0;
    void tick;
    return anchor.seconds + Math.max(0, Math.floor((Date.now() - anchor.atMs) / 1000));
  }, [anchor, tick]);
  elapsedRef.current = elapsedSeconds;

  /* Stoppen                                                           */

  /**
   * Was der Stopp gebucht hat — und wohin die Buchung das Todo bewegt hat
   * (E-058 Punkt 6, T-097).
   *
   * Diese Funktion holt die eine Auskunft, auf die sie wartet, und zeigt das
   * Ergebnis. **Welcher** von fünf Rümpfen gilt und warum der Bewegungssatz an
   * genau einer Stelle angehängt wird, steht in `stopMessage.ts` — dieselbe
   * Frage, ohne React und ohne Meldungsstapel.
   */
  const reportStopped = useCallback(
    async (
      todoId: Id,
      todoTitle: ForeignText,
      startedAt: string,
      durationSeconds: number,
      movementSentence: string | null,
    ) => {
      // The booking already exists. The day group is extra information and may fail (its entry query
      // throws): the message about the booking is shown without it, and the caller never sees an error.
      const insight = await loadDayGroupInsight(todoId, calendarDayOf(startedAt)).catch(() => null);
      toasts.show(stopMessage(insight, todoTitle, durationSeconds, movementSentence));
    },
    [toasts],
  );

  /** The message about a finished stop, for the plain stop and for the switch. */
  const announceStopped = useCallback(
    async (todoId: Id | null, todoTitle: ForeignText, result: StopTimerResult) => {
      if (todoId === null) {
        toasts.show(
          result.kind === "discarded"
            ? { tone: "info", title: timerTexts().nothingBooked, body: assignTexts().underOneSecond }
            : { tone: "success", title: assignTexts().savedForLater, body: assignTexts().savedForLaterBody(formatDuration(result.entry.durationSeconds)) },
        );
        return;
      }

      if (result.kind === "discarded") {
        /*
          Kein Bewegungssatz, und zwar nicht aus Nachlässigkeit: Ohne Buchung
          bewegt sich nichts, `poolMovement` ist in diesem Zweig fest `null`
          (`usecases/timer.ts`, `stopTimer`), und der Typ sagt es hier ebenso.
          Es gibt nichts wegzulassen.
        */
        toasts.show({
          tone: "info",
          title: timerTexts().nothingBooked,
          body: timerTexts().underOneSecond(quotedName(todoTitle)),
        });
        return;
      }

      await reportStopped(
        todoId,
        todoTitle,
        result.entry.startedAt,
        result.entry.durationSeconds,
        bookingSentence(result.poolMovement),
      );
    },
    [reportStopped, toasts],
  );

  const performStop = useCallback(
    async (note: ForeignText, endedAt?: string): Promise<boolean> => {
      const current = runningRef.current;
      if (current === null) return false;
      const result = await stopTimer(note, endedAt);
      taskbar.confirm(false); // REQ-035 T2a: gleich nach der Antwort des Dienstes
      runningRef.current = null;
      setRunning(null);
      setAnchor(null);
      refresh();
      bump();

      await announceStopped(current.entry.todoId, current.todoTitle, result);
      return true;
    },
    [announceStopped, bump, refresh, taskbar],
  );

  const openStopDialog = useCallback((current: RunningTimerView, askEnd: boolean, askForNote = promptOnTimerStop) => {
    setStopNote(current.entry.note);
    setStopEnd(askEnd ? endQuestionFor(current.entry.startedAt) : null);
    setStopAsksNote(askForNote);
    setDialogError(null);
    setStopOpen(true);
  }, [promptOnTimerStop]);

  const requestStop = useCallback(() => {
    const current = runningRef.current;
    if (current === null || directStopPending.current || busy || stopOpen || assignOpen !== null || conflict !== null) return;
    if (current.entry.todoId === null) {
      /*
        A-6.10, Z3 / REQ-043: Ein Timer ohne Aufgabe fragt den **Dienst**, wie lange er läuft — nicht die Anzeige.
        Die Anzeige zählt ab dem Augenblick, in dem das Fenster den Start erfuhr; der Dienst zählt ab dem auf die
        Sekunde gekürzten Beginn und bucht auch so. Wer beim Klick die Anzeige las, sah „unter einer Sekunde“, wo
        der Dienst schon eine Sekunde hatte — und stoppte ohne Dialog, also ohne Leistungsfeld (REQ-043, Bericht „Ursache“).
      */
      void startUnassignedStop({
        pending: directStopPending,
        lookup: getRunningTimer,
        promptOnTimerStop: resolvePrompt,
        exceedsBookingLimit,
        setBusy,
        stopDirectly: () => performStop(current.entry.note),
        openEndQuestion: () => openStopDialog(current, true, false),
        openAssign: (view, askForNote) =>
          setAssignOpen({
            mode: "stop",
            seconds: view.elapsedSeconds,
            endedAt: secondsAfter(view.entry.startedAt, view.elapsedSeconds),
            note: view.entry.note,
            askForNote,
          }),
        refresh,
        fail: (cause) => toasts.failure(timerTexts().stopFailed, errorMessage(cause), isServiceError(cause)),
      });
      return;
    }
    const askEnd = exceedsBookingLimit(elapsedRef.current);
    setBusy(true);
    void getTodo(current.entry.todoId)
      .then(({ todo }) => {
        const askForNote = shouldAskForStopNote(promptOnTimerStop, todo.noEvidence ?? false);
        if (askForNote || askEnd) {
          setBusy(false);
          openStopDialog(current, askEnd, askForNote);
          return;
        }
        directStopPending.current = true;
        return performStop(current.entry.note)
          .catch((cause: unknown) => {
            if (needsNamedEnd(cause)) {
              openStopDialog(current, true, false);
              return;
            }
            toasts.failure(timerTexts().stopFailed, errorMessage(cause), isServiceError(cause));
            refresh();
          })
          .finally(() => {
            directStopPending.current = false;
            setBusy(false);
          });
      })
      .catch((cause: unknown) => {
        setBusy(false);
        toasts.failure(timerTexts().stopFailed, errorMessage(cause), isServiceError(cause));
      });
  }, [assignOpen, busy, conflict, openStopDialog, performStop, promptOnTimerStop, refresh, resolvePrompt, stopOpen, toasts]);

  const confirmStop = useCallback(() => {
    const current = runningRef.current;
    let endedAt: string | undefined;
    if (stopEnd !== null) {
      setStopEnd({ ...stopEnd, attempted: true });
      const end = endOf(stopEnd);
      if (end === null) return;
      endedAt = end;
    }
    setBusy(true);
    setDialogError(null);
    void performStop(stopAsksNote ? stopNote : current?.entry.note ?? "", endedAt)
      .then((done) => {
        if (done) setStopOpen(false);
      })
      .catch((cause: unknown) => {
        // A plain stop the service refuses as too long turns into the end question.
        if (stopEnd === null && current !== null && needsNamedEnd(cause)) {
          setStopEnd(endQuestionFor(current.entry.startedAt));
          return;
        }
        setDialogError(dialogFailure(cause));
      })
      .finally(() => setBusy(false));
  }, [performStop, stopAsksNote, stopEnd, stopNote]);

  /* A-6.8 — die Rückfrage                                             */

  /**
   * A-6.8 — stoppen und starten in einem Aufruf (REQ-057). Scheitert er, ist nichts geschehen: Der alte Timer
   * läuft weiter, der Dialog bleibt offen und nennt den Fehler.
   *
   * ## Zwei Buchungsereignisse, zwei Meldungen (T-097)
   *
   * Stopp und Start können **je** einen Bewegungssatz tragen, und sie handeln von verschiedenen Todos. Beide
   * Meldungen bleiben stehen, jede nennt ihr Todo (E-056, W-5 aus R-2a).
   *
   * ## Reihenfolge (B-1 aus T-116)
   *
   * `setConflict(null)` folgt ohne Netzumlauf auf die Stopp-Meldung, damit sie in keiner Zeichnung hinter der
   * Abdunklung steht (`body:has(.scrim) .toast-layer`).
   */
  const runSwitch = useCallback(async (pending: StartConflict, note: ForeignText, showDialog: boolean, endedAt?: string) => {
    setBusy(true);
    setDialogError(null);
    let result: SwitchTimerResult;
    try {
      result = await switchTimer(pending.todoId, { id: pending.running.id, note, ...(endedAt === undefined ? {} : { endedAt }) });
    } catch (cause) {
      if (endedAt === undefined && needsNamedEnd(cause)) {
        // The running timer is older than 24 hours: ask for its end, start nothing yet (4.3).
        setConflictNote(note);
        setConflictEnd(endQuestionFor(pending.running.startedAt));
        setConflict(pending);
      } else if (showDialog) setDialogError({ ...dialogFailure(cause), conflict: errorCode(cause) === "conflict" });
      else toasts.failure(timerTexts().stopFailed, errorMessage(cause), isServiceError(cause));
      refresh();
      // The running timer or the stock changed elsewhere: the views reload too.
      if (errorCode(cause) === "conflict") bump();
      setBusy(false);
      return;
    }

    taskbar.release(true); // REQ-035 T2a: der Wechsel ist mit der Antwort des Dienstes vollzogen
    // The new timer is shown at once. An empty moment would take down the taskbar sign released above.
    const next: RunningTimerView = { entry: result.started, todoTitle: pending.todoTitle, elapsedSeconds: 0 };
    runningRef.current = next;
    setRunning(next);
    setAnchor({ atMs: Date.now(), seconds: 0 });
    refresh();
    bump();
    await announceStopped(pending.running.todoId, pending.runningTitle, result.stop);
    // Kein `await` zwischen der Stopp-Meldung und dem Schließen (siehe oben).
    setConflict(null);
    setBusy(false);

    if (pending.todoId === null) {
      toasts.show({ tone: "success", title: assignTexts().startedWithoutTodo, body: assignTexts().startedWithoutTodoBody });
      return;
    }
    announceStart(
      pending.todoId,
      pending.todoTitle,
      result.doneCleared,
      result.poolMovement,
    );
  }, [announceStart, announceStopped, bump, refresh, taskbar, toasts]);

  /**
   * REQ-035 T2a — kein Flackern beim Wechsel A → B, ohne Zeitverzögerung: Solange der Wechsel unterwegs ist,
   * hält das Zeichen „läuft“ (`hold`) und folgt der Antwort des Dienstes
   * (`release(true)`); scheitert der Wechsel, gilt, was gilt (`release()` im `finally`) — auch dann ohne Wartezeit.
   */
  const performSwitch = useCallback(async (pending: StartConflict, note: ForeignText, showDialog: boolean, endedAt?: string) => {
    taskbar.hold();
    try {
      await runSwitch(pending, note, showDialog, endedAt);
    } finally {
      taskbar.release();
    }
  }, [runSwitch, taskbar]);

  const confirmSwitch = useCallback(() => {
    if (conflict === null || directStopPending.current) return;
    let endedAt: string | undefined;
    if (conflictEnd !== null) {
      setConflictEnd({ ...conflictEnd, attempted: true });
      const end = endOf(conflictEnd);
      if (end === null) return;
      endedAt = end;
    }
    directStopPending.current = true;
    void performSwitch(conflict, conflictNote, true, endedAt).finally(() => {
      directStopPending.current = false;
    });
  }, [conflict, conflictEnd, conflictNote, performSwitch]);

  /* Starten                                                           */

  const start = useCallback(
    (todoId: Id | null, todoTitle: ForeignText) => {
      if (directStopPending.current || runningRef.current?.entry.todoId === todoId) return;
      directStopPending.current = true;
      if (todoId === null) setStarting(true);
      void (async () => {
        try {
          const result = await startTimer(todoId, false);
          if (result.kind === "confirmation_required") {
            const { id, todoId: runningTodoId, startedAt } = result.running;
            const pending = { todoId, todoTitle, runningTitle: result.runningTodoTitle, running: { id, todoId: runningTodoId, startedAt } };
            // The running timer is older than 24 hours: the dialog opens even with the prompt off (4.3).
            const askEnd = exceedsBookingLimit(elapsedRef.current);
            let asksPrompt = askEnd;
            if (!asksPrompt) {
              try {
                asksPrompt = await resolvePrompt();
              } catch (cause) {
                // Einstellung unbekannt: nichts wird gestoppt oder gewechselt, der laufende Timer bleibt, kein Dialog.
                toasts.failure(timerTexts().stopFailed, errorMessage(cause), isServiceError(cause));
                return;
              }
            }
            if (asksPrompt) {
              setDialogError(null);
              setConflictNote(result.running.note);
              setConflictEnd(askEnd ? endQuestionFor(result.running.startedAt) : null);
              setConflict(pending);
            } else {
              await performSwitch(pending, result.running.note, false);
            }
            return;
          }
          taskbar.confirm(true); // REQ-035 T2a: gleich nach der Antwort des Dienstes
          if (todoId === null) {
            refresh();
            bump();
            toasts.show({ tone: "success", title: assignTexts().startedWithoutTodo, body: assignTexts().startedWithoutTodoBody });
            return;
          }
          announceStart(todoId, todoTitle, result.doneCleared, result.poolMovement);
        } catch (cause) {
          toasts.failure(timerTexts().startFailed, errorMessage(cause), isServiceError(cause));
        } finally {
          directStopPending.current = false;
          setStarting(false);
        }
      })();
    },
    [announceStart, bump, performSwitch, refresh, resolvePrompt, taskbar, toasts],
  );

  const toggle = useCallback(
    (todoId: Id, todoTitle: ForeignText) => {
      if (runningRef.current?.entry.todoId === todoId) requestStop();
      else start(todoId, todoTitle);
    },
    [requestStop, start],
  );

  /* A-6.10 — Zuweisen                                                */

  const assignRunning = useCallback(() => {
    if (runningRef.current?.entry.todoId === null) setAssignOpen({ mode: "running" });
  }, []);

  /** Z2 — the timer keeps running, now on the target; nothing is stopped and no time is lost. */
  const submitRunningAssignment = useCallback(
    async (parts: readonly AssignmentPart[]) => {
      const part = parts[0];
      if (part === undefined) return;
      const target: AssignmentTarget = "todoId" in part ? { todoId: part.todoId } : { newTodo: part.newTodo };
      const result = await assignRunningTimer(target);
      setAssignOpen(null);
      refresh();
      bump();
      if (result.doneCleared) {
        announceStart(result.running.todoId as Id, result.todoTitle, true, result.poolMovement);
        return;
      }
      toasts.show({
        tone: "success",
        title: assignTexts().timerAssigned,
        body: assignTexts().timerAssignedBody(quotedName(result.todoTitle)),
      });
    },
    [announceStart, bump, refresh, toasts],
  );

  /** Z3 — stop and distribute in one call; a refusal leaves the timer running. */
  const submitStopAssignment = useCallback(
    async (parts: readonly AssignmentPart[], endedAt: string) => {
      const result = await stopAndAssignTimer(parts, endedAt);
      taskbar.confirm(false);
      runningRef.current = null;
      setRunning(null);
      setAnchor(null);
      setAssignOpen(null);
      refresh();
      bump();
      toasts.show(
        result.kind === "discarded"
          ? { tone: "info", title: timerTexts().nothingBooked, body: assignTexts().underOneSecond }
          : {
              tone: "success",
              title: assignTexts().assignedTitle,
              body: assignTexts().assignedBody(result.entries.length, formatDuration(result.entries.reduce((sum, entry) => sum + entry.durationSeconds, 0))),
            },
      );
    },
    [bump, refresh, taskbar, toasts],
  );

  /** „Später zuweisen“ — the plain stop; the time waits under „Nicht zugeordnet“. */
  const stopForLater = useCallback(
    async (endedAt: string, note: ForeignText) => {
      await performStop(note, endedAt);
      setAssignOpen(null);
    },
    [performStop],
  );

  /* E-036 — die verwaiste Buchung                                     */

  const confirmOrphan = useCallback(() => {
    /*
      Der Name wird **vor** dem Auflösen festgehalten: `setOrphan(null)` steht
      in derselben Kette, und ohne diese Zeile stünde in der Meldung danach
      kein Todo mehr (W-5).
    */
    const pending = orphan;
    if (pending === null) return;
    setBusy(true);
    setDialogError(null);
    void resolveOrphanedTimer(orphanChoice)
      .then((result) => {
        setOrphan(null);
        bump();
        if (result.kind === "recorded") {
          /*
            Dieselbe Auskunft wie nach jedem anderen Stopp (E-058 Punkt 6): Die
            verwaiste Buchung ist eine Buchung, und wenn sie die erste ist,
            nimmt jede Spalte „noch nicht abgerechnet" das Todo damit auf. Der
            Weg hierher ist ein anderer, die Folge ist dieselbe — also auch der
            Satz, und aus derselben Funktion.

            Das Todo steht im Titel und nicht im Satz (W-5): Zwischen dem
            Ereignis und dieser Meldung liegt ein Programmabsturz, und wer
            danach „Es steht jetzt in „Ost“." liest, hat keinen Bezug für das
            „Es".
          */
          toasts.success(
            timerTexts().orphanBooked(quotedName(pending.todoTitle)),
            withMovement(
              timerTexts().orphanBookedBody(formatDuration(result.entry.durationSeconds)),
              bookingSentence(result.poolMovement),
            ),
          );
          return;
        }

        /*
          Verworfen heißt: keine Buchung, keine Bewegung, kein Satz — der
          Dienst löst hier nicht einmal eine Regel auf. **Warum** nichts
          gebucht wurde, sind aber zwei verschiedene Auskünfte (O-R, T-102):

           - `'orphan_discarded'`: Der Benutzer hat „Verwerfen" gewählt. Die
             Meldung bestätigt seine Entscheidung.
           - `'timer_too_short'`: Er hat „bis zum letzten Lebenszeichen"
             gewählt, und dort war nichts zu holen — kein Lebenszeichen oder
             weniger als eine Sekunde bis dahin (A-6.2). Das ist keine
             Bestätigung, sondern eine Auskunft über einen Fall, den er nicht
             gewählt hat, und der Dialog hat ihn angekündigt („Gibt es kein
             Lebenszeichen, gibt es nichts zu buchen").

          Vorgeschichte: `docs/decisions/timer.md`.
        */
        toasts.show(
          result.reason === "orphan_discarded"
            ? {
                tone: "info",
                title: timerTexts().orphanDiscarded,
                body: timerTexts().orphanDiscardedBody(quotedName(pending.todoTitle)),
              }
            : {
                tone: "info",
                title: timerTexts().orphanNothing,
                body: timerTexts().orphanNothingBody(quotedName(pending.todoTitle)),
              },
        );
      })
      .catch((cause: unknown) => setDialogError(dialogFailure(cause)))
      .finally(() => setBusy(false));
  }, [bump, orphan, orphanChoice, toasts]);

  const isRunningFor = useCallback(
    (todoId: Id) => !pausedForIdle && runningRef.current?.entry.todoId === todoId,
    [pausedForIdle],
  );
  const visibleRunning = pausedForIdle ? null : running;

  const api = useMemo<TimerApi>(
    () => ({
      running: visibleRunning,
      elapsedSeconds: pausedForIdle ? 0 : elapsedSeconds,
      loading,
      starting,
      isRunningFor,
      start: (id, title) => guardIdle(() => start(id, title)),
      startWithoutTodo: () => guardIdle(() => start(null, "" as ForeignText)),
      assignRunning: () => guardIdle(assignRunning),
      requestStop: () => guardIdle(requestStop),
      toggle: (id, title) => guardIdle(() => toggle(id, title)),
      refresh,
      orphan,
      reactivated,
      clearReactivated,
    }),
    [
      visibleRunning,
      pausedForIdle,
      elapsedSeconds,
      loading,
      starting,
      isRunningFor,
      start,
      assignRunning,
      requestStop,
      toggle,
      refresh,
      orphan,
      reactivated,
      clearReactivated,
      guardIdle,
    ],
  );

  const text = timerTexts();

  return (
    <TimerContext.Provider value={api}>
      {children}
      {idle.session === null ? null : <IdleRecovery key={idle.session.previousPeriods?.[0]?.id ?? idle.session.id} session={idle.session} changed={idle.refresh} running={false} resumeAfter />}
      <div role="alert">{idle.error === null ? null : <aside className="idle-reminder">{text.idleCheckFailed}<ServiceText text={idle.error} fromService={idle.errorFromService} /><Button onClick={idle.refresh}>{text.checkAgain}</Button></aside>}</div>

      <AssignDialog
        source={
          assignOpen === null
            ? null
            : assignOpen.mode === "running"
              ? { mode: "running", seconds: 0 }
              : { mode: "stop", seconds: assignOpen.seconds }
        }
        {...(assignOpen?.mode === "stop" ? { note: assignOpen.note } : {})}
        askForNote={assignOpen?.mode === "stop" && assignOpen.askForNote}
        onSubmit={(parts) => (assignOpen?.mode === "stop" ? submitStopAssignment(parts, assignOpen.endedAt) : submitRunningAssignment(parts))}
        {...(assignOpen?.mode === "stop" ? { onLater: (note: ForeignText) => stopForLater(assignOpen.endedAt, note) } : {})}
        onCancel={() => setAssignOpen(null)}
        onAlreadyAssigned={() => setAssignOpen(null)}
      />

      <FormDialog
        open={stopOpen}
        title={text.stopTitle}
        description={
          running === null
            ? undefined
            : text.runningFor(formatStopwatch(elapsedSeconds), running.entry.todoId === null ? assignTexts().withoutTodo : quotedName(running.todoTitle))
        }
        submitLabel={text.stopAndBook}
        cancelLabel={text.keepRunning}
        busy={busy}
        error={dialogError?.message ?? null}
        errorFromService={dialogError?.fromService ?? false}
        onSubmit={confirmStop}
        // Cancel books nothing; the timer keeps running (A-28.6, AK-4.3).
        onCancel={() => setStopOpen(false)}
      >
        {/* The end comes first and takes the initial focus: it is the question (4.2). */}
        {stopEnd === null ? null : (
          <LongStopFields
            question={stopEnd}
            label={text.longStopEnd}
            onChange={(value) => setStopEnd({ ...stopEnd, value })}
          />
        )}
        {stopAsksNote ? (
          <>
            <NoteField
              scope="billing"
              value={stopNote}
              onChange={setStopNote}
              rows={3}
              maxLength={8192}
              placeholder={text.notePlaceholder}
            />
            {/*
              Derselbe Satz steht seit T-118 auch im Dialog „Zeit von Hand
              erfassen" (B-4). Er kommt aus `lib/labels.ts`, damit es ihn genau
              einmal gibt.
            */}
            <p className="dialog__hint">{labels().billingNoteMayBeEmpty}</p>
          </>
        ) : null}
      </FormDialog>

      <FormDialog
        open={conflict !== null}
        title={text.alreadyRunning}
        description={
          conflict === null
            ? undefined
            : conflict.todoId === null
              ? assignTexts().switchToWithoutTodo(quotedName(conflict.runningTitle))
              : conflict.running.todoId === null
                ? assignTexts().switchLeadWithoutTodo(quotedName(conflict.todoTitle))
                : text.switchLead(quotedName(conflict.runningTitle), quotedName(conflict.todoTitle))
        }
        submitLabel={text.stopAndSwitch}
        cancelLabel={labels().cancel}
        busy={busy}
        error={dialogError?.message ?? null}
        errorFromService={dialogError?.fromService ?? false}
        {...(dialogError?.conflict === true ? { errorHint: text.switchConflictHint } : {})}
        onSubmit={confirmSwitch}
        // Cancel: the old timer keeps running, the new one does not start, nothing is booked.
        onCancel={() => setConflict(null)}
      >
        {conflict === null || conflictEnd === null ? null : (
          <LongStopFields
            question={conflictEnd}
            label={text.longStopEndFor(quotedName(conflict.runningTitle))}
            onChange={(value) => setConflictEnd({ ...conflictEnd, value })}
          />
        )}
        {promptOnTimerStop ? (
          <NoteField
            scope="billing"
            value={conflictNote}
            onChange={setConflictNote}
            label={conflict === null ? text.note : text.noteFor(quotedName(conflict.runningTitle))}
            rows={3}
            maxLength={8192}
            placeholder={text.notePlaceholder}
          />
        ) : null}
      </FormDialog>

      <FormDialog
        open={orphan !== null}
        title={text.orphanTitle}
        description={orphan === null ? undefined : text.orphanLead(quotedName(orphan.todoTitle))}
        submitLabel={text.decide}
        cancelLabel={text.decideLater}
        busy={busy}
        error={dialogError?.message ?? null}
        errorFromService={dialogError?.fromService ?? false}
        onSubmit={confirmOrphan}
        onCancel={() => setOrphan(null)}
      >
        <fieldset className="choice">
          <legend className="field__label">{text.whatShouldHappen}</legend>
          <label className="choice__option">
            <input
              type="radio"
              name="orphan"
              value="book_until_heartbeat"
              checked={orphanChoice === "book_until_heartbeat"}
              onChange={() => setOrphanChoice("book_until_heartbeat")}
            />
            <span>
              <strong>{text.bookUntilHeartbeat}</strong>
              <span className="choice__hint">
                {orphan === null
                  ? ""
                  : text.bookUntilHeartbeatHint(formatDuration(orphan.bookableSeconds))}
              </span>
            </span>
          </label>
          <label className="choice__option">
            <input
              type="radio"
              name="orphan"
              value="discard"
              checked={orphanChoice === "discard"}
              onChange={() => setOrphanChoice("discard")}
            />
            <span>
              <strong>{text.discard}</strong>
              <span className="choice__hint">{text.discardHint}</span>
            </span>
          </label>
        </fieldset>
        <p className="dialog__hint">
          {text.noBookUntilNow}
        </p>
      </FormDialog>
    </TimerContext.Provider>
  );
}

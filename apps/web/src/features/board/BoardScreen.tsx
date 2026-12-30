import { listPriorities } from "../settings/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorMessage, isServiceError } from "../../api/client";
import { updatePool } from "../structure/api";
import type { Id, Pool, PoolRuleTerm, Todo } from "../../api/types";
import { loadExportSummaries } from "../../app/exportSummary";
import { useRefresh } from "../../app/RefreshContext";
import { navigate } from "../../app/router";
import { useRuleLookup, useStructure } from "../../app/StructureContext";
import { useToasts } from "../../app/ToastContext";
import { useAsync } from "../../app/useAsync";
import { useToday } from "../../app/useToday";
import type { MenuEntry } from "../../shared/ui/Menu";
import { Button } from "../../shared/ui/Primitives";
import { quotedName } from "../../lib/foreign";
import { formatTime } from "../../lib/format";
import { poolPlacementMessage } from "../../lib/labels";
import { boardTexts } from "./texts";
import { doneMovementSentence, withMovement } from "../../lib/movement";
import { AsyncBoundary } from "../../shared/ui/AsyncBoundary";
import { ScreenBody, ScreenFrame } from "../../shared/ui/ScreenBody";
import { RefreshHint, ScreenHeader } from "../../shared/ui/ScreenHeader";
import { PoolFormDialog } from "../structure/PoolFormDialog";
import { PoolRenameDialog } from "../structure/PoolRenameDialog";
import { useTimer } from "../timer/TimerContext";
import { clearTodoDone, markTodoDone } from "../todos/api";
import { TodoFormDialog } from "../todos/TodoFormDialog";
import { originOfNextTodo, withNextTodo } from "../todos/nextTodo";
import { todoTexts } from "../todos/texts";
import { undoDoneAction } from "../todos/undoDone";
import { getBoard, type BoardColumnView } from "./api";
import { BoardColumn } from "./BoardColumn";
import { BoardEmptyState } from "./BoardEmptyState";
import { BoardFilterBar, focusBoardSearch } from "./BoardFilterBar";
import { BoardStage } from "./BoardStage";
import { BoardSetupDialog } from "./BoardSetupDialog";
import { MoveCardDialog } from "./MoveCardDialog";
import { useBoardFilters } from "./useBoardFilters";
import { useCardDrop } from "./useCardDrop";
import { QuickAdd } from "./QuickAdd";
import { useCollapsedColumns } from "./useCollapsedColumns";
import { useQuickAdd } from "./useQuickAdd";
import { hasDropAction } from "../../lib/dropAction";

/**
 * Takt — S-04, das Kanban-Board (A-5.1, A-5.3 bis A-5.6, E-054).
 *
 * ## Eine Spalte ist eine Regel
 *
 * Bis E-054 war eine Spalte ein Statuswert; jede Karte stand in genau einer.
 * Seitdem ist eine Spalte dieselbe Entität wie ein Pool — eine Regel —, und
 * `pool.placement` sagt, wo sie erscheint. Der Status bleibt als Eigenschaft
 * am Todo; er ist nur nicht mehr die Spalte.
 *
 * **Und die Regel ist seit E-055 mehr als ihre Tags** (S-2 aus R-2). Sie hat
 * fünf Bedingungen: erforderliche Tags, ausgeschlossene Tags, Status,
 * „Erledigt" und Exportstatus. Drei davon ändern sich, ohne dass jemand ein Tag
 * anfasst — ein Timerstart hebt „Erledigt" auf (A-2.5) und lässt die erste
 * Buchung entstehen. Der Satz „welche Karte wo steht, entscheiden die Tags"
 * wird deshalb hier nirgends getippt; seine Fassungen stehen in `lib/labels.ts`
 * (`RULE_IS_A_RULE`, `RULE_WHAT_MOVES_A_CARD`).
 *
 * Daraus folgen drei Dinge, die diese Ansicht sichtbar machen muss:
 *
 *  1. **Kein Ziehen.** Eine Regel lässt sich nicht durch Verschieben umkehren,
 *     ohne Tags zu setzen — und das hat der Auftraggeber ausgeschlossen. A-5.2
 *     und I-14 sind aufgehoben. Wer eine Karte in eine andere Spalte bringen
 *     will, ändert am Todo das, wonach die Regel fragt — meist die **Tags**,
 *     manchmal den Status; das sagt das Kartenmenü ausdrücklich.
 *  2. **Eine Karte kann in mehreren Spalten stehen.** Das ist kein Fehler,
 *     sondern der Normalfall: Zwei zutreffende Regeln treffen beide zu. Jedes
 *     Vorkommen nennt die anderen Spalten beim Namen und hebt sie auf Wunsch
 *     hervor.
 *  3. **Das Board ist nach der Umstellung leer.** Migration 0009 hat aus keiner
 *     vorhandenen Regel eine Spalte gemacht, weil es keine ehrliche Übersetzung
 *     von „In Progress" in ein Tag gibt. Der Leerzustand erklärt das und führt
 *     zur Einrichtung, statt „keine Daten" zu sagen.
 *
 * ## Warum es keine Blätterung je Spalte gibt
 *
 * `GET /board` liefert je Spalte die erste Seite; weiterblättern ließe sich je
 * Spalte über `GET /pools/{id}/todos`. Diese Ansicht tut es trotzdem nicht,
 * sondern erhöht die Kartenzahl **je Spalte** und lädt das Board neu. Grund ist
 * die Mehrfachnennung: `appearances` wird vom Dienst an der Regel berechnet,
 * über alle Mitglieder — nachgeladene Karten kämen ohne diese Auskunft an, und
 * eine Karte, die dann in zwei Spalten steht, ohne es zu sagen, sieht aus wie
 * ein Fehler. Lieber ein Aufruf mehr als eine Ansicht, die je nach Seite etwas
 * anderes behauptet.
 *
 * ## Ziehen (REQ-038)
 *
 * Gezogen wird nur auf Spalten mit Ablage-Aktion. Das Ziehen selbst (`useCardDrop`) und das
 * Kartenmenü „Verschieben nach …“ (`MoveCardDialog`) rufen denselben Dienstaufruf
 * (`dropTodoOnPool`); hier steht keine Regelauswertung. Ein Aufruf `updateTodo({ statusId })` aus
 * dem Ziehen gibt es weiterhin nicht — der Dienst setzt Status, Tags und Erledigt als eine Handlung.
 *
 * Vorgeschichte: `docs/decisions/board.md`.
 */

/** Karten je Spalte beim ersten Laden. Eine Bildschirmhöhe, nicht mehr. */
const PAGE_SIZE = 25;

/** Feste Kennung, solange die Prioritäten noch laden. */
const NO_PRIORITIES: Awaited<ReturnType<typeof listPriorities>> = [];
const NO_TAGS: readonly Id[] = [];

/**
 * Die ausdrücklich genannten Tags einer Regel.
 *
 * Ordnerterme bleiben außen vor: Welche Tags in einem Ordner samt Unterordnern
 * liegen, löst der Dienst auf (`resolveRule`) — hier wäre es die zweite Fassung
 * derselben Rechnung, und die erste wäre nicht mehr die einzige Wahrheit.
 */
function seedTagIds(rule: readonly PoolRuleTerm[]): readonly Id[] {
  return rule.flatMap((term) => (term.kind === "tag" ? [term.tagId] : []));
}

/** Womit das Formular „Todo anlegen“ aufgeht. */
interface CreateDraft {
  readonly title: string;
  readonly tagIds: readonly Id[];
  readonly statusId: Id | null;
  readonly fromQuickAdd: Id | null;
}

/** Der Weg über das Formular ohne Schnelleingabe: Tags der Regel und ein eindeutiger Status. */
function formDraftOf(column: Pool): CreateDraft {
  return { title: "", tagIds: seedTagsOf(column), statusId: onlyStatusOf(column), fromQuickAdd: null };
}

/** Der Status, wenn die Regel genau einen nennt. */
function onlyStatusOf(column: Pool): Id | null {
  return column.statusIds.length === 1 ? (column.statusIds[0] ?? null) : null;
}

/** Dieselbe Frage für eine ganze Spalte. */
function seedTagsOf(column: Pool): readonly Id[] {
  return seedTagIds(column.requiredTags);
}

/** Die Spalte an einer Stelle des Fensters, sonst `null`. */
function columnIdAt(x: number, y: number): Id | null {
  return document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-column-id]")?.dataset["columnId"] ?? null;
}

/**
 * Den Anzeigeort einer Regel ändern.
 *
 * Ausgeschriebener Typ, weil die Funktion sich für „Rückgängig" **selbst**
 * aufruft: Ohne Annotation liefe der Übersetzer in eine ringförmige Ableitung
 * und setzte `any` ein — genau die Sorte stiller Aufgabe der Prüfung, die
 * dieses Projekt nicht will.
 */
type PlacementChange = (
  pool: Pool,
  placement: "pool" | "board" | "both",
  /**
   * Ist dieser Aufruf der Rückweg selbst?
   *
   * Dann trägt die Meldung den Titel „Anzeigeort wiederhergestellt." und bietet
   * keinen zweiten Rückweg an — sonst schöbe man den Anzeigeort im Toast hin
   * und her, ohne je zu sehen, wo man steht.
   */
  restoring?: boolean,
) => void;

export function BoardScreen() {
  const structure = useStructure();
  const timer = useTimer();
  /*
    Der heutige Tag, **einmal je Ansicht** (E-073 Punkt 2). Er wandert durch
    `BoardColumn` bis an die Karte; ein `useToday` je Karte wäre ein Zeitgeber
    je Karte, und bei achtzig Karten hätte das Board achtzig Zeitgeber auf
    dieselbe Mitternacht.
  */
  const today = useToday();
  const toasts = useToasts();
  const { version, bump } = useRefresh();

  const priorities = useAsync(listPriorities, [], [version]);
  const priorityList = priorities.state.status === "ready" ? priorities.state.value : NO_PRIORITIES;
  const priorityName = useCallback(
    (id: Id) => priorityList.find((priority) => priority.id === id)?.name,
    [priorityList],
  );
  const filters = useBoardFilters(priorityName);
  const { showDone } = filters;
  const [perColumn, setPerColumn] = useState(PAGE_SIZE);
  const [setupOpen, setSetupOpen] = useState(false);
  /** Offener Regel-Dialog: `null` zu, sonst anlegen (`pool` fehlt) oder ändern. */
  const [ruleForm, setRuleForm] = useState<{ readonly pool?: Pool; readonly section?: "drop" } | null>(null);
  /**
   * Die Spalte, die gerade umbenannt wird (O-A).
   *
   * Ein **eigener** Zustand neben `ruleForm` und nicht dessen Sonderfall: Die
   * beiden Dialoge tun Verschiedenes. Der eine ändert eine Regel über fünf
   * Achsen, der andere ein Wort — und wer nur das Wort ändern will, soll nicht
   * versehentlich die ganze Regel neu schreiben.
   */
  const [renaming, setRenaming] = useState<Pool | null>(null);
  /** Vorbelegung des offenen Formulars; `columnId` nennt die Schnelleingabe, aus der sie stammt. */
  const [createIn, setCreateIn] = useState<CreateDraft | null>(null);
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null);
  const [highlighted, setHighlighted] = useState<Id | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const cardDrop = useCardDrop();
  /** Gezogen wird: die Karte, ihre Spalte und die Spalte unter dem Zeiger (REQ-038). */
  const [drag, setDrag] = useState<{ readonly todo: Todo; readonly fromColumnId: Id; readonly overId: Id | null } | null>(null);
  /** Der Dialog „Verschieben nach …“ ist für diese Karte offen. */
  const [moving, setMoving] = useState<{ readonly todo: Todo; readonly fromColumnId: Id } | null>(null);
  /** Wohin der Fokus nach dem Verschieben gehört, sobald das Board neu geladen ist. */
  const [focusAfter, setFocusAfter] = useState<{ readonly todoId: Id; readonly columnId: Id } | null>(null);
  const dragStartTimer = useRef<number | null>(null);
  /** Esc beendet ein natives Ziehen ebenfalls mit `dropEffect: "none"`; der Grund bleibt separat erhalten. */
  const dragCancelled = useRef(false);

  const data = useAsync(async () => {
    const [board, summaries] = await Promise.all([
      getBoard({ ...filters.query, limit: perColumn }),
      loadExportSummaries(),
    ]);
    return { board, summaries };
    // Filter erneuern das Board, ohne es zu verwerfen: Scrollstand und offene Eingaben bleiben stehen.
  }, [], [version, filters.query, perColumn]);
  useEffect(() => setPerColumn(PAGE_SIZE), [filters.query]);
  const boardData = data.state.status === "ready" ? data.state.value.board : null;
  const boardColumnIds = useMemo(() => boardData?.columns.map((view) => view.column.id) ?? [], [boardData]);
  const quickAdd = useQuickAdd(filters.query, filters.active.length > 0);
  const closeQuickAdd = (columnId: Id) => {
    if (!quickAdd.close(columnId)) return;
    document.querySelector<HTMLElement>(`[data-column-id="${CSS.escape(columnId)}"] .kcolumn__add`)?.focus();
  };
  const resetFilters = () => {
    focusBoardSearch();
    filters.reset();
  };
  const { collapsed, toggle: toggleCollapsed } = useCollapsedColumns(boardColumnIds);
  const partial = boardData?.columns.some((view) => view.todos.length < view.total) ?? false;
  const refreshing = data.state.status === "ready" && data.state.refreshing;

  const lookup = useRuleLookup();
  const pools = structure.state.status === "ready" ? structure.state.value.pools : [];
  /*
   * **Alle** Regeln, nicht nur die der Pool-Fläche: Der eindeutige Index
   * `ux_pool_name` gilt über die ganze Tabelle, also kollidiert der Name einer
   * Spalte auch mit dem einer Regel, die nur in den Pools steht (O-A).
   */
  const allRules = structure.state.status === "ready" ? structure.state.value.rules : [];

  const columnsOfBoard = data.state.status === "ready" ? data.state.value.board.columns.map((view) => view.column) : [];
  const dropColumns = columnsOfBoard.filter((column) => hasDropAction(column.dropAction));

  /*
    Das Band je Spalte erscheint erst im **nächsten** Durchlauf nach `dragstart`: Verändert sich der
    Baum schon im Ereignis, bricht Chromium das Ziehen ab.
  */
  const startDrag = useCallback((todo: Todo, fromColumnId: Id) => {
    if (dragStartTimer.current !== null) window.clearTimeout(dragStartTimer.current);
    dragCancelled.current = false;
    dragStartTimer.current = window.setTimeout(() => {
      dragStartTimer.current = null;
      setDrag({ todo, fromColumnId, overId: null });
    }, 0);
  }, []);
  useEffect(() => {
    if (drag === null) return;
    const rememberEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dragCancelled.current = true;
    };
    document.addEventListener("keydown", rememberEscape, true);
    return () => document.removeEventListener("keydown", rememberEscape, true);
  }, [drag]);
  const endDrag = useCallback(() => {
    if (dragStartTimer.current !== null) window.clearTimeout(dragStartTimer.current);
    dragStartTimer.current = null;
    setDrag(null);
  }, []);
  /**
   * Ende des Ziehens. Ein Loslassen ohne `drop` über einer Spalte ohne
   * Ablage-Aktion meldet den Grund; Esc beendet denselben Browserzustand, ist
   * aber ein Abbruch und bleibt deshalb still.
   *
   * Chromium meldet beim Loslassen vor `dragend` noch `dragleave`. Zeichnet React dazwischen neu, ist
   * `overId` schon leer; dann gilt die Spalte am Loslasspunkt. Außerhalb des Fensters gibt es keine.
   */
  const finishDrag = useCallback(
    (event: { readonly dataTransfer: DataTransfer; readonly clientX: number; readonly clientY: number }) => {
      const current = drag;
      const cancelled = dragCancelled.current;
      dragCancelled.current = false;
      endDrag();
      if (cancelled || current === null || event.dataTransfer.dropEffect !== "none") return;
      const overId = current.overId ?? columnIdAt(event.clientX, event.clientY);
      const over = columnsOfBoard.find((column) => column.id === overId);
      if (over === undefined || over.id === current.fromColumnId || hasDropAction(over.dropAction)) return;
      cardDrop.notTarget(current.todo, over);
    },
    [cardDrop, columnsOfBoard, drag, endDrag],
  );
  const dragOver = useCallback((columnId: Id | null) => {
    setDrag((current) => (current === null || current.overId === columnId ? current : { ...current, overId: columnId }));
  }, []);
  const dropOn = useCallback(
    (column: Pool) => {
      const current = drag;
      endDrag();
      if (current === null || column.id === current.fromColumnId) return;
      // Der Browser löst auf Spalten ohne Ablage-Aktion kein `drop` aus (kein `preventDefault` in
      // `onDragOver`, der Zeiger zeigt „nein“); der Schutz hier gilt der Vollständigkeit.
      if (!hasDropAction(column.dropAction)) return;
      cardDrop.drag(current.todo, column);
    },
    [cardDrop, drag, endDrag],
  );
  const moveCard = useCallback(
    async (todo: Todo, column: Pool) => {
      await cardDrop.commit(todo, column);
      setFocusAfter({ todoId: todo.id, columnId: column.id });
    },
    [cardDrop],
  );

  useEffect(() => {
    if (focusAfter === null || data.state.status !== "ready" || data.state.refreshing) return;
    const column = document.querySelector(`[data-column-id="${CSS.escape(focusAfter.columnId)}"]`);
    const card = column?.querySelector(`[data-card-id="${CSS.escape(focusAfter.todoId)}"] .kcard__open`);
    const target = card ?? column?.querySelector(".kcolumn__menu, .kcolumn__strip");
    if (target instanceof HTMLElement) target.focus();
    setFocusAfter(null);
  }, [data.state, focusAfter]);

  const toggleDone = useCallback(
    (todo: Todo) => {
      const wasDone = todo.completedAt !== null;
      timer.clearReactivated(todo.id);
      void (wasDone ? clearTodoDone(todo.id) : markTodoDone(todo.id))
        .then((result) => {
          bump();
          /*
            Der Toast sagt das Faktum — und seit E-060 auch, wohin die Karte
            gewandert ist.

            **Die Ansicht rechnet die Bewegung nicht selbst.** Beide
            Erledigt-Routen liefern `poolMovement`, gerechnet aus dem
            Zustandspaar vor und nach der Handlung; der Satz dazu kommt aus
            derselben Funktion wie der nach einem Timerstart. `null` heißt
            „keine Fläche bewegt sich", und dann steht keine Zeile da. Selbst
            zu rechnen wäre die zweite Fassung einer Auskunft, die E-058 gerade
            auf eine zusammengeführt hat. Vorgeschichte:
            `docs/decisions/board.md`.

            **Warum die Zeile „Sie verschwindet vom Board" nur ohne
            Bewegungssatz steht.** Sie ist die Auskunft über die
            Ansichtseinstellung „Erledigte einblenden" und war immer dann
            falsch, wenn eine Spalte selbst nach „Erledigt" fragt: Deren Regel
            hat das letzte Wort, die Karte bleibt dort sichtbar
            (`usecases/board.ts`, `showsCompleted`). Genau in diesem Fall
            meldet der Dienst eine Bewegung — nur eine Regel mit einer
            Erledigt-Achse kann durch diese Handlung gewonnen oder verloren
            werden. Wo also der Bewegungssatz steht, ist er die genauere
            Antwort auf dieselbe Frage, und die pauschale Zeile entfällt.
          */
          const text = boardTexts();
          const origin = originOfNextTodo(result);
          const movement = doneMovementSentence(result.poolMovement, wasDone, origin);
          const unchanged = origin === undefined ? text.doneUnchanged : todoTexts().originKeepsTagsAndStatus[origin];
          const visible = origin === undefined ? text.doneStaysVisible(unchanged) : text.completedStaysVisible;
          const disappears = origin === undefined ? text.doneDisappears(unchanged) : text.completedDisappears;
          toasts.show(withNextTodo(todo.id, {
            tone: wasDone ? "info" : "success",
            title: wasDone ? text.reopenedTitle(quotedName(todo.title)) : text.doneTitle(quotedName(todo.title)),
            body: withMovement(
              wasDone || movement !== null
                ? unchanged
                : showDone
                  ? visible
                  : disappears,
              movement,
            ),
            /*
              Der Rückweg, an allen drei Flächen und mit demselben Schutz
              (B-7 aus T-116, E-059). Die Gegenrichtung („wieder offen")
              bekommt keinen: Sie ist selbst schon die Rücknahme.
            */
            ...(wasDone ? {} : { action: undoDoneAction(todo.id, todo.title, toasts, bump) }),
          }, result));
        })
        .catch((cause: unknown) => {
          // The answer may be lost after the service has saved: show the stored state.
          bump();
          toasts.failure(boardTexts().doneFailed, errorMessage(cause), isServiceError(cause));
        });
    },
    [bump, showDone, timer, toasts],
  );

  /**
   * Den Anzeigeort einer Regel ändern — mit einem Rückweg im Toast
   * (S-5 aus R-2).
   *
   * **Kein Bestätigungsdialog, und das ist Absicht.** Zwei Schutzniveaus für
   * dieselbe Handlung lehren, daß eines davon bedeutungslos ist; aufgelöst ist
   * es zugunsten der **schwächeren, ehrlicheren** Fassung. Ein Dialog erklärte
   * vor allem, daß nichts verlorengeht — und das sagt ein Toast mit
   * „Rückgängig" überzeugender, weil man es ausprobieren kann. Die Handlung ist
   * ein `PATCH` auf ein Feld und vollständig umkehrbar; ein Dialog davor
   * kostet jedes Mal einen Klick für einen Schaden, den es nicht gibt.
   *
   * `previous` wird **vor** dem Aufruf gelesen und mitgegeben, nicht hinterher
   * aus dem neu geladenen Bestand geholt: Nach `structure.reload()` steht dort
   * bereits der neue Wert, und „Rückgängig" führte dann zurück auf sich selbst.
   *
   * **Der Wortlaut steht nicht hier** (W-14 aus R-2a). `poolPlacementMessage`
   * in `lib/labels.ts` bildet Titel und Zeile in einem Aufruf, und die
   * Regelliste (S-11) ruft dieselbe Funktion. Einen Titel gibt diese Stelle
   * deshalb nicht mit: Was er sagt, folgt aus dem Ziel und daraus, ob dies der
   * Rückweg ist.
   *
   * Vorgeschichte: `docs/decisions/board.md`.
   */
  const setPlacement = useCallback<PlacementChange>(
    (pool, placement, restoring = false) => {
      const previous = pool.placement;
      void updatePool(pool.id, { placement })
        .then(() => {
          structure.reload();
          bump();
          toasts.show({
            tone: "success",
            ...poolPlacementMessage(pool.name, placement, restoring),
            ...(!restoring && previous !== placement
              ? {
                  action: {
                    label: boardTexts().undo,
                    onSelect: () => {
                      setPlacement({ ...pool, placement }, previous, true);
                    },
                  },
                }
              : {}),
          });
        })
        .catch((cause: unknown) =>
          toasts.failure(boardTexts().placementFailed, errorMessage(cause), isServiceError(cause)),
        );
    },
    [bump, structure, toasts],
  );

  const columnMenu = useCallback(
    ({ column, quickAdd: plan }: BoardColumnView): readonly MenuEntry[] => {
      const text = boardTexts();
      return [
      /*
       * Der Eintrag steht auch dann da, wenn er nicht geht — mit dem Grund
       * daneben. Eine Spalte, die als einzige kein Pluszeichen trägt, wirkt
       * sonst kaputt; hier steht stattdessen, warum Takt die Tags für diese
       * Regel nicht raten kann.
       */
      seedTagsOf(column).length === 0 && plan === null
        ? {
            id: "add",
            label: text.addInColumn,
            icon: "plus",
            disabled: true,
            disabledReason: onlyStatusOf(column) === null ? text.addOnlyFolders : text.addNotInColumn,
            onSelect: () => undefined,
          }
        : {
            id: "add",
            label: seedTagsOf(column).length === 0 ? text.addWithStatus : text.addWithTags,
            icon: "plus",
            onSelect: () => setCreateIn(formDraftOf(column)),
          },
      /*
       * „Umbenennen" steht **vor** „Regel bearbeiten" und trägt den Stift
       * (O-A). Es sind zwei Handlungen und nicht eine: Der eine Weg schickt
       * `{ name }`, der andere schreibt alle fünf Achsen neu.
       *
       * Die Reihenfolge folgt der Häufigkeit, das Symbol der Bedeutung: Der
       * Stift ist an jeder anderen Fläche das Umbenennen (S-08, S-09), und das
       * Regelformular bekommt dafür den Trichter — eine Regel **ist** ein
       * Filter (E-055), und der Weg in die Liste zeigt seitdem hinaus.
       */
      {
        id: "rename",
        label: text.rename,
        icon: "pencil",
        onSelect: () => setRenaming(column),
      },
      {
        id: "edit",
        label: text.editRule,
        icon: "filter",
        onSelect: () => setRuleForm({ pool: column }),
      },
      {
        id: "drop-action",
        label: text.editDropAction,
        icon: "drag",
        onSelect: () => setRuleForm({ pool: column, section: "drop" }),
      },
      {
        id: "list",
        label: text.allTodosInList,
        icon: "arrow-up-right",
        onSelect: () => navigate("todos", undefined, { pool: column.id }),
      },
      { kind: "separator", id: "sep" },
      {
        id: "remove",
        label: text.removeFromBoard,
        icon: "x",
        tone: "danger",
        onSelect: () => setPlacement(column, "pool"),
      },
      ];
    },
    [setPlacement],
  );

  const text = boardTexts();

  return (
    <section className="screen screen--board">
      {/*
        Nur noch das **Verhalten** (T-181, ST-05). Die Definition steht im
        Einrichtungsdialog, dort, wo eine Spalte entsteht; hier steht die
        Frage, die vor dem Board tatsaechlich gestellt wird: warum laesst
        sich nur auf manche Spalten ziehen, warum ist die Karte weg. Der Satz
        bleibt ungekuerzt — er ist die einzige Stelle, an der Takt erklaert, dass
        eine Spalte eine Regel ist und Ziehen nur dort wirkt, wo der Benutzer
        eine Ablage-Aktion eingestellt hat (A-5.2 wieder, REQ-038; E-054 bleibt).

        Warum **diese** Karte **hier** steht, sagt die Regel der Spalte. Seit
        REQ-045 steht sie nicht mehr dauerhaft unter dem Kopf, sondern im
        Regelformular (Spaltenmenue); unter dem Kopf bleibt nur die Warnzeile
        einer Regel, die nichts trifft (`.kcolumn__rule`).
      */}
      <ScreenHeader
        title={text.screenTitle}
        lead={text.lead}
        actions={<Button variant="secondary" iconStart="filter" onClick={() => setSetupOpen(true)}>
          {text.manageColumns}
        </Button>}
      />
      <div className="screen__bar">
        <BoardFilterBar
          filters={filters}
          priorities={priorityList}
          busy={refreshing}
          result={boardData === null ? null : text.resultCount(
            boardData.columns.reduce((sum, view) => sum + view.total, 0),
            boardData.columns.length,
          )}
          actions={<>
            {boardData !== null ? (
              <p className="board__stamp">
                {boardData.appearances.length === 0 ? (
                  <span className="board__stamp-part">
                    {text.stamp} {formatTime(boardData.generatedAt)}
                  </span>
                ) : (
                  <>
                    <span className="board__stamp-part">
                      {text.stamp} {formatTime(boardData.generatedAt)} ·
                    </span>{" "}
                    <span className="board__stamp-part">{text.multipleCards(boardData.appearances.length)}</span>
                  </>
                )}
              </p>
            ) : null}
            {partial ? <Button size="sm" variant="secondary"
              onClick={() => setPerColumn(current => current + PAGE_SIZE)}>
              {text.moreCards}
            </Button> : null}
            <RefreshHint active={refreshing} />
            <Button size="sm" variant="ghost" iconStart="rotate-ccw" onClick={data.reload}>
              {text.recalculate}
            </Button>
          </>}
        />
      </div>

      <p role="alert">{priorities.state.status === "error" ? priorities.state.message : null}</p>
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>

      {/*
        Das Board war vor T-326 schon fensterfest, und das Muster dieses Umbaus
        ist von hier verallgemeinert: Kopf und Werkzeugzeile stehen, `.board`
        läuft waagerecht, jede `.kcolumn__body` senkrecht (T-322 4.4,
        „unverändert"). Geändert hat sich der Weg dorthin — statt vier
        `:has()`-Regeln trägt jetzt `.screen__body--frame` den Rahmen, und
        **R-3 gilt auch hier**: Unter der Höhe, ab der eine Spalte abgeschnitten
        würde, läuft wieder der Rahmen. Der Rückfall ist dort die bessere
        Bedienung und keine Regression, sondern eine Rückkehr.
      */}
      <AsyncBoundary
        state={data.state}
        label={text.loading}
        rows={4}
        onRetry={data.reload}
        fallbackFrame={(content) => <ScreenBody label={text.screenTitle}>{content}</ScreenBody>}
      >
        {(value) => {
          const columnName = new Map(value.board.columns.map((view) => [view.column.id, view.column.name]));
          const appearances = new Map(
            value.board.appearances.map((entry) => [entry.todoId, entry.columnIds]),
          );
          if (value.board.columns.length === 0) {
            return (
              <ScreenBody label={text.screenTitle}>
                <BoardEmptyState
                  pools={pools}
                  poolsKnown={structure.state.status === "ready"}
                  onOpenSetup={() => setSetupOpen(true)}
                  onAdopt={(pool) => setPlacement(pool, "both")}
                />
              </ScreenBody>
            );
          }

          return (
            <>
              {/*
                Der Rahmen ohne Halt, das Board mit (T-344 8.5). `.board` ist
                die **waagerechte** Laufstrecke der Ansicht; der Rahmen darum
                laeuft in keiner getragenen Form. Nach der Sprungmarke bewegen
                Pfeil links/rechts und Pos1/Ende das Board — Bild-ab tut dort
                nichts, weil senkrecht die Spalte laeuft und nicht das Board
                (`.board` traegt `overflow-y: hidden`). Das ist die Aufteilung
                der Achsen und keine Luecke; heute ist nach der Marke **keine**
                der beiden Achsen bedienbar.

                Der Name „Kanban" ist die vorhandene Ueberschrift der Ansicht,
                kein neuer Oberflaechentext (A-25.7).
              */}
              <ScreenFrame>
                <BoardStage
                  single={value.board.columns.length === 1}
                  draggedTitle={drag === null ? null : drag.todo.title}
                  layoutKey={value.board.columns
                    .map((view) => `${view.column.id}${collapsed.includes(view.column.id) ? "-" : "+"}`)
                    .join()}
                >
                  {value.board.columns.map((view) => {
                    const plan = view.quickAdd;
                    const draft = quickAdd.draftOf(view.column.id);
                    return (
                    <BoardColumn
                    priorities={priorityList}
                    {...(filters.active.length === 0 ? {} : { onResetFilters: resetFilters })}
                      key={view.column.id}
                      view={view}
                      collapsed={collapsed.includes(view.column.id)}
                      onToggleCollapsed={() => toggleCollapsed(view.column.id)}
                      columnName={columnName}
                      appearances={appearances}
                      summaries={value.summaries}
                      highlighted={highlighted}
                      seedTagIds={seedTagsOf(view.column)}
                      lookup={lookup}
                      entries={columnMenu(view)}
                      onEditRule={() => setRuleForm({ pool: view.column })}
                      onAdd={() => {
                        if (draft.open) closeQuickAdd(view.column.id);
                        else if (plan === null) setCreateIn(formDraftOf(view.column));
                        else quickAdd.open(view.column.id);
                      }}
                      // Eine offene Eingabe bleibt stehen, auch wenn die Regel inzwischen keine mehr zulässt.
                      {...(plan === null && !draft.open ? {} : {
                        quickAdd: {
                          open: draft.open,
                          content: (
                            <QuickAdd
                              columnName={view.column.name}
                              plan={plan}
                              draft={draft}
                              onChange={(patch) => quickAdd.change(view.column.id, patch)}
                              onSubmit={(values) => void quickAdd.submit(view.column.id, values)}
                              onOpenForm={(values) => setCreateIn({ ...formDraftOf(view.column), ...values, title: draft.title, fromQuickAdd: view.column.id })}
                              onClose={() => closeQuickAdd(view.column.id)}
                              onOpenTodo={(todoId) => navigate("todo", todoId)}
                              takeFocusRequest={() => quickAdd.takeFocusRequest(view.column.id)}
                            />
                          ),
                        },
                      })}
                      onOpenTodo={(todo) => navigate("todo", todo.id)}
                      onEditTodo={setEditingTodo}
                      onToggleDone={toggleDone}
                      onToggleTimer={(todo) => timer.toggle(todo.id, todo.title)}
                      onHighlight={(todo, columns) => {
                        const next = highlighted === todo.id ? null : todo.id;
                        setHighlighted(next);
                        setAnnouncement(
                          next === null
                            ? text.highlightCleared
                            : /*
                                 Jeder Name einzeln behandelt (O-AT): `join` auf
                                 einer Reihe fremden Textes ergibt gewöhnlichen
                                 Text — die Herkunft fällt dabei ab, und mit ihr
                                 die Pflicht. Der Satz wird angesagt; ein
                                 Richtungszeichen in einem Regelnamen drehte
                                 ihn um.
                               */
                              text.standsInColumns(quotedName(todo.title), columns.length + 1, [view.column.name, ...columns].map(quotedName).join(", ")),
                        );
                      }}
                      isTimerRunning={(todo) => timer.isRunningFor(todo.id)}
                      isReactivated={(todo) => timer.reactivated.has(todo.id)}
                      today={today}
                      statusName={(todo) => structure.statusName(todo.statusId)}
                      drag={drag === null ? null : { todoId: drag.todo.id, fromColumnId: drag.fromColumnId, overId: drag.overId }}
                      canMove={dropColumns.some((candidate) => candidate.id !== view.column.id)}
                      onDragStart={startDrag}
                      onDragEnd={finishDrag}
                      onDragOver={dragOver}
                      onDropOn={dropOn}
                      onMove={(todo, columnId) => setMoving({ todo, fromColumnId: columnId })}
                    />
                    );
                  })}
                </BoardStage>
              </ScreenFrame>
            </>
          );
        }}
      </AsyncBoundary>

      <BoardSetupDialog
        open={setupOpen}
        boardState={data.state.status}
        onRetry={data.reload}
        columns={data.state.status === "ready" ? data.state.value.board.columns : []}
        pools={pools}
        lookup={lookup}
        onClose={() => setSetupOpen(false)}
        onCreate={() => {
          setSetupOpen(false);
          setRuleForm({});
        }}
        onEdit={(pool) => {
          setSetupOpen(false);
          setRuleForm({ pool });
        }}
        onRename={(pool) => {
          setSetupOpen(false);
          setRenaming(pool);
        }}
        /*
          **Beide** Knöpfe schließen den Dialog, und zwar **vor** der Meldung
          (W-6 aus R-2a).

          Ein offener `FormDialog` trägt `aria-modal="true"` und eine
          Tabulatorschleife; ein Toast liegt außerhalb davon. Ein Knopf, der
          den Dialog offen ließe, legte seinen Rückweg damit an eine Stelle,
          die für Tastatur und Vorlesehilfe nicht vorhanden ist — und seit
          E-059 ist der Rückweg der einzige Schutz vor dieser Handlung. Zwei
          Nachbarknöpfe mit zwei Verhalten lehren außerdem, daß eines davon
          keine Bedeutung hat.

          Die Reihenfolge stimmt von selbst: `setPlacement` zeigt die Meldung
          erst, wenn der `PATCH` geantwortet hat — der Dialog ist dann längst
          zu, und der Fokus steht wieder auf dem Knopf, der ihn geöffnet hat.

          Vorgeschichte: `docs/decisions/board.md`.
        */
        onAdopt={(pool) => {
          setSetupOpen(false);
          setPlacement(pool, "both");
        }}
        onRemove={(pool) => {
          setSetupOpen(false);
          setPlacement(pool, "pool");
        }}
      />

      <MoveCardDialog
        todo={moving?.todo ?? null}
        columns={dropColumns}
        originId={moving?.fromColumnId ?? null}
        alsoIn={new Set(data.state.status === "ready" && moving !== null
          ? (data.state.value.board.appearances.find((entry) => entry.todoId === moving.todo.id)?.columnIds ?? [])
          : [])}
        onMove={moveCard}
        onClose={() => setMoving(null)}
      />

      <PoolFormDialog
        open={ruleForm !== null}
        {...(ruleForm?.pool === undefined ? {} : { pool: ruleForm.pool })}
        {...(ruleForm?.section === undefined ? {} : { initialSection: ruleForm.section })}
        defaultPlacement="board"
        onClose={() => setRuleForm(null)}
      />

      {/*
        Umbenennen (O-A). Die Liste für die Vorabprüfung sind **alle** Regeln
        und nicht die Spalten dieses Boards: `ux_pool_name` ist eindeutig über
        die ganze Tabelle, also kollidiert eine Spalte auch mit einem Pool, der
        hier gar nicht steht. `rules` liegt in der Struktur; ist sie noch nicht
        geladen, sagt `existingKnown` das, statt einen Bestand zu behaupten.
      */}
      <PoolRenameDialog
        open={renaming !== null}
        pool={renaming}
        existing={allRules}
        existingKnown={structure.state.status === "ready"}
        onClose={() => setRenaming(null)}
      />

      {/*
        Die Vorbelegung haengt an `createIn` und nicht am Rendern: Ein bei
        jedem Durchlauf neu gebautes Feld waere eine neue Kennung, und der
        Ruecksetz-Effekt im Dialog liefe mit — mitten im Tippen.
      */}
      <TodoFormDialog
        open={createIn !== null}
        presetTitle={createIn?.title ?? ""}
        presetTagIds={createIn?.tagIds ?? NO_TAGS}
        {...(createIn === null || createIn.statusId === null ? {} : { presetStatusId: createIn.statusId })}
        onSaved={() => {
          // Der Titel ist verbraucht; die Schnelleingabe bietet ihn nicht noch einmal an.
          if (createIn?.fromQuickAdd != null) quickAdd.change(createIn.fromQuickAdd, { title: "", error: null, result: null });
        }}
        onClose={() => setCreateIn(null)}
      />

      {editingTodo === null ? null : (
        <TodoFormDialog open todo={editingTodo} onClose={() => setEditingTodo(null)} />
      )}
    </section>
  );
}

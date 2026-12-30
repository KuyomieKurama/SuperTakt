import { useEffect, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import type { ChecklistProgress as Progress } from "@takt/domain";
import type { CalendarDay, ForeignText, PriorityColor, Todo } from "../../api/types";
import { cx } from "../../lib/cx";
import { doneFlagState, labels } from "../../lib/labels";
import { boardTexts } from "./texts";
import { DeadlineFlag } from "../../shared/ui/DeadlineFlag";
import type { ExportSummary } from "../../shared/ui/ExportStatus";
import { ExportSummaryStrip } from "../../shared/ui/ExportSummaryStrip";
import { Icon } from "../../shared/ui/Icon";
import { Menu, type MenuEntry } from "../../shared/ui/Menu";
import { IconButton } from "../../shared/ui/Primitives";
import { ChecklistProgress, hasChecklistProgress } from "../todos/ChecklistProgress";
import { TodoTagsCell } from "../todos/TodoTagsCell";
import { foreignText, quotedName } from "../../lib/foreign";
import { Foreign } from "../../shared/ui/Foreign";

/**
 * Kanban-Board — A-5.1, A-5.3 bis A-5.6, E-054.
 *
 * ## Ziehen — nur dort, wo der Benutzer es eingestellt hat (REQ-038)
 *
 * Bis E-054 war eine Spalte ein Statuswert, und Ziehen setzte diesen Wert. Seit
 * E-054 ist eine Spalte eine **Regel**; eine Regel lässt sich nicht durch
 * Verschieben umkehren, ohne dass jemand sagt, was dabei geschehen soll. REQ-038
 * (Weg 2) gibt diese Antwort dem Benutzer: Jede Spalte kann eine **Ablage-Aktion**
 * tragen (Status setzen, Tags hinzufügen/entfernen, Erledigt). Nur Spalten mit
 * Aktion sind Ablageziele; Takt setzt von sich aus nichts.
 *
 * Diese Datei zeichnet nur: Sie hält keinen Ziehzustand und rechnet keine Regel
 * nach. Was beim Ablegen geschieht, entscheidet der Dienst (`POST /todos/{id}/drop`);
 * `BoardScreen` hält den Zustand. Die Tastaturalternative (SC 2.5.7) ist das
 * Kartenmenü „Verschieben nach …“.
 *
 * Der **Status** bleibt als Eigenschaft am Todo. Er steht auf der Karte, damit
 * niemand ihn auf dem Board sucht, und geändert wird er dort, wo er hingehört:
 * in der Detailansicht (S-03) und in der Liste (S-02).
 *
 * ## Eine Karte kann in mehreren Spalten stehen
 *
 * Bei Status war das unmöglich, bei Regeln ist es der Normalfall: Zwei
 * zutreffende Regeln treffen beide zu. Wer eine Karte zweimal sieht und nicht
 * weiß warum, hält es für einen Fehler — deshalb trägt jedes Vorkommen ein
 * Etikett, das die anderen Spalten **beim Namen nennt** und sie auf Wunsch
 * hervorhebt.
 *
 * Der Exportstreifen der Karte steht nicht hier, sondern in
 * `shared/ui/ExportSummaryStrip.tsx`: Er hat zwei Leser außerhalb des Boards.
 *
 * Vorgeschichte: `docs/decisions/board.md`.
 */

/**
 * Zeigt die Karte ihren Status? (REQ-045, F1)
 *
 * Nein nur dann, wenn die Spalte nach **genau einem** Status filtert **und** ihr Name dem
 * Statusnamen der Karte entspricht (getrimmt, ohne Groß-/Kleinschreibung): Dann sagt die
 * Spaltenzugehörigkeit dasselbe. In jedem anderen Fall — kein Statusfilter, mehrere Status,
 * abweichender Name — bleibt der Status als Chip in der Metazeile erkennbar. Eine reine
 * Anzeigefunktion: Sie liest nur Werte, die `BoardColumn` ohnehin hat.
 */
export function cardShowsStatus(
  columnStatusCount: number,
  columnName: string,
  statusName: string,
): boolean {
  if (columnStatusCount !== 1) return true;
  return columnName.trim().toLowerCase() !== statusName.trim().toLowerCase();
}

export interface KanbanTagRef {
  readonly label: ForeignText;
  readonly path?: readonly ForeignText[];
  /** Paletten-Schlüssel (REQ-039); die Karte zeigt ihn als Punkt am Zähler. */
  readonly color?: PriorityColor | null;
}

/**
 * Dieselbe Karte in mehreren Spalten (E-054) — aus Sicht **eines** Vorkommens.
 *
 * `otherColumns` sind die übrigen Spalten, in denen dieselbe Karte steht, ohne
 * die eigene. Die Liste kommt aus `GET /board` (`appearances`) und wird nicht
 * aus den geladenen Seiten zusammengezählt: Eine Karte kann in Spalte A auf
 * Seite 1 und in Spalte B auf Seite 2 stehen, und eine Auskunft, die nur die
 * geladene Seite kennt, behauptete dann, sie stünde nur einmal da.
 */
export interface KanbanAppearance {
  /**
   * **Fremder Text, Glied für Glied** (O-AT, T-133): Es sind die Namen von
   * Regeln, und sie stehen auf der Karte. Ein `readonly string[]` machte die
   * Behandlung an der Anzeigestelle freiwillig, und `scripts/proof-foreign.mjs`
   * könnte sie nicht einfordern. Die Marke sitzt am Element und nicht an der
   * Reihe; der Nachweis liest sie dort (`declaresForeign`).
   */
  readonly otherColumns: readonly ForeignText[];
}

export interface KanbanCardData {
  readonly id: string;
  readonly title: ForeignText;
  readonly callNumber: ForeignText | null;
  readonly tags: readonly KanbanTagRef[];
  readonly tagCount?: number;
  /** The todo's priority; `weight` decides the arrow (only a positive weight points up). */
  readonly priority?: {
    readonly name: ForeignText;
    readonly weight: number;
    /** Palettenschlüssel (REQ-038, P3); die Farbe selbst steht in `--prio-*`. */
    readonly color?: PriorityColor;
  };
  /** Bereits formatierte Gesamtdauer, zum Beispiel "4:15 h". */
  readonly trackedDisplay: string;
  /** Unformatted duration; only a positive duration is shown on the card. */
  readonly trackedSeconds?: number;
  readonly exportSummary: ExportSummary;
  /** No-evidence todos do not show time or export state on the board. */
  readonly noEvidence?: boolean;
  /** Checked and all checklist items (A-2.7). */
  readonly checklistProgress?: Progress;
  readonly timerRunning: boolean;
  /**
   * Der Status des Todos (A-5.4) — eine Eigenschaft, **keine** Spalte mehr
   * (E-054). Er steht auf der Karte, weil er sonst auf dem Board nirgends
   * mehr vorkäme und man ihn für abgeschafft hielte.
   */
  readonly statusName: ForeignText;
  /**
   * Erledigt-Kennzeichen des Todos (A-2.4).
   *
   * Es haengt an keiner Spalte — aber eine Spalte darf seit E-055 danach
   * **fragen**. Steht die Erledigt-Bedingung einer Regel neutral, sagt das
   * Kennzeichen nichts ueber die Zugehoerigkeit und nur etwas ueber die
   * Sichtbarkeit; sagt sie etwas, entscheidet es die Zugehoerigkeit mit.
   */
  readonly done: boolean;
  /**
   * "Erledigt" wurde von der Anwendung selbst aufgehoben, weil jemand den
   * Timer gestartet hat (A-2.5). Der Zustand bleibt sichtbar, bis der Benutzer
   * das Kennzeichen selbst wieder setzt — sonst wirkt der Wechsel unerklaert.
   */
  readonly reactivated?: boolean;
  /**
   * Die **Frist** des Todos (A-19.4). `null` heißt: keine — dann steht auf der
   * Karte dazu **nichts** (A-19.5).
   *
   * Eine Karte ist das Todo, ohne es zu öffnen; das ist der Fall, den A-19.4
   * meint. A-5.5 macht die Karte zur Arbeitsfläche, und eine Frist, die man auf
   * dem Board nicht sieht, wird auf dem Board nicht eingehalten.
   */
  readonly dueDate: CalendarDay | null;
  readonly recurrence?: Todo["recurrence"];
  /** Gesetzt, wenn diese Karte in mehr als einer Spalte steht. */
  readonly appearance?: KanbanAppearance;
}

export interface KanbanCardProps {
  readonly card: KanbanCardData;
  readonly entries: readonly MenuEntry[];
  readonly onOpen: () => void;
  readonly onToggleTimer: () => void;
  /**
   * Hebt alle Vorkommen derselben Karte hervor. Nur belegt, wenn die Karte
   * mehrfach vorkommt; ohne Mehrfachvorkommen gibt es nichts zu verbinden.
   */
  readonly onHighlight?: () => void;
  /** Dieses Vorkommen gehoert zur gerade hervorgehobenen Karte. */
  readonly highlighted?: boolean;
  /**
   * Heute, im Tagesbegriff aus E-025 — **einer je Ansicht** und nicht einer je
   * Karte. So wechseln alle Karten des Boards um Mitternacht im selben
   * Augenblick, und es läuft ein Zeitgeber statt einem je Spalte.
   */
  readonly today: CalendarDay;
  /**
   * Der Status steht als Chip in der Metazeile (REQ-045, F1). Vorgabe `true`: Wer nichts sagt,
   * bekommt die Karte wie bisher mit Status. `BoardColumn` schaltet ihn nur ab, wenn die
   * Spalte ihn schon nennt (`cardShowsStatus`).
   */
  readonly showStatus?: boolean;
  /** Die Karte lässt sich ziehen (es gibt mindestens eine andere Spalte mit Ablage-Aktion). */
  readonly draggable?: boolean;
  readonly dragging?: boolean;
  readonly onDragStart?: () => void;
  readonly onDragEnd?: (event: DragEvent<HTMLElement>) => void;
}

/** No drag starts on the card's controls. The title is the exception: a click opens the todo, a drag moves the card (REQ-065). */
const INTERACTIVE = "button:not(.kcard__open), a, summary, input, select, textarea, [role='button']";

/**
 * Transparent 1x1 drag image: the board draws its own preview (`BoardStage`), because the browser's image cannot be
 * kept inside the window. WebKitGTK cancels the drag when the image is empty, so it is loaded before the first drag.
 * Unit tests import this file without a DOM, where `Image` does not exist.
 */
const invisibleDragImage = typeof Image === "undefined" ? null : new Image();
if (invisibleDragImage !== null) {
  invisibleDragImage.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
}

export function KanbanCard({
  card,
  entries,
  onOpen,
  onToggleTimer,
  onHighlight,
  highlighted = false,
  today,
  showStatus = true,
  draggable = false,
  dragging = false,
  onDragStart,
  onDragEnd,
}: KanbanCardProps) {
  const [tagsOpen, setTagsOpen] = useState(false);
  const pressedOnControl = useRef(false);
  const text = boardTexts();
  const cardFlagState = doneFlagState(card.done, card.reactivated === true);
  const others = card.appearance?.otherColumns ?? [];
  const hasExportSummary = Object.values(card.exportSummary).some((count) => count > 0);
  /* Export-Streifen und Zeit entfallen bei `noEvidence` wie bisher; die Fußzeile selbst steht
     immer da, weil der Start-/Stopp-Knopf immer da ist (REQ-045). */
  const showExport = card.noEvidence !== true && hasExportSummary;
  const showTracked = card.noEvidence !== true && (card.trackedSeconds ?? 0) > 0;

  return (
    <article
      className={cx(
        "kcard",
        card.timerRunning && "kcard--running",
        card.done && "kcard--done",
        card.reactivated === true && "kcard--reactivated",
        highlighted && "kcard--linked",
        dragging && "kcard--dragging",
      )}
      data-card-id={card.id}
      {...(card.priority?.color === undefined ? {} : { "data-priority-color": card.priority.color })}
      {...(draggable
        ? {
            draggable: true,
            onMouseDown: (event: ReactMouseEvent) => {
              pressedOnControl.current =
                event.target instanceof Element && event.target.closest(INTERACTIVE) !== null;
            },
            onDragStart: (event: DragEvent<HTMLElement>) => {
              if (pressedOnControl.current || event.target !== event.currentTarget) {
                event.preventDefault();
                return;
              }
              event.dataTransfer.effectAllowed = "move";
              // Firefox beginnt ohne Nutzdaten kein Ziehen. Die Kennung wird nirgends gelesen.
              event.dataTransfer.setData("text/plain", card.id);
              if (invisibleDragImage !== null) event.dataTransfer.setDragImage(invisibleDragImage, 0, 0);
              onDragStart?.();
            },
            onDragEnd: (event: DragEvent<HTMLElement>) => onDragEnd?.(event),
          }
        : {})}
    >
      <div className="kcard__main">
        {/* Kopfzeile: Nummer links, Menü rechts. Sie steht auch ohne Nummer da, damit der Titel auf
            allen Karten gleich hoch beginnt und das Menü immer an derselben Stelle sitzt (REQ-045, F7). */}
        <div className="kcard__head">
          {card.callNumber !== null ? (
            <span className="kcard__call mono">
              <Foreign value={card.callNumber} />
            </span>
          ) : null}
          <Menu
            trigger={<Icon name="more-horizontal" size={16} />}
            triggerLabel={text.cardActions(foreignText(card.title))}
            triggerClassName="kcard__menu"
            align="end"
            entries={entries}
          />
        </div>

        <h4 className="kcard__title">
          <button
            type="button"
            className="kcard__open"
            title={foreignText(card.title)}
            onClick={onOpen}
          >
            <Foreign value={card.title} />
          </button>
        </h4>

        <div className="kcard__tags">
          {cardFlagState === "open" ? (
            <span className="visually-hidden">{labels().doneFlag[cardFlagState]}</span>
          ) : (
            <span className={cx("kcard__flag", `kcard__flag--${cardFlagState}`)}>
              <Icon name={card.done ? "check" : "rotate-ccw"} size={12} />
              {labels().doneFlag[cardFlagState]}
            </span>
          )}
          {/* Der Name steht bei **jeder** Priorität an der Karte: Der Balken links ist Zierde,
              Farbe nie das einzige Merkmal (REQ-038 P3, SC 1.4.1). Der Punkt trägt die Farbe, der
              Pfeil bleibt bei Gewicht > 0. */}
          {card.priority !== undefined ? (
            <span className={cx("kcard__priority", card.priority.weight <= 0 && "kcard__priority--plain")}>
              <span className="kcard__prio-dot" aria-hidden />
              {card.priority.weight > 0 ? <Icon name="arrow-up" size={12} /> : null}
              <Foreign value={card.priority.name} />
            </span>
          ) : null}
          {/*
            Die Frist darf fehlen: Ein Todo ohne Frist hat keinen dieser Zustände (A-19.5).
          */}
          <DeadlineFlag
            dueDate={card.dueDate}
            today={today}
            done={card.done}
            recurrence={card.recurrence}
            className="kcard__deadline"
          />
          {/* Der Status, sichtbar und nicht anklickbar: geändert wird er in S-02 und S-03. Er steht nur
              dort, wo die Spalte ihn nicht schon nennt (REQ-045, F1). */}
          {showStatus ? (
            <span className="kcard__status">
              <span className="visually-hidden">{text.status}: </span>
              <Icon name="square" size={10} />
              <Foreign className="kcard__status-value" value={card.statusName} />
            </span>
          ) : null}
          <TodoTagsCell count={card.tagCount ?? card.tags.length} tags={card.tags.map(tag => ({ name: tag.label, path: tag.path ?? [], color: tag.color ?? null }))} open={tagsOpen} onOpenChange={setTagsOpen} />
        </div>

        {others.length > 0 ? (
          <button
            type="button"
            className={cx("kcard__also", highlighted && "kcard__also--on")}
            aria-pressed={highlighted}
            onClick={onHighlight}
            title={text.alsoInTitle(others.map(foreignText).join(", "))}
            aria-label={text.alsoInTitle(others.map(foreignText).join(", "))}
          >
            <Icon name="copy" size={12} />
            <span>{text.alsoIn(others.map(foreignText))}</span>
          </button>
        ) : null}

        <div className={cx("kcard__foot", hasChecklistProgress(card.checklistProgress) && "kcard__foot--with-progress")}>
          {showExport ? <ExportSummaryStrip summary={card.exportSummary} hints /> : null}
          <ChecklistProgress progress={card.checklistProgress} />
          <div className="kcard__actions">
            {showTracked ? (
              <span className="kcard__tracked tabular">
                <Icon name="clock" size={13} />
                {card.trackedDisplay}
              </span>
            ) : null}
            <IconButton
              /* A-5.6 bleibt: Der Timer laesst sich weiterhin von der Karte aus
                 starten. E-030, Befund C-17: Der Timer wird gestartet, nicht der
                 Bereich. */
              className="kcard__timer"
              label={
                card.timerRunning
                  ? text.stopTimer(quotedName(card.title))
                  : text.startTimer(quotedName(card.title))
              }
              icon={card.timerRunning ? "square" : "play"}
              size="sm"
              variant={card.timerRunning ? "danger" : "secondary"}
              onClick={onToggleTimer}
            />
          </div>
        </div>
      </div>
    </article>
  );
}

export interface KanbanColumnProps {
  readonly title: ForeignText;
  /** Geladene Karten dieser Spalte. */
  readonly count: number;
  /**
   * Alle Mitglieder der Spalte, auch die noch nicht geladenen. Steht die Zahl
   * nicht im Kopf, sieht eine geblaetterte Spalte aus wie eine kurze.
   */
  readonly total?: number;
  /**
   * Wie viele der geladenen Todos erledigt sind. Ob das etwas ueber die Spalte
   * aussagt, haengt an ihrer Regel: Nur wenn deren Erledigt-Bedingung etwas
   * sagt, ist Fertigsein hier eine Bedingung und nicht bloss eine Eigenschaft
   * der Karten (E-055).
   */
  readonly doneCount?: number;
  /** Die Regel in Worten: warum diese Karten hier stehen (E-054). */
  readonly rule?: ReactNode;
  readonly entries: readonly MenuEntry[];
  readonly onAdd?: () => void;
  /** Schnelleingabe unter dem Kopf (A-27.16). `undefined`: das Pluszeichen öffnet das Formular. */
  readonly quickAdd?: { readonly open: boolean; readonly content: ReactNode };
  /** Beschriftung des Pluszeichens, falls "Todo in X anlegen" nicht passt. */
  readonly addLabel?: string;
  readonly children: ReactNode;
  /** Ablage-Aktion in Worten (REQ-038); fehlt sie, steht in der Spalte dazu nichts. */
  readonly dropSummary?: string;
  /** Ziehzustand dieser Spalte; ohne Ziehen `undefined`. */
  readonly drop?: ColumnDropState;
  /** Kennung der Spalte, für den Fokus nach dem Verschieben. */
  readonly columnId?: string;
  /** Eingeklappt bleibt ein Streifen mit Name und Anzahl; Ablageziel ist er weiterhin (A-27.16). */
  readonly collapsed?: boolean;
  readonly onToggleCollapsed?: () => void;
  /**
   * Farbe des Statuspunkts im Kopf (REQ-045, F2): neutral, „nur Erledigte“ (`done`) oder
   * „die Regel trifft nichts“ (`warning`). Der Punkt ist Zierde (`aria-hidden`); die Aussage steht
   * als Text im Zähler, in der Warnzeile und auf den Karten.
   */
  readonly tone?: "neutral" | "done" | "warning";
}

/**
 * Wie eine Spalte während des Ziehens dasteht. Vier Zustände, unterschieden in Text,
 * Symbol **und** Linienform — nie nur in der Farbe (SC 1.4.1).
 */
export interface ColumnDropState {
  readonly kind: "target" | "none" | "origin";
  /** Der Zeiger mit der Karte steht gerade über dieser Spalte. */
  readonly over: boolean;
  readonly onEnter: () => void;
  readonly onLeave: () => void;
  readonly onDrop: () => void;
}

export function KanbanColumn({
  title,
  count,
  total,
  doneCount = 0,
  rule,
  entries,
  onAdd,
  quickAdd,
  addLabel,
  children,
  dropSummary,
  drop,
  columnId,
  collapsed = false,
  onToggleCollapsed,
  tone = "neutral",
}: KanbanColumnProps) {
  const toggleButton = useRef<HTMLButtonElement>(null);
  const focusToggle = useRef(false);
  // Ein- und Ausklappen tauscht den Knopf aus; der Fokus geht auf seinen Nachfolger.
  useEffect(() => {
    if (!focusToggle.current) return;
    focusToggle.current = false;
    toggleButton.current?.focus({ preventScroll: true });
  }, [collapsed]);
  const toggleCollapsed = () => {
    focusToggle.current = true;
    onToggleCollapsed?.();
  };
  const text = boardTexts();
  const full = total ?? count;
  const partial = full > count;
  const accessibleName = [
    text.columnName(foreignText(title)),
    partial ? text.cardsLoaded(count, full) : text.cardsTotal(full),
    doneCount === 0 ? null : text.ofWhichDone(doneCount),
  ]
    .filter((part): part is string => part !== null)
    .join(", ");

  return (
    <section
      className={cx(
        "kcolumn",
        collapsed && "kcolumn--collapsed",
        drop?.kind === "target" && "kcolumn--drop-ok",
        drop?.kind === "target" && drop.over && "kcolumn--drop-over",
        drop?.kind === "none" && "kcolumn--drop-no",
        drop?.kind === "origin" && "kcolumn--drop-origin",
      )}
      aria-label={accessibleName}
      {...(columnId === undefined ? {} : { "data-column-id": columnId })}
      {...(drop === undefined
        ? {}
        : {
            onDragEnter: (event: DragEvent<HTMLElement>) => {
              // Läuft die Spalte beim Mitscrollen unter den Zeiger, kommt `dragover` erst später. Ohne diese
              // Zusage ginge ein Loslassen dazwischen verloren.
              if (drop.kind !== "target") return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            },
            onDragOver: (event: DragEvent<HTMLElement>) => {
              if (drop.kind === "origin") return;
              // Nur über Ablageziele ist Loslassen erlaubt (`preventDefault`); sonst zeigt der Zeiger „nein“.
              if (drop.kind === "target") event.preventDefault();
              event.dataTransfer.dropEffect = drop.kind === "target" ? "move" : "none";
              if (!drop.over) drop.onEnter();
            },
            onDragLeave: (event: DragEvent<HTMLElement>) => {
              if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
              drop.onLeave();
            },
            onDrop: (event: DragEvent<HTMLElement>) => {
              event.preventDefault();
              drop.onDrop();
            },
          })}
    >
      {collapsed ? (
        <button ref={toggleButton} type="button" className="kcolumn__strip" aria-expanded={false}
          aria-label={text.expandColumn(foreignText(title), text.cardsTotal(full))} title={foreignText(title)}
          onClick={toggleCollapsed}>
          <Icon name={drop?.kind === "target" ? "arrow-down" : drop?.kind === "none" ? "slash-circle" : "chevron-right"} size={16} />
          <span className="kcolumn__count">{full}</span>
          <Foreign className="kcolumn__strip-name" value={title} />
        </button>
      ) : (
        <>
          <header className="kcolumn__head">
            <div className="kcolumn__heading">
              <span className={cx("kcolumn__dot", tone !== "neutral" && `kcolumn__dot--${tone}`)} aria-hidden />
              <h3 className="kcolumn__title">
                <Foreign value={title} />
              </h3>
              {doneCount > 0 ? (
                <p className="kcolumn__done-count" aria-hidden>
                  <Icon name="check" size={11} />
                  {text.doneCount(doneCount)}
                </p>
              ) : null}
            </div>
            <span className="kcolumn__count" aria-hidden>
              {partial ? `${String(count)}/${String(full)}` : full}
            </span>
            {onToggleCollapsed === undefined ? null : (
              <button ref={toggleButton} type="button" className="kcolumn__toggle" aria-expanded
                aria-label={text.collapseColumn(foreignText(title))} title={text.collapseColumn(foreignText(title))}
                onClick={toggleCollapsed}>
                <Icon name="chevron-left" size={16} />
              </button>
            )}
            {onAdd !== undefined ? (
              <IconButton
                label={addLabel ?? text.addInTitle(foreignText(title))}
                className="kcolumn__add"
                icon="plus"
                size="sm"
                {...(quickAdd === undefined ? {} : { "aria-expanded": quickAdd.open })}
                onClick={onAdd}
              />
            ) : null}
            <Menu
              trigger={<Icon name="more-horizontal" size={16} />}
              triggerLabel={text.manageColumn(foreignText(title))}
              triggerClassName="kcolumn__menu"
              align="end"
              entries={entries}
            />
          </header>
          {drop === undefined ? null : (
            <div className="kcolumn__drop" aria-hidden>
              <Icon
                name={drop.kind === "target" ? "arrow-down" : drop.kind === "none" ? "slash-circle" : "inbox"}
                size={14}
              />
              <span>
                {drop.kind === "target"
                  ? drop.over
                    ? text.dropRelease
                    : text.dropHere
                  : drop.kind === "none"
                    ? text.dropNone
                    : text.dropOrigin}
              </span>
              {/* Was beim Ablegen geschieht, steht nur während des Ziehens da (REQ-045) — dauerhaft
                  steht es im Regelformular und im Dialog „Verschieben nach …“. */}
              {drop.kind === "target" && dropSummary !== undefined ? (
                <span className="kcolumn__drop-what">{dropSummary}</span>
              ) : null}
            </div>
          )}
          {/* Die Regel steht nur im Fehlerfall da (REQ-045, F3): ohne Bedingung, leerer Ordner. */}
          {rule === undefined ? null : <div className="kcolumn__rule">{rule}</div>}
          {quickAdd?.open === true ? quickAdd.content : null}
          <div className="kcolumn__body">{children}</div>
        </>
      )}
    </section>
  );
}

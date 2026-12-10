import { useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import type { CalendarDay, ForeignText, PriorityColor } from "../../api/types";
import { cx } from "../../lib/cx";
import { doneFlagState, labels } from "../../lib/labels";
import { boardTexts } from "./texts";
import { DeadlineFlag } from "../../shared/ui/DeadlineFlag";
import type { ExportSummary } from "../../shared/ui/ExportStatus";
import { ExportSummaryStrip } from "../../shared/ui/ExportSummaryStrip";
import { Icon } from "../../shared/ui/Icon";
import { Menu, type MenuEntry } from "../../shared/ui/Menu";
import { IconButton } from "../../shared/ui/Primitives";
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
  /** Die Karte lässt sich ziehen (es gibt mindestens eine andere Spalte mit Ablage-Aktion). */
  readonly draggable?: boolean;
  readonly dragging?: boolean;
  readonly onDragStart?: () => void;
  readonly onDragEnd?: (event: DragEvent<HTMLElement>) => void;
}

/** Bedienelemente in der Karte bleiben Klickflächen: Von dort aus beginnt kein Ziehen. */
const INTERACTIVE = "button, a, summary, input, select, textarea, [role='button']";

export function KanbanCard({
  card,
  entries,
  onOpen,
  onToggleTimer,
  onHighlight,
  highlighted = false,
  today,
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
  const showFoot = card.noEvidence !== true && (hasExportSummary || (card.trackedSeconds ?? 0) > 0);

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
              onDragStart?.();
            },
            onDragEnd: (event: DragEvent<HTMLElement>) => onDragEnd?.(event),
          }
        : {})}
    >
      <div className="kcard__main">
        <h4 className="kcard__title">
          <button type="button" className="kcard__open" onClick={onOpen}>
            <Foreign value={card.title} />
          </button>
        </h4>

        <div className="kcard__tags">
          {card.callNumber !== null ? (
            <span className="kcard__call mono">
              <Foreign value={card.callNumber} />
            </span>
          ) : null}
          {cardFlagState === "open" ? (
            <span className="visually-hidden">{labels().doneFlag[cardFlagState]}</span>
          ) : (
            <span className={cx("kcard__flag", `kcard__flag--${cardFlagState}`)}>
              <Icon name={card.done ? "check" : "rotate-ccw"} size={12} />
              {labels().doneFlag[cardFlagState]}
            </span>
          )}
          {/*
            Die dritte Marke, und sie ist die einzige, die **fehlen** darf: Ein
            Todo ohne Frist hat keinen dieser Zustände (A-19.5). Damit trägt die
            Mehrzahl der Karten weiterhin zwei Marken und nicht drei — die
            Auflage, unter der T-144 die dritte Sorte überhaupt für tragbar
            hält.
          */}
          <DeadlineFlag dueDate={card.dueDate} today={today} className="kcard__deadline" />
          {/* Der Name steht bei **jeder** Priorität an der Karte: Der Streifen links ist Zierde,
              Farbe nie das einzige Merkmal (REQ-038 P3, SC 1.4.1). Der Pfeil bleibt bei Gewicht > 0. */}
          {card.priority !== undefined ? (
            <span className={cx("kcard__priority", card.priority.weight <= 0 && "kcard__priority--plain")}>
              {card.priority.weight > 0 ? <Icon name="arrow-up" size={12} /> : null}
              <Foreign value={card.priority.name} />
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

        {showFoot ? (
          <div className="kcard__foot">
            {hasExportSummary ? <ExportSummaryStrip summary={card.exportSummary} /> : null}
            {(card.trackedSeconds ?? 0) > 0 ? (
              <span className="kcard__tracked tabular">
                <Icon name="clock" size={13} />
                {card.trackedDisplay}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Der Status, sichtbar und nicht anklickbar: Auf dem Board gibt es
            ihn zu sehen, geaendert wird er in S-02 und S-03. Das Kartenmenue
            fuehrt dorthin. */}
        <p className="kcard__status">
          <span className="kcard__status-label">{text.status}</span>
          <Foreign className="kcard__status-value" value={card.statusName} />
        </p>
      </div>

      <div className="kcard__actions">
        <IconButton
          /* A-5.6 bleibt: Der Timer laesst sich weiterhin von der Karte aus
             starten. E-030, Befund C-17: Der Timer wird gestartet, nicht der
             Bereich. */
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
        <Menu
          trigger={<Icon name="more-horizontal" size={16} />}
          triggerLabel={text.cardActions(foreignText(card.title))}
          triggerClassName="kcard__menu"
          align="end"
          entries={entries}
        />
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
  /** Beschriftung des Pluszeichens, falls "Todo in X anlegen" nicht passt. */
  readonly addLabel?: string;
  readonly children: ReactNode;
  /** Ablage-Aktion in Worten (REQ-038); fehlt sie, steht in der Spalte dazu nichts. */
  readonly dropSummary?: string;
  /** Ziehzustand dieser Spalte; ohne Ziehen `undefined`. */
  readonly drop?: ColumnDropState;
  /** Kennung der Spalte, für den Fokus nach dem Verschieben. */
  readonly columnId?: string;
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
  addLabel,
  children,
  dropSummary,
  drop,
  columnId,
}: KanbanColumnProps) {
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
      <header className="kcolumn__head">
        <div className="kcolumn__heading">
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
        {onAdd !== undefined ? (
          <IconButton
            label={addLabel ?? text.addInTitle(foreignText(title))}
            icon="plus"
            size="sm"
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
        </div>
      )}
      {rule === undefined && dropSummary === undefined ? null : (
        <div className="kcolumn__rule">
          {rule}
          {dropSummary === undefined ? null : (
            <p className="kcolumn__drop-summary">
              <Icon name="drag" size={12} />
              <span>{dropSummary}</span>
            </p>
          )}
        </div>
      )}
      <div className="kcolumn__body">{children}</div>
    </section>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { deleteTimeEntry, listTimeEntries } from "../bookings/api";
import { getTodo, getTodoNote } from "./api";
import { errorMessage, isServiceError } from "../../api/client";
import type { Id, TimeEntry } from "../../api/types";
import { Attachments } from "./Attachments";
import { ChecklistCard } from "./ChecklistCard";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import {
  ExportStatusBadge,
  exportDisplayState,
} from "../../shared/ui/ExportStatus";
import { Icon } from "../../shared/ui/Icon";
import { Menu, type MenuEntry } from "../../shared/ui/Menu";
import { Button, Card, EmptyState } from "../../shared/ui/Primitives";
import { previewOpenEntries } from "../../app/dayGroup";
import { openAttachmentLink } from "../../app/connection";
import { useRefresh } from "../../app/RefreshContext";
import { useStructure } from "../../app/StructureContext";
import { useTimer } from "../timer/TimerContext";
import { useToasts } from "../../app/ToastContext";
import { useAsync } from "../../app/useAsync";
import { useToday } from "../../app/useToday";
import { labels } from "../../lib/labels";
import { currentLocale } from "../../lib/language";
import { bookingTexts } from "../bookings/texts";
import { todoTexts } from "./texts";
import {
  calendarDayOf,
  formatDayLabel,
  formatDuration,
  formatTimeRange,
  plural,
} from "../../lib/format";
import { AsyncBoundary } from "../../shared/ui/AsyncBoundary";
import { ScreenBody } from "../../shared/ui/ScreenBody";
import { ScreenHeader } from "../../shared/ui/ScreenHeader";
import {
  BookingFormDialog,
  BookingHistoryDialog,
  NotBilledDialog,
  ResetExportDialog,
} from "../bookings/BookingDialogs";
import { TodoDetailAside } from "./TodoDetailAside";
import { InfoHint } from "../../shared/ui/InfoHint";
import { TodoDoneSwitch } from "./TodoDoneSwitch";
import { TodoFormDialog } from "./TodoFormDialog";
import { dropHeadingFocus, takeHeadingFocus } from "./nextTodo";
import { TodoNoteCard } from "./TodoNoteCard";
import { groupByDay } from "./todoDayGroups";
import { foreignText } from "../../lib/foreign";
import { Foreign } from "../../shared/ui/Foreign";

/**
 * Takt — S-03, die Todo-Detailansicht.
 *
 * Drei Dinge stehen hier nebeneinander, die sonst nirgends zusammenkommen:
 *
 * 1. **Der Vermerk** (A-7.1, E-016). Er bleibt in Takt und geht nie in den
 *    Export. Das steht als Satz unter dem Feld, nicht nur im Handbuch.
 * 2. **Die Buchungen, nach Kalendertag gruppiert** (E-020, E-025). Neben einer
 *    einzelnen Buchung steht ihre Dauer und **kein** Exportwert — den hat sie
 *    seit E-020 nicht mehr (Befund B-20). Der gerundete Wert gehört der
 *    Tagesgruppe.
 * 3. **Der Exportstatus jeder Buchung** (A-13.5, E-032). Zweiwertig, mit der
 *    dritten Darstellung für „schon einmal exportiert“.
 *
 * Eine Tagesgruppe ohne Leistung wird als solche gekennzeichnet (E-034) —
 * sichtbar hier und nicht erst in der Export-Ansicht, denn hier lässt sich der
 * Text nachtragen.
 */

export interface TodoDetailScreenProps {
  readonly todoId: Id;
}

export function TodoDetailScreen({ todoId }: TodoDetailScreenProps) {
  const structure = useStructure();
  const timer = useTimer();
  const text = todoTexts();
  const toasts = useToasts();
  const { version, bump } = useRefresh();
  /*
    Der heutige Tag für die Frist (E-073 Punkt 2). Auch hier einer je Ansicht:
    Die Detailansicht zeigt genau eine Frist, aber der Haken ist derselbe, und
    zwei Bauarten für dieselbe Sache liefen auseinander.
  */
  const today = useToday();

  const [editOpen, setEditOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimeEntry | undefined>(undefined);
  const [resetEntry, setResetEntry] = useState<TimeEntry | null>(null);
  const [notBilledEntry, setNotBilledEntry] = useState<TimeEntry | null>(null);
  const [historyEntry, setHistoryEntry] = useState<TimeEntry | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TimeEntry | null>(null);

  const detail = useAsync(async () => {
    const [todo, note, entries] = await Promise.all([
      getTodo(todoId),
      getTodoNote(todoId),
      listTimeEntries({ todoId, includeNoExport: true }, { limit: 200 }),
    ]);

    const openIds = entries.items
      .filter((entry) => !todo.todo.noExport && entry.exportStatus === "open")
      .map((entry) => entry.id);

    /*
      Eine Vorschau über alle offenen Buchungen dieses Todos. Sie liefert den
      gerundeten Gesamtwert und — über `skipped` — genau die Kalendertage, die
      ohne Leistung dastehen (E-034).

      **Ihr Fehlschlag darf nicht stumm sein**: Ohne `previewProblem` fehlte
      der gerundete Wert mit dem Satz „Noch nicht exportiert.", und die
      Tagesgruppen ohne Leistung stünden unmarkiert da, als hätte jede eine.

      Vorgeschichte: `docs/decisions/todos.md`.
    */
    const outcome = await previewOpenEntries(openIds);
    const preview = outcome.kind === "ready" ? outcome.preview : null;
    const blockedDays: ReadonlySet<string> = new Set(
      preview?.skipped.map((group) => group.group.day) ?? [],
    );

    return {
      todo,
      note,
      entries: entries.items,
      totalQuarters: preview?.totalQuarters ?? null,
      blockedDays,
      previewProblem: outcome.kind === "failed" ? { message: outcome.message, fromService: outcome.fromService } : null,
    };
  }, [todoId], [version]);


  const heading = useRef<HTMLHeadingElement>(null);
  const shownTodoId = detail.state.status === "ready" ? detail.state.value.todo.todo.id : null;
  useEffect(() => {
    if (shownTodoId !== null && takeHeadingFocus(shownTodoId)) heading.current?.focus();
  }, [shownTodoId]);
  const loadingFailed = detail.state.status === "error";
  useEffect(() => {
    if (loadingFailed) dropHeadingFocus();
  }, [loadingFailed]);

  const removeEntry = useCallback(() => {
    const entry = pendingDelete;
    if (entry === null) return;
    void deleteTimeEntry(entry.id)
      .then(() => {
        setPendingDelete(null);
        bump();
        toasts.success(todoTexts().bookingDeleted, todoTexts().groupChangesToo);
      })
      .catch((cause: unknown) =>
        toasts.failure(todoTexts().bookingDeleteFailed, errorMessage(cause), isServiceError(cause)),
      );
  }, [bump, pendingDelete, toasts]);

  const entryMenu = useCallback(
    (entry: TimeEntry): readonly MenuEntry[] => {
      const locked = entry.exportStatus === "exported";
      /*
       * Warum die Buchung gesperrt ist, entscheidet der **Anzeigezustand**
       * (E-050): Eine ausgebuchte Buchung ist ebenso gesperrt wie eine
       * exportierte, aber sie wurde nie exportiert. Stuende in der Begruendung
       * trotzdem „bereits exportiert", waere das die Luege, die E-047
       * beseitigen sollte.
       */
      const notBilled = exportDisplayState(entry.exportStatus, entry.exportCount) === "not_billed";
      const booking = bookingTexts();
      const words = todoTexts();
      const lockReason = notBilled ? booking.lockedNotBilled : booking.lockedExported;
      return [
        {
          id: "edit",
          label: booking.edit,
          icon: "pencil",
          disabled: locked,
          ...(locked ? { disabledReason: lockReason } : {}),
          onSelect: () => {
            setEditingEntry(entry);
            setBookingOpen(true);
          },
        },
        // R-10, Befund C-01. Steht **vor** dem Zurücksetzen: Was mit dieser
        // Zeit schon geschehen ist, ist die Frage, die davor steht.
        {
          id: "history",
          label: booking.historyTitle,
          icon: "clock",
          onSelect: () => setHistoryEntry(entry),
        },
        {
          id: "reset",
          label: booking.resetExportStatus,
          icon: "rotate-ccw",
          disabled: !locked,
          ...(locked ? {} : { disabledReason: booking.alreadyOpen }),
          onSelect: () => setResetEntry(entry),
        },
        // E-047 — der Gegenweg zum Export, ohne dass eine Datei entsteht.
        // A-26.3 (E-133 point 5): a NoExport booking never offers "not billed" — hidden, not
        // only disabled, because the service refuses it anyway (`time_entry_no_export`).
        ...(entry.todoNoExport
          ? []
          : ([
            {
              id: "not-billed",
              label: booking.notBilled,
              // Nicht der Haken (E-050): Der traegt seit jeher „Exportiert", und
              // exportiert wird diese Zeit gerade nicht. Der durchgestrichene
              // Kreis ist dasselbe Zeichen, das die Buchung danach in der Liste
              // traegt — Vorgang und Ergebnis sehen gleich aus.
              icon: "slash-circle",
              disabled: locked,
              ...(locked
                ? {
                    disabledReason: notBilled ? booking.alreadyNotBilled : booking.alreadyExported,
                  }
                : {}),
              onSelect: () => setNotBilledEntry(entry),
            },
          ] satisfies MenuEntry[])),
        { kind: "separator", id: "sep" },
        {
          id: "delete",
          label: words.delete,
          icon: "trash",
          tone: "danger",
          disabled: locked,
          ...(locked
            ? {
                disabledReason: notBilled ? words.writtenOffNotDeleted : words.billedNotDeleted,
              }
            : {}),
          onSelect: () => setPendingDelete(entry),
        },
      ];
    },
    [],
  );

  return (
    <section className="screen">
      {/*
        Ein Laufbereich, Name: der Titel des Todos (T-322 4.3). Fest ist der
        Kopf mit „Timer starten" und „Bearbeiten"; bei langer Buchungshistorie waren sie
        bisher weggescrollt. Die Nebenspalte läuft im selben Bereich: Sie ist
        keine Steuerung, sondern Inhalt desselben Gegenstands, und bei ≤ 68 rem
        fallen die Spalten ohnehin untereinander.

        Diese Ansicht baut ihren Kopf **innerhalb** der Ladehülle — der Titel
        ist das Todo. Im Lade- und Fehlerzustand gibt es hier also keinen festen
        Teil, sondern nur den einen Laufbereich; `fallbackFrame` stellt ihn.
        Einen Namen trägt er dann nicht, weil es noch keinen gibt.
      */}
      <AsyncBoundary
        state={detail.state}
        label={text.todoLoading}
        rows={5}
        onRetry={detail.reload}
        fallbackFrame={(content) => <ScreenBody>{content}</ScreenBody>}
      >
        {(value, refreshing) => {
          const todo = value.todo.todo;
          const running = timer.isRunningFor(todo.id);
          const groups = groupByDay(value.entries, value.blockedDays);

          return (
            <>
              <ScreenHeader
                title={<Foreign value={todo.title} />}
                headingRef={heading}
                lead={
                  todo.callNumber === null
                    ? text.statusEntry(foreignText(structure.statusName(todo.statusId)))
                    : /*
                        Die Call-Nummer geht seit T-129 durch dieselbe
                        Behandlung wie jeder andere fremde Text — obwohl
                        `checkCallNumber` nur `A-Z a-z 0-9 . _ / -` durchlaesst
                        (E-045) und `visibleText` darauf die Identitaet ist.

                        Zwei Gruende, und der zweite wiegt schwerer als der
                        erste: Der Vorrat ist an der *heutigen* Tuer geschlossen,
                        nicht im Bestand (T-124 R4 — was vor T-101 angelegt
                        wurde, hat diese Tuer nie gesehen). Und eine Ausnahme
                        waere eine Stelle, an der die Regel nicht gilt: Sie
                        muesste im Nachweis stehen, gepflegt werden und koennte
                        veralten. Eine Identitaet kostet nichts.
                      */
                      text.callAndStatus(foreignText(todo.callNumber), foreignText(structure.statusName(todo.statusId)))
                }
                refreshing={refreshing}
                actions={
                  <>
                    <Button
                      variant={running ? "secondary" : "primary"}
                      iconStart={running ? "pause" : "play"}
                      onClick={() => timer.toggle(todo.id, todo.title)}
                    >
                      {running ? text.stopTimer : text.startTimer}
                    </Button>
                    <Button variant="secondary" iconStart="pencil" onClick={() => setEditOpen(true)}>
                      {text.edit}
                    </Button>

                  </>
                }
              />

              <ScreenBody label={foreignText(todo.title)}>
                <div className="detail">
                  <div className="detail__main">
                    <TodoDoneSwitch todo={todo} />

                    <ChecklistCard key={todoId} todoId={todoId} />

                    {(value.todo.mails?.length ?? 0) > 0 ? <Card title={text.emailHistory}>
                      {value.todo.mails?.map(mail => <article key={mail.identity} className="todo-mail-entry">
                        <h3><Foreign value={mail.subject} /></h3>
                        <p>{text.mailKind[mail.kind]} · <Foreign value={mail.sender} /> · {mail.receivedAt ? new Date(mail.receivedAt).toLocaleString(currentLocale()) : text.timeUnavailable}</p>
                        {mail.outlookLink ? <Button variant="ghost" onClick={() => {
                          if (!mail.outlookLink) return;
                          void openAttachmentLink(mail.outlookLink).then(result => {
                            if (result.outcome !== "opened") toasts.failure(text.outlookFailed, text.outlookFailedBody);
                          }).catch(() => toasts.failure(text.outlookFailed, text.outlookFailedBody));
                        }}>{text.openInOutlook}</Button> : null}
                        {mail.excerpt ? <p style={{ whiteSpace: 'pre-wrap' }}><Foreign value={mail.excerpt} /></p> : null}
                        {mail.personalNote ? <p style={{ whiteSpace: 'pre-wrap' }}>{text.ownNote}<Foreign value={mail.personalNote} /></p> : null}
                      </article>)}
                    </Card> : null}

                    <TodoNoteCard
                      todoId={todoId}
                      note={value.note}
                      onSaved={(saved) => detail.replace({ ...value, note: saved })}
                    />

                    {/*
                      Anhänge (A-19.11): unmittelbar am Todo sichtbar und dort
                      verwaltbar — hinzufügen, öffnen, entfernen. `version` reicht
                      das Änderungssignal der Anwendung durch, damit ein zweites
                      Fenster oder der Aufgabenbereich des Add-ins nicht an einer
                      veralteten Liste vorbeiläuft (T-097).
                    */}
                    <Card
                      title={text.attachments}
                      description={text.attachmentsLead}
                    >
                      <Attachments todoId={todo.id} todoTitle={todo.title} mails={value.todo.mails ?? []} version={version} />
                    </Card>

                    <Card
                      title={todo.noExport ? text.recordedTime : text.bookingsCard}
                      actions={
                        <>
                          <Button
                            variant="ghost"
                            iconStart="plus"
                            onClick={() => {
                              setEditingEntry(undefined);
                              setBookingOpen(true);
                            }}
                          >
                            {text.manualTime}
                          </Button>
                          {todo.noExport ? null : <InfoHint label={text.groupedByDayHint}>{text.groupedByDay}</InfoHint>}
                        </>
                      }
                      {...(todo.noExport ? { description: text.groupedNoExport } : {})}
                      flush
                    >
                      {groups.length === 0 ? (
                        <EmptyState
                          icon="clock"
                          compact
                          title={text.noTimeYet}
                          description={text.noTimeYetBody}
                          action={
                            <Button
                              variant="primary"
                              iconStart="play"
                              onClick={() => timer.toggle(todo.id, todo.title)}
                            >
                              {text.startTimer}
                            </Button>
                          }
                        />
                      ) : (
                        <ul className="daygroups">
                          {groups.map((group) => (
                            <li key={group.day} className="daygroup">
                              <div className="daygroup__head">
                                <h4 className="daygroup__day">{formatDayLabel(group.day)}</h4>
                                <span className="daygroup__meta">
                                  {plural(group.entries.length, text.booking, text.bookings)}
                                  {todo.noExport ? text.groupNoExport : group.openSeconds > 0
                                    ? text.groupOpen(formatDuration(group.openSeconds))
                                    : text.groupFullyExported}
                                </span>
                              </div>

                              {group.blocked ? (
                                <p className="daygroup__blocked">
                                  <Icon name="alert-triangle" size={14} />
                                  <span>
                                    {text.groupBlocked}
                                  </span>
                                </p>
                              ) : null}

                              <ul className="entry-list">
                                {group.entries.map((entry) => (
                                  <li key={entry.id} className="entry-row">
                                    {todo.noExport && entry.exportStatus === "open" ? <span className="muted">{text.noExport}</span> : <ExportStatusBadge
                                      state={exportDisplayState(entry.exportStatus, entry.exportCount)}
                                      size="sm"
                                      {...(entry.exportStatus === "open" && entry.exportCount > 0
                                        ? { detail: text.exportedTimes(entry.exportCount) }
                                        : {})}
                                    />}
                                    <span className="entry-row__period">
                                      {formatTimeRange(entry.startedAt, entry.endedAt)}
                                    </span>
                                    <span className="entry-row__duration tabular">
                                      {formatDuration(entry.durationSeconds)}
                                    </span>
                                    <span className="entry-row__note grow truncate">
                                      {entry.note.length === 0 ? (
                                        <span className="muted">{text.withoutNote}</span>
                                      ) : (
                                        <Foreign value={entry.note} />
                                      )}
                                    </span>
                                    <span className="entry-row__source">
                                      {labels().timeEntrySource[entry.source]}
                                    </span>
                                    <Menu
                                      trigger={<Icon name="more-horizontal" size={16} />}
                                      triggerLabel={text.bookingMenu}
                                      entries={entryMenu(entry)}
                                      align="end"
                                    />
                                  </li>
                                ))}
                              </ul>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Card>
                  </div>

                  <TodoDetailAside
                    todo={todo}
                    today={today}
                    totalSeconds={value.todo.totalSeconds}
                    openSeconds={value.todo.openSeconds}
                    totalQuarters={value.totalQuarters}
                    previewProblem={value.previewProblem}
                    onEdit={() => setEditOpen(true)}
                  />
                </div>
              </ScreenBody>

              <TodoFormDialog open={editOpen} todo={todo} onClose={() => setEditOpen(false)} />

              <BookingFormDialog
                open={bookingOpen}
                {...(editingEntry === undefined ? {} : { entry: editingEntry })}
                todoId={todo.id}
                todoTitle={todo.title}
                onClose={() => setBookingOpen(false)}
              />

              <ResetExportDialog
                open={resetEntry !== null}
                entry={resetEntry}
                todoTitle={todo.title}
                onClose={() => setResetEntry(null)}
              />

              <BookingHistoryDialog
                open={historyEntry !== null}
                entry={historyEntry}
                todoTitle={todo.title}
                onClose={() => setHistoryEntry(null)}
              />

              <NotBilledDialog
                open={notBilledEntry !== null}
                entry={notBilledEntry}
                todoTitle={todo.title}
                onClose={() => setNotBilledEntry(null)}
              />

              <ConfirmDialog
                open={pendingDelete !== null}
                tone="danger"
                title={text.deleteBookingTitle}
                description={
                  pendingDelete === null
                    ? ""
                    : text.deleteBookingLead(
                        formatDuration(pendingDelete.durationSeconds),
                        formatDayLabel(calendarDayOf(pendingDelete.startedAt)),
                      )
                }
                consequence={text.deleteBookingConsequence}
                confirmLabel={text.delete}
                onConfirm={removeEntry}
                onCancel={() => setPendingDelete(null)}
              />
            </>
          );
        }}
      </AsyncBoundary>
    </section>
  );
}

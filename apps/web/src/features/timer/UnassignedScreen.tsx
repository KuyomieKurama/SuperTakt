import { useRef, useState, type ReactNode } from "react";
import { useRefresh } from "../../app/RefreshContext";
import { href } from "../../app/router";
import { useAsync, type AsyncState } from "../../app/useAsync";
import { useToasts } from "../../app/ToastContext";
import type { UnassignedTimeEntry } from "../../api/types";
import { formatDateTime, formatDuration } from "../../lib/format";
import { Foreign } from "../../shared/ui/Foreign";
import { Button, Card, EmptyState, InlineMessage, LoadingBlock } from "../../shared/ui/Primitives";
import { ScreenBody } from "../../shared/ui/ScreenBody";
import { ScreenHeader } from "../../shared/ui/ScreenHeader";
import { assignUnassignedTimeEntry, listUnassignedTimeEntries, type AssignmentPart, type UnassignedTimeList } from "./api";
import { assignTexts } from "./assignTexts";
import { TimeTabs } from "./TimeTabs";
import { AssignDialog } from "./AssignTimeDialog";

/** Leerzustand (AC-16): Uhr, Titel, ein Erklärungssatz, eine Aktion „Zur Zeiterfassung“. */
export function UnassignedEmptyState({ action }: { readonly action: ReactNode }) {
  const text = assignTexts();
  return <EmptyState icon="clock" title={text.emptyTitle} description={text.emptyBody} action={action} />;
}

/**
 * Ladefehler (AC-16): Inline-Fehler oberhalb der Tabelle mit dem vorgeschriebenen Text und der Aktion
 * „Erneut laden“ / „Retry“. Der allgemeine Fehlertext der Grundbausteine genügt hier nicht.
 */
export function UnassignedLoadError({ onRetry }: { readonly onRetry: () => void }) {
  const text = assignTexts();
  return (
    <InlineMessage
      tone="danger"
      title={text.loadFailed}
      action={
        <Button size="sm" variant="secondary" iconStart="rotate-ccw" onClick={onRetry}>
          {text.retry}
        </Button>
      }
    />
  );
}

interface UnassignedListViewProps {
  readonly state: AsyncState<UnassignedTimeList>;
  /** Letzte erfolgreich geladene Liste. Ein Fehler beim Aktualisieren ersetzt sie nicht (AC-16). */
  readonly kept: UnassignedTimeList | null;
  readonly onRetry: () => void;
  readonly toTimeTracking: ReactNode;
  readonly onAssign: (entry: UnassignedTimeEntry) => void;
}

/** Liste, Leerzustand, Ladezustand und Ladefehler. Ohne eigene Hooks, damit sie ohne Browser prüfbar bleibt. */
export function UnassignedListView({ state, kept, onRetry, toTimeTracking, onAssign }: UnassignedListViewProps) {
  const text = assignTexts();
  // Beim Nachladen nach einem Fehler (state „loading“) bleiben die Zeilen ebenfalls stehen.
  const shown = state.status === "ready" ? state.value : kept !== null && kept.entries.length > 0 ? kept : null;
  if (shown === null && state.status === "loading") {
    return (
      <ScreenBody label={text.listTitleScreen}>
        <LoadingBlock label={text.listTitleScreen} rows={4} />
      </ScreenBody>
    );
  }
  const failure = state.status === "error" ? <UnassignedLoadError onRetry={onRetry} /> : null;
  if (shown === null) {
    return <ScreenBody label={text.listTitleScreen}>{failure}</ScreenBody>;
  }
  const total = shown.entries.reduce((sum, entry) => sum + entry.durationSeconds, 0);
  return (
    <ScreenBody label={text.listTitleScreen}>
      {failure}
      {shown.entries.length === 0 ? (
        <UnassignedEmptyState action={toTimeTracking} />
      ) : (
        <Card title={text.listSummary(shown.count, formatDuration(total))} flush>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{text.colRecorded}</th>
                <th scope="col">{text.colDuration}</th>
                <th scope="col">{text.colWork}</th>
                <th scope="col">
                  <span className="visually-hidden">{text.colAction}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="tabular">{formatDateTime(entry.startedAt)}</td>
                  <td className="tabular">{formatDuration(entry.durationSeconds)}</td>
                  <td>{entry.note === "" ? <span className="muted">{text.noWork}</span> : <Foreign value={entry.note} />}</td>
                  <td>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={text.assignRowLabel(formatDateTime(entry.startedAt))}
                      onClick={() => onAssign(entry)}
                    >
                      {text.assignRow}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </ScreenBody>
  );
}

/**
 * Takt — „Nicht zugeordnet“ (A-6.10, Z4): abgeschlossene Zeit ohne Aufgabe, jederzeit zuweisbar.
 *
 * Die Liste ist der Ort, an dem „Später zuweisen“ landet. Sie rechnet nichts; Zahl und Summe kommen aus dem
 * Dienst, und eine Zeile verschwindet erst, wenn der Dienst die Zuweisung angenommen hat.
 */
export function UnassignedScreen() {
  const text = assignTexts();
  const { version, bump } = useRefresh();
  const toasts = useToasts();
  const data = useAsync(() => listUnassignedTimeEntries(), [], [version]);
  const [selected, setSelected] = useState<UnassignedTimeEntry | null>(null);
  const kept = useRef<UnassignedTimeList | null>(null);
  if (data.state.status === "ready") kept.current = data.state.value;

  const submit = async (entry: UnassignedTimeEntry, parts: readonly AssignmentPart[]) => {
    const result = await assignUnassignedTimeEntry(entry.id, parts);
    setSelected(null);
    bump();
    toasts.show({
      tone: "success",
      title: text.assignedTitle,
      body: text.assignedBody(result.entries.length, formatDuration(entry.durationSeconds)),
    });
  };

  const emptyList = data.state.status === "ready" && data.state.value.entries.length === 0;
  const toTimeTracking = (
    <Button variant="secondary" onClick={() => (window.location.hash = href("time"))}>
      {text.toTimeTracking}
    </Button>
  );

  return (
    <section className="screen">
      <ScreenHeader
        title={text.listTitleScreen}
        lead={text.listLead}
        refreshing={data.state.status === "ready" && data.state.refreshing}
        // Bei leerer Liste steht die Aktion im Leerzustand (AC-16), sonst gäbe es sie zweimal.
        {...(emptyList ? {} : { actions: toTimeTracking })}
      >
        <TimeTabs active="unassigned" count={data.state.status === "ready" ? data.state.value.count : null} />
      </ScreenHeader>
      <UnassignedListView
        state={data.state}
        kept={kept.current}
        onRetry={data.reload}
        toTimeTracking={toTimeTracking}
        onAssign={setSelected}
      />
      <AssignDialog
        source={
          selected === null
            ? null
            : { mode: "entry", seconds: selected.durationSeconds, recordedOn: formatDateTime(selected.startedAt) }
        }
        {...(selected === null ? {} : { note: selected.note })}
        askForNote
        onSubmit={(parts) => (selected === null ? Promise.resolve() : submit(selected, parts))}
        onCancel={() => setSelected(null)}
        onAlreadyAssigned={() => {
          setSelected(null);
          bump();
        }}
      />
    </section>
  );
}

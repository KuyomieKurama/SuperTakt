import { useState } from "react";
import { useRefresh } from "../../app/RefreshContext";
import { href } from "../../app/router";
import { useAsync } from "../../app/useAsync";
import { useToasts } from "../../app/ToastContext";
import type { UnassignedTimeEntry } from "../../api/types";
import { formatDateTime, formatDuration } from "../../lib/format";
import { AsyncBoundary } from "../../shared/ui/AsyncBoundary";
import { Foreign } from "../../shared/ui/Foreign";
import { Button, Card, EmptyState } from "../../shared/ui/Primitives";
import { ScreenFrame, ScreenBody } from "../../shared/ui/ScreenBody";
import { ScreenHeader } from "../../shared/ui/ScreenHeader";
import { assignUnassignedTimeEntry, listUnassignedTimeEntries, type AssignmentPart } from "./api";
import { assignTexts } from "./assignTexts";
import { AssignDialog } from "./AssignTimeDialog";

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

  return (
    <section className="screen">
      <ScreenHeader
        title={text.listTitleScreen}
        lead={text.listLead}
        refreshing={data.state.status === "ready" && data.state.refreshing}
        actions={
          <Button variant="secondary" onClick={() => (window.location.hash = href("time"))}>
            {text.toTimeTracking}
          </Button>
        }
      />
      <AsyncBoundary
        state={data.state}
        label={text.listTitleScreen}
        onRetry={data.reload}
        fallbackFrame={(content) => <ScreenBody label={text.listTitleScreen}>{content}</ScreenBody>}
      >
        {(value) => {
          const total = value.entries.reduce((sum, entry) => sum + entry.durationSeconds, 0);
          return (
            <ScreenFrame label={text.listTitleScreen}>
              {value.entries.length === 0 ? (
                <EmptyState icon="check" title={text.emptyTitle} description={text.emptyBody} />
              ) : (
                <Card title={text.listSummary(value.count, formatDuration(total))} flush>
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
                      {value.entries.map((entry) => (
                        <tr key={entry.id}>
                          <td className="tabular">{formatDateTime(entry.startedAt)}</td>
                          <td className="tabular">{formatDuration(entry.durationSeconds)}</td>
                          <td>{entry.note === "" ? <span className="muted">{text.noWork}</span> : <Foreign value={entry.note} />}</td>
                          <td>
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label={text.assignRowLabel(formatDateTime(entry.startedAt))}
                              onClick={() => setSelected(entry)}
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
            </ScreenFrame>
          );
        }}
      </AsyncBoundary>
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

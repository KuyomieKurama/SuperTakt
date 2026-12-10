import { useEffect, useState } from "react";
import type { Id, Pool, Todo } from "../../api/types";
import { useDropNames } from "../../app/useDropNames";
import { useMutation } from "../../app/useAsync";
import { describeDropAction } from "../../lib/dropAction";
import { quotedName } from "../../lib/foreign";
import { FormDialog } from "../../shared/ui/FormDialog";
import { RadioRow } from "../../shared/ui/RadioRow";
import { Select } from "../../shared/ui/Select";
import { boardTexts } from "./texts";

/** Bis zu dieser Zahl stehen die Zielspalten als Optionsknöpfe da, darüber als Auswahlliste. */
const MAX_RADIO_TARGETS = 5;

/**
 * Takt — „Verschieben nach …“ (REQ-038 D3).
 *
 * Der Weg zur Ablage ohne Ziehen (SC 2.5.7): dieselbe Handlung wie das Ziehen — `onMove` ruft
 * denselben Dienstaufruf. Zur Wahl stehen **nur** Spalten mit Ablage-Aktion, in Board-Reihenfolge und
 * ohne die Ursprungsspalte, und es ist **nichts vorgewählt**: Eine Handlung, die Tags und Status
 * ändert, soll nicht mit einem Druck auf die Eingabetaste ausgelöst werden können.
 *
 * Lehnt der Dienst ab, bleibt der Dialog offen und nennt den Grund an seiner Stelle.
 */
export function MoveCardDialog({
  todo,
  columns,
  originId,
  alsoIn,
  onMove,
  onClose,
}: {
  readonly todo: Todo | null;
  /** Alle Spalten mit Ablage-Aktion in Board-Reihenfolge, die Ursprungsspalte eingeschlossen. */
  readonly columns: readonly Pool[];
  readonly originId: Id | null;
  /** Die Spalten, in denen die Karte schon steht (Mehrfachauftritt). */
  readonly alsoIn: ReadonlySet<Id>;
  readonly onMove: (todo: Todo, column: Pool) => Promise<void>;
  readonly onClose: () => void;
}) {
  const text = boardTexts();
  const names = useDropNames();
  const mutation = useMutation();
  const [choice, setChoice] = useState("");
  const [attempted, setAttempted] = useState(false);
  const targets = columns.filter((column) => column.id !== originId);

  useEffect(() => {
    if (todo === null) return;
    setChoice("");
    setAttempted(false);
    mutation.clearError();
    // Nur beim Öffnen für eine andere Karte zurücksetzen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todo?.id]);

  const hintOf = (column: Pool): string => {
    const summary = text.dropSummary(describeDropAction(column.dropAction, names));
    return alsoIn.has(column.id) ? `${text.moveAlreadyThere} ${summary}` : summary;
  };
  const selected = targets.find((column) => column.id === choice);

  const submit = () => {
    setAttempted(true);
    if (todo === null || selected === undefined) return;
    void mutation
      .run(() => onMove(todo, selected))
      .then((ok) => {
        if (ok) onClose();
      });
  };

  return (
    <FormDialog
      open={todo !== null}
      title={text.moveTitle}
      {...(todo === null ? {} : { description: text.moveLead(quotedName(todo.title)) })}
      submitLabel={text.moveSubmit}
      busy={mutation.busy}
      error={mutation.error}
      errorFromService={mutation.errorFromService}
      {...(attempted && selected === undefined ? { submitRefusal: text.moveChoose } : {})}
      onSubmit={submit}
      onCancel={onClose}
    >
      {targets.length <= MAX_RADIO_TARGETS ? (
        <RadioRow
          label={text.moveTarget}
          value={choice}
          onChange={setChoice}
          options={targets.map((column) => ({ value: column.id, label: column.name, hint: hintOf(column) }))}
        />
      ) : (
        <Select
          label={text.moveTarget}
          value={choice}
          onChange={setChoice}
          options={targets.map((column) => ({ value: column.id, label: column.name }))}
          {...(selected === undefined ? {} : { hint: hintOf(selected) })}
        />
      )}
    </FormDialog>
  );
}

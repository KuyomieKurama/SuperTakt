import type { ChecklistProgress as Progress } from "@takt/domain";
import { cx } from "../../lib/cx";
import { Icon } from "../../shared/ui/Icon";
import { todoTexts } from "./texts";

/** Whether there is something to show. A todo without items, or an answer without the numbers, shows nothing. */
export function hasChecklistProgress(progress: Progress | undefined): progress is Progress {
  return progress !== undefined && progress.total > 0;
}

/**
 * „2 von 5“ on the card and in the todo list (A-2.7). When everything is checked, the symbol changes
 * and the text gets stronger, but not green: the todo itself is not done by that.
 */
export function ChecklistProgress({ progress }: { readonly progress: Progress | undefined }) {
  if (!hasChecklistProgress(progress)) return null;
  const { done, total } = progress;
  const text = todoTexts();
  const complete = done === total;
  return (
    <span
      className={cx("checklist-progress", complete && "checklist-progress--complete")}
      title={text.checklistProgressName(done, total)}
    >
      <Icon name={complete ? "check-circle" : "checklist"} size={13} />
      <span aria-hidden>{text.checklistProgress(done, total)}</span>
      <span className="visually-hidden">{text.checklistProgressName(done, total)}</span>
    </span>
  );
}

import { CALL_NUMBER_MAX_LENGTH, CALL_NUMBER_MIN_LENGTH, checkCallNumber, type CallNumberRejection } from '@takt/domain';
import { TextField } from '../../shared/ui/FormDialog';
import { Icon } from '../../shared/ui/Icon';
import { Button } from '../../shared/ui/Primitives';
import { todoTexts } from '../todos/texts';
import { assignTexts } from './assignTexts';

/** The new todo of one section of the idle dialog (A-24.4): confirmed title and call number. */
export interface IdleNewTodoValue { readonly title: string; readonly callNumber: string | null }

/** The quick-create form of one section; the fields stay with the section so they survive a mode change. */
export interface IdleQuickFields { readonly quickOpen: boolean; readonly quickTitle: string; readonly quickCall: string; readonly quickAttempted: boolean }

export const emptyQuickFields: IdleQuickFields = { quickOpen: false, quickTitle: '', quickCall: '', quickAttempted: false };

/** Same texts as the quick-create of the assignment dialog (A-6.10, Z6). */
function callNumberMessage(reason: CallNumberRejection): string {
  const rejection = todoTexts().callNumberRejection;
  if (reason === 'too_short') return rejection.too_short(CALL_NUMBER_MIN_LENGTH);
  if (reason === 'too_long') return rejection.too_long(CALL_NUMBER_MAX_LENGTH);
  return rejection[reason];
}

/** `null` while title or call number would be refused; the call number is checked with the domain rule the service uses. */
export function confirmedNewTodo(fields: IdleQuickFields): IdleNewTodoValue | null {
  const title = fields.quickTitle.trim();
  const call = fields.quickCall.trim();
  if (title === '' || (call !== '' && !checkCallNumber(call).ok)) return null;
  return { title, callNumber: call === '' ? null : call };
}

/** "Neue Aufgabe" under the task select of a section — the pattern of `AssignTimeDialog` (Z6), same words. */
export function IdleNewTodo({ newTodo, fields, onChange }: {
  readonly newTodo: IdleNewTodoValue | null;
  readonly fields: IdleQuickFields;
  readonly onChange: (patch: Partial<IdleQuickFields> & { readonly newTodo?: IdleNewTodoValue }) => void;
}) {
  const text = assignTexts();
  const call = fields.quickCall.trim();
  const callCheck = call === '' ? null : checkCallNumber(call);
  const titleError = fields.quickAttempted && fields.quickTitle.trim() === '' ? text.titleRequired : undefined;
  const callError = fields.quickAttempted && callCheck !== null && !callCheck.ok ? callNumberMessage(callCheck.reason) : undefined;
  const create = () => {
    const confirmed = confirmedNewTodo(fields);
    if (confirmed === null) { onChange({ quickAttempted: true }); return; }
    onChange({ newTodo: confirmed, quickOpen: false, quickAttempted: false });
  };
  return <div className="assign-target">
    {newTodo === null ? null : <p className="dialog__hint">{text.newTodoSelected(newTodo.title)}</p>}
    {fields.quickOpen ? <div className="assign-quick">
      <TextField label={text.newTodoTitle} value={fields.quickTitle} onChange={quickTitle => onChange({ quickTitle })} required {...(titleError === undefined ? {} : { error: titleError })} />
      <TextField label={text.newTodoCall} value={fields.quickCall} onChange={quickCall => onChange({ quickCall })} {...(callError === undefined ? {} : { error: callError })} />
      <Button size="sm" variant="primary" onClick={create}>{text.createAndUse}</Button>{' '}
      <Button size="sm" variant="ghost" onClick={() => onChange({ quickOpen: false, quickAttempted: false })}>{text.cancel}</Button>
    </div> : <Button size="sm" variant="ghost" onClick={() => onChange({ quickOpen: true })}><Icon name="plus" size={14} /> {text.newTodo}</Button>}
  </div>;
}

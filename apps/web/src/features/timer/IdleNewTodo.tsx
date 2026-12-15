import { useEffect, useRef } from 'react';
import { CALL_NUMBER_MAX_LENGTH, CALL_NUMBER_MIN_LENGTH, MAX_TITLE_CHARACTERS, checkCallNumber, hasForbiddenNameCharacter, type CallNumberRejection } from '@takt/domain';
import { TextField } from '../../shared/ui/FormDialog';
import { Button } from '../../shared/ui/Primitives';
import { todoTexts } from '../todos/texts';
import { assignTexts } from './assignTexts';
import { timerTexts } from './texts';

/** The new todo of one section of the idle dialog (A-24.4): confirmed title and call number. */
export interface IdleNewTodoValue { readonly title: string; readonly callNumber: string | null }

/** The quick-create form of one section; the fields stay with the section so they survive a mode change. */
export interface IdleQuickFields {
  readonly quickOpen: boolean; readonly quickTitle: string; readonly quickCall: string; readonly quickAttempted: boolean;
  /** "Zeit buchen" was pressed while the form was open and valid but not yet taken over (A4). */
  readonly quickUnconfirmed: boolean;
}

export const emptyQuickFields: IdleQuickFields = { quickOpen: false, quickTitle: '', quickCall: '', quickAttempted: false, quickUnconfirmed: false };

/** Same texts as the quick-create of the assignment dialog (A-6.10, Z6). */
function callNumberMessage(reason: CallNumberRejection): string {
  const rejection = todoTexts().callNumberRejection;
  if (reason === 'too_short') return rejection.too_short(CALL_NUMBER_MIN_LENGTH);
  if (reason === 'too_long') return rejection.too_long(CALL_NUMBER_MAX_LENGTH);
  return rejection[reason];
}

/**
 * Why the service would refuse a title (REQ-053): control and direction characters (a paste from mail or chat often
 * carries an invisible U+200E) and more than `MAX_TITLE_CHARACTERS`. The rules are the service's (`titleSchema`,
 * `apps/local-api/src/http/input.ts`); before, only an empty title was caught here and everything else failed at
 * "Zeit buchen" with the general text.
 */
export function titleRejection(title: string): 'empty' | 'forbidden_characters' | 'too_long' | null {
  const trimmed = title.trim();
  if (trimmed === '') return 'empty';
  if (hasForbiddenNameCharacter(trimmed)) return 'forbidden_characters';
  return trimmed.length > MAX_TITLE_CHARACTERS ? 'too_long' : null;
}

/** `null` while title or call number would be refused; title and call number are checked with the rules the service uses. */
export function confirmedNewTodo(fields: IdleQuickFields): IdleNewTodoValue | null {
  const title = fields.quickTitle.trim();
  const call = fields.quickCall.trim();
  if (titleRejection(title) !== null || (call !== '' && !checkCallNumber(call).ok)) return null;
  return { title, callNumber: call === '' ? null : call };
}

/** What the task select shows once a new todo is chosen: title, call number if any, and the mark "neu". */
export function newTodoLabel(todo: IdleNewTodoValue): string {
  return timerTexts().idleNewTodoField(todo.title, todo.callNumber);
}

/** The form is open, title and call number would be accepted, but nobody took them over with "Als Ziel anlegen". */
export function unconfirmedNewTodo(fields: IdleQuickFields): boolean {
  return fields.quickOpen && confirmedNewTodo(fields) !== null;
}

/** "Neue Aufgabe" under the task select of a section — the pattern of `AssignTimeDialog` (Z6), same words. */
export function IdleNewTodo({ newTodo, fields, onChange, onCreated }: {
  readonly newTodo: IdleNewTodoValue | null;
  readonly fields: IdleQuickFields;
  readonly onChange: (patch: Partial<IdleQuickFields> & { readonly newTodo?: IdleNewTodoValue }) => void;
  /** Called when the new todo was taken over: the section moves the focus to its task select (A2). */
  readonly onCreated: () => void;
}) {
  const text = assignTexts();
  const words = timerTexts();
  const call = fields.quickCall.trim();
  const callCheck = call === '' ? null : checkCallNumber(call);
  const titleCheck = titleRejection(fields.quickTitle);
  const titleError = fields.quickAttempted && titleCheck !== null
    ? titleCheck === 'empty' ? text.titleRequired : titleCheck === 'too_long' ? text.titleTooLong(MAX_TITLE_CHARACTERS) : text.titleForbiddenCharacters
    : undefined;
  const callError = fields.quickAttempted && callCheck !== null && !callCheck.ok ? callNumberMessage(callCheck.reason) : undefined;
  const unconfirmed = fields.quickUnconfirmed && unconfirmedNewTodo(fields);
  const target = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const focusTrigger = useRef(false);
  // The form and its button leave the tree on "Abbrechen"; the focus goes to "Neue Aufgabe" instead of to the page (A2).
  useEffect(() => {
    if (fields.quickOpen || !focusTrigger.current) return;
    focusTrigger.current = false;
    target.current?.querySelector('button')?.focus();
  }, [fields.quickOpen]);
  // "Zeit buchen" with an open form: the focus goes to the button the message names, unless an earlier section already took it.
  useEffect(() => {
    if (!unconfirmed || document.activeElement?.closest('.assign-quick')) return;
    form.current?.querySelector<HTMLButtonElement>('.btn--primary')?.focus();
  }, [unconfirmed]);
  const create = () => {
    const confirmed = confirmedNewTodo(fields);
    if (confirmed === null) { onChange({ quickAttempted: true }); return; }
    onChange({ newTodo: confirmed, quickOpen: false, quickAttempted: false, quickUnconfirmed: false });
    onCreated();
  };
  const cancel = () => { focusTrigger.current = true; onChange({ quickOpen: false, quickAttempted: false, quickUnconfirmed: false }); };
  return <div className="assign-target" ref={target}>
    {/* Always in the tree, so that a screen reader announces the change of its content. */}
    <div className="idle-new__live" role="status" aria-live="polite">
      {newTodo === null ? null : <p className="dialog__hint">{words.idleNewTodoSelected(newTodo.title)}</p>}
    </div>
    {fields.quickOpen ? <div className="assign-quick" ref={form}>
      <TextField label={text.newTodoTitle} value={fields.quickTitle} onChange={quickTitle => onChange({ quickTitle })} required {...(titleError === undefined ? {} : { error: titleError })} />
      <TextField label={text.newTodoCall} value={fields.quickCall} onChange={quickCall => onChange({ quickCall })} {...(callError === undefined ? {} : { error: callError })} />
      <Button size="sm" variant="primary" onClick={create}>{text.createAndUse}</Button>{' '}
      <Button size="sm" variant="ghost" onClick={cancel}>{text.cancel}</Button>
      <div className="idle-new__pending" role="alert">
        {unconfirmed ? <p className="field__error">{words.idleNewTodoUnconfirmed(text.createAndUse)}</p> : null}
      </div>
    </div> : <Button size="sm" variant="ghost" iconStart="plus" onClick={() => onChange({ quickOpen: true })}>{text.newTodo}</Button>}
  </div>;
}

import { useEffect, useRef, useState } from 'react';
import { resolveIdleSession, returnFromIdle, type IdleAllocation, type IdleSession } from './api';
import type { DraftText, ForeignText, Id } from '../../api/types';
import { errorMessage } from '../../api/client';
import { readInstalledVersion } from '../../app/connection';
import { useMutation } from '../../app/useAsync';
import { useToasts } from '../../app/ToastContext';
import { formatDuration, formatStopwatch, formatTimeRange } from '../../lib/format';
import { foreignText } from '../../lib/foreign';
import { FormDialog, TextField } from '../../shared/ui/FormDialog';
import { Button, IconButton } from '../../shared/ui/Primitives';
import { IdleTaskSelect } from './IdleTaskSelect';
import { emptyQuickFields, IdleNewTodo, newTodoLabel, unconfirmedNewTodo, type IdleNewTodoValue, type IdleQuickFields } from './IdleNewTodo';
import { Icon } from '../../shared/ui/Icon';
import { Foreign } from '../../shared/ui/Foreign';
import { ServiceText } from '../../shared/ui/ServiceText';
import { timerTexts } from './texts';
import { IdleFailureMessage, idleDiagnosisText, idleFailureOf, type IdleDiagnosisInput } from './idleDiagnosis';

type Mode = 'break' | 'task' | 'split';
/** `newTodo` (A-24.4): the section books on a todo that is created together with the booking; then `todoId` stays empty. */
interface Row extends IdleQuickFields { key: number; todoId: Id | ''; title: ForeignText; duration: DraftText; note: DraftText; newTodo: IdleNewTodoValue | null }
export function parseIdleDuration(value: string): number | null {
  const raw = value.trim().replace(',', '.');
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const seconds = Number(raw) * 60;
    return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
  }
  const match = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(raw);
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

export function IdleRecovery({ session, changed, running, resumeAfter = false }: { readonly session: IdleSession; readonly changed: () => void; readonly running: boolean; readonly resumeAfter?: boolean }) {
  const [open, setOpen] = useState(true);
  // No preselection (REQ-055 P1): nothing is booked until the user says what the time was.
  const [mode, setMode] = useState<Mode | null>(null);
  const [rows, setRows] = useState<Row[]>([{ key: 0, todoId: session.todoId ?? '', title: session.todoTitle, duration: '', note: session.note, newTodo: null, ...emptyQuickFields }]);
  const sequence = useRef(1);
  const mutation = useMutation();
  const toasts = useToasts();
  const submitting = useRef(false);
  const [validation, setValidation] = useState<string | null>(null);
  // REQ-053 D1/D2: what the service refused, with the facts the copyable diagnosis needs (no content).
  const [failure, setFailure] = useState<Omit<IdleDiagnosisInput, 'version'> | null>(null);
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  const failureBox = useRef<HTMLDivElement>(null);
  useEffect(() => { if (failure !== null) failureBox.current?.scrollIntoView({ block: 'nearest' }); }, [failure]);
  const dismissed = useRef<string | null>(null);
  useEffect(() => {
    if (dismissed.current !== session.id) setOpen(true);
  }, [session.id, session.returnedAt]);
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    if (session.returnedAt !== null) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session.returnedAt]);
  const periods = [...(session.previousPeriods ?? []), session];
  const seconds = periods.reduce((sum, period) => sum + (Math.max(0, Math.floor(((period.returnedAt === null ? nowMs : Date.parse(period.returnedAt)) - Date.parse(period.startedAt)) / 1000))), 0);
  const returning = useRef(false);
  useEffect(() => {
    if (session.returnedAt !== null) return;
    // Actual interaction is a reliable fallback when the native idle sample lags.
    const returned = () => {
      if (returning.current) return;
      returning.current = true;
      void returnFromIdle(session.id).then(changed).catch(cause => setValidation(errorMessage(cause))).finally(() => { returning.current = false; });
    };
    window.addEventListener('pointerdown', returned);
    window.addEventListener('keydown', returned);
    return () => { window.removeEventListener('pointerdown', returned); window.removeEventListener('keydown', returned); };
  }, [session.id, session.returnedAt, changed]);
  const assigned = rows.reduce((sum, row) => sum + (parseIdleDuration(row.duration) ?? 0), 0);
  const remaining = seconds - assigned;
  const changeRow = (key: number, patch: Partial<Row>) => { setRows(items => items.map(row => row.key === key ? { ...row, ...patch } : row)); setValidation(null); setFailure(null); };
  // An open quick-create form without a confirmed target shows what is missing, like the assignment dialog.
  const openQuickAttempt = () => setRows(items => items.map(row => row.quickOpen && !unconfirmedNewTodo(row) ? { ...row, quickAttempted: true } : row));
  // The task select of each section, only to give it the focus after "Als Ziel anlegen" (A2).
  const selects = useRef(new Map<number, HTMLInputElement>());
  const submit = (resume: boolean) => {
    if (submitting.current || session.returnedAt === null || mode === null) return;
    let allocations: IdleAllocation[];
    // A valid form that nobody took over with "Als Ziel anlegen" is not booked silently and not answered with the general text (A4).
    const unconfirmed = mode === 'break' ? [] : (mode === 'task' ? rows.slice(0, 1) : rows).filter(unconfirmedNewTodo);
    if (unconfirmed.length > 0) {
      setRows(items => items.map(row => unconfirmed.some(open => open.key === row.key) ? { ...row, quickUnconfirmed: true } : row));
      setValidation(null);
      return;
    }
    if (mode === 'break') allocations = [{ todoId: null, seconds, note: '' }];
    else if (mode === 'task') {
      const row = rows[0];
      if (!row || (!row.todoId && row.newTodo === null)) { openQuickAttempt(); setValidation(timerTexts().pickTaskForTime); return; }
      allocations = [row.newTodo === null ? { todoId: row.todoId as Id, seconds, note: row.note } : { newTodo: row.newTodo, seconds, note: row.note }];
    } else {
      if (rows.some(row => parseIdleDuration(row.duration) === null) || remaining !== 0) {
        setValidation(timerTexts().distributeAll); return;
      }
      allocations = rows.map(row => row.newTodo === null
        ? { todoId: row.todoId || null, seconds: parseIdleDuration(row.duration)!, note: row.note }
        : { newTodo: row.newTodo, seconds: parseIdleDuration(row.duration)!, note: row.note });
    }
    submitting.current = true;
    setValidation(null);
    setFailure(null);
    setCopied(null);
    void mutation.run(async () => {
      let result;
      try { result = await resolveIdleSession(session.id, allocations, resume); }
      catch (cause) {
        setFailure({ failure: idleFailureOf(cause), at: new Date(), periods: periods.map(period => ({ startedAt: period.startedAt, returnedAt: period.returnedAt })), phaseSeconds: seconds, allocations, resume });
        throw cause;
      }
      setOpen(false);
      changed();
      const words = timerTexts();
      toasts.show({ tone: 'success', title: words.idleAssigned, body: result.alreadyResolved ? words.idleAlreadyHandled : words.idleAssignedBody(formatDuration(result.recordedSeconds), formatDuration(result.breakSeconds)) });
    }).finally(() => { submitting.current = false; });
  };

  const text = timerTexts();
  // The missing return has its own explanation in the summary; the refusal is only about the missing choice.
  const choiceMissing = mode === null && session.returnedAt !== null;
  const worked = mode === 'task' || mode === 'split';
  const copyDiagnosis = () => {
    if (failure === null) return;
    void readInstalledVersion()
      .then(version => navigator.clipboard.writeText(idleDiagnosisText({ ...failure, version })))
      .then(() => setCopied('ok'))
      .catch(() => setCopied('failed'));
  };
  return <>
    {open ? null : <aside className="idle-reminder" aria-label={text.idleTime}>
      <span>{session.returnedAt === null ? (running ? text.idleDetectedRunning : text.idleDetectedPaused) : text.idleWaiting}</span>
      <Button variant="secondary" disabled={mutation.busy} onClick={() => {
        if (session.returnedAt !== null) { setOpen(true); return; }
        void mutation.run(async () => { await returnFromIdle(session.id); changed(); });
      }}>{session.returnedAt === null ? text.imBack : text.assignTime}</Button>
      <span role="alert">{!open && mutation.error !== null ? <ServiceText text={mutation.error} fromService={mutation.errorFromService} /> : null}</span>
    </aside>}
    <FormDialog open={open} submitDisabled={session.returnedAt === null || mode === null} {...(choiceMissing ? { submitRefusal: text.chooseFirst } : {})} title={text.welcomeBack} description={text.idleDialogDescription} wide={mode === 'split'} footerClassName="idle-dialog__footer"
      submitLabel={mode === null ? text.assignTime : mode === 'break' ? text.takeAsPause : text.bookTime}
      {...(worked ? { secondarySubmitLabel: text.bookTimeAndStop, onSecondarySubmit: () => submit(false) } : {})}
      cancelLabel={text.later} busy={mutation.busy}
      error={validation ?? (failure === null ? mutation.error : null)} errorFromService={validation === null && mutation.errorFromService}
      onSubmit={() => submit(true)} onCancel={() => { dismissed.current = session.id; setOpen(false); }}>
      <div className="idle-summary">
        <span className="muted">{text.inactiveFor}</span>
        <strong className="idle-summary__duration">{formatStopwatch(seconds)}</strong>
        {periods.length > 1 ? <span className="muted">{text.idlePeriods(periods.length)}</span> : null}
        {periods.map(period => <span className="muted" key={period.id}>{period.returnedAt === null ? text.returnDetecting : formatTimeRange(period.startedAt, period.returnedAt)}</span>)}
        <span className="idle-summary__task" title={foreignText(session.todoTitle)}><Icon name="clock" size={14} /><Foreign value={session.todoTitle} /></span>
      </div>
      <fieldset className="idle-mode"><legend>{text.whatDidYouDo}</legend>
        {([{ value: 'break', label: text.modePause, icon: 'pause' }, { value: 'task', label: text.modeWorked, icon: 'check-circle' }, { value: 'split', label: text.modeSplit, icon: 'split' }] as const).map(item =>
          <label className="idle-mode__choice" key={item.value} data-selected={mode === item.value}>
            <input type="radio" name="idle-mode" checked={mode === item.value} disabled={mutation.busy} onChange={() => { setMode(item.value); setValidation(null); setFailure(null); }} />
            <Icon name={item.icon} size={20} /><span>{item.label}</span>
          </label>)}
      </fieldset>
      {mode === 'break' ? <p className="idle-summary__hint">{text.notBooked}</p> : null}
      {worked ? <>
        {(mode === 'task' ? rows.slice(0, 1) : rows).map((row, index) => <fieldset className="idle-allocation" key={row.key} disabled={mutation.busy}>
          {mode === 'split' ? <legend>{text.section(index + 1)}</legend> : null}
          <div className="idle-allocation__fields">
            <IdleTaskSelect label={mode === 'split' ? text.taskOrPause : text.task} value={row.todoId} title={row.title} allowPause={mode === 'split'} {...(row.newTodo === null ? {} : { newLabel: newTodoLabel(row.newTodo) })}
              inputRef={element => { if (element === null) selects.current.delete(row.key); else selects.current.set(row.key, element); }}
              onChange={(todoId, title) => changeRow(row.key, { todoId, title, newTodo: null, quickOpen: false, quickAttempted: false, quickUnconfirmed: false })} disabled={mutation.busy} />
            {mode === 'split' ? <div className="idle-duration"><TextField label={text.duration} value={row.duration} onChange={duration => changeRow(row.key, { duration })} placeholder={text.durationPlaceholder} disabled={mutation.busy} />
              <IconButton icon="clock" label={text.takeRest} disabled={mutation.busy || remaining <= 0} onClick={() => changeRow(row.key, { duration: formatStopwatch((parseIdleDuration(row.duration) ?? 0) + remaining) })} />
              {rows.length > 1 ? <IconButton icon="x" label={text.removeSection(index + 1)} disabled={mutation.busy} onClick={() => setRows(items => items.filter(item => item.key !== row.key))} /> : null}
            </div> : null}
          </div>
          <IdleNewTodo newTodo={row.newTodo} fields={row} onCreated={() => selects.current.get(row.key)?.focus()} onChange={({ newTodo, ...patch }) => changeRow(row.key, newTodo === undefined ? patch : { ...patch, newTodo, todoId: '', title: '' as ForeignText })} />
          {row.todoId !== '' || row.newTodo !== null ? <details className="idle-note"><summary>{row.note ? text.editNote : text.addNote}</summary>
            <TextField label={text.noteOptional} value={row.note} onChange={note => changeRow(row.key, { note })} disabled={mutation.busy} />
          </details> : null}
        </fieldset>)}
        {mode === 'split' ? <div className="idle-split-footer">
          <Button variant="ghost" iconStart="plus" disabled={mutation.busy || rows.length >= 50} onClick={() => setRows(items => [...items, { key: sequence.current++, todoId: '', title: text.pauseNotBooked, duration: '', note: '', newTodo: null, ...emptyQuickFields }])}>{text.addSection}</Button>
          <span role="status">{remaining === 0 ? text.allDistributed : remaining > 0 ? text.left(formatStopwatch(remaining)) : text.tooMuch(formatStopwatch(-remaining))}</span>
        </div> : null}
      </> : null}
      <p className="idle-continuing"><Icon name={running ? "play" : "pause"} size={14} />{running ? text.timerKeepsRunning : resumeAfter ? text.timerResumesAfter : text.timerStopped}</p>
      {failure === null ? null : <div ref={failureBox}><IdleFailureMessage failure={failure.failure} copy={copyDiagnosis} copied={copied} /></div>}
    </FormDialog>
  </>;
}

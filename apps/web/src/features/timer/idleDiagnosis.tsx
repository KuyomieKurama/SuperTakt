import { TaktApiError, TaktTransportError, errorMessage } from '../../api/client';
import type { ApiFieldError } from '../../api/types';
import { labels } from '../../lib/labels';
import { Button, InlineMessage } from '../../shared/ui/Primitives';
import { ServiceText } from '../../shared/ui/ServiceText';
import type { IdleAllocation } from './api';
import { timerTexts } from './texts';

/**
 * What the service refused when an idle allocation was booked (REQ-053, D1), and the text block that
 * "Diagnose kopieren" puts on the clipboard (D2).
 *
 * The block is **content free** (CLAUDE.md, privacy): it names codes, counts, seconds and the kind of each
 * section — never a title, a note, a call number or an id. The same facts go to the service log
 * (`apps/local-api/src/features/timer/idle-diagnosis.ts`). It stays German like the service's own messages (A-28.2).
 */
export interface IdleFailure {
  readonly code: string;
  readonly status: number | null;
  readonly message: string;
  readonly details: readonly { readonly field: string; readonly message: string; readonly code: string }[];
}

const detailOf = (detail: ApiFieldError) => ({ field: detail.field, message: detail.message, code: detail.code });

export function idleFailureOf(cause: unknown): IdleFailure {
  if (cause instanceof TaktApiError) {
    return { code: cause.code, status: cause.status, message: cause.message, details: cause.details.map(detailOf) };
  }
  return { code: cause instanceof TaktTransportError ? 'transport_error' : 'client_error', status: null, message: errorMessage(cause), details: [] };
}

/** "allocations.0.newTodo.title" → "Abschnitt 1: Titel der neuen Aufgabe"; anything unknown stays as the service wrote it. */
export function idleFieldLabel(field: string): string {
  const text = timerTexts();
  const match = /^allocations\.(\d+)\.(.+)$/.exec(field);
  if (match === null) return field;
  const known: Record<string, string> = {
    'newTodo.title': text.idleFieldNewTitle, 'newTodo.callNumber': text.idleFieldNewCall, newTodo: text.idleFieldNewTodo,
    todoId: text.idleFieldTodo, note: text.idleFieldNote, seconds: text.idleFieldSeconds,
  };
  return `${text.idleFailureSection(Number(match[1]) + 1)}: ${known[match[2]!] ?? match[2]!}`;
}

export function IdleFailureMessage({ failure, copy, copied }: { readonly failure: IdleFailure; readonly copy: () => void; readonly copied: 'ok' | 'failed' | null }) {
  const text = timerTexts();
  return <InlineMessage tone="danger" title={labels().formDialog.failed} className="idle-failure"
    action={<>
      <Button size="sm" variant="ghost" iconStart="copy" onClick={copy}>{text.copyDiagnosis}</Button>
      <span className="idle-failure__copied" role="status">{copied === 'ok' ? text.diagnosisCopied : copied === 'failed' ? text.diagnosisCopyFailed : ''}</span>
    </>}>
    <ServiceText text={failure.message} fromService={failure.status !== null} />
    <p className="idle-failure__code mono">{text.idleFailureCode(failure.code)}</p>
    {failure.details.length === 0 ? null : <ul className="idle-failure__details">
      {failure.details.map((detail, index) => <li key={`${detail.field}:${String(index)}`}>{idleFieldLabel(detail.field)}: <ServiceText text={detail.message} /></li>)}
    </ul>}
  </InlineMessage>;
}

export interface IdleDiagnosisInput {
  readonly failure: IdleFailure;
  readonly version: string | null;
  readonly at: Date;
  /** The idle periods of the session, the current one last. */
  readonly periods: readonly { readonly startedAt: string; readonly returnedAt: string | null }[];
  readonly phaseSeconds: number;
  readonly allocations: readonly IdleAllocation[];
  readonly resume: boolean;
}

/** Quoted passages of a message may repeat what somebody typed ("Unrecognized key: …"); they are not taken over. */
const scrub = (message: string): string => message.replace(/„[^“]*“|“[^”]*”|"[^"]*"/g, '„…“');
const fieldPath = (field: string): string => field.replace(/[^A-Za-z0-9_.()-]/g, '?');
const instant = (date: Date): string => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
const kindOf = (part: IdleAllocation): string => 'newTodo' in part ? 'neu' : part.todoId === null ? 'Pause' : 'bestehend';

export function idleDiagnosisText(input: IdleDiagnosisInput): string {
  const { failure } = input;
  const current = input.periods.at(-1);
  const sum = input.allocations.reduce((total, part) => total + part.seconds, 0);
  return [
    'Takt – Diagnose Inaktivitätsdialog',
    `App-Version: ${input.version ?? 'unbekannt'}`,
    `Zeitpunkt: ${instant(input.at)}`,
    `Fehlercode: ${fieldPath(failure.code)}`,
    ...(failure.status === null ? [] : [`HTTP-Status: ${String(failure.status)}`]),
    `Meldung: ${scrub(failure.message)}`,
    ...(failure.details.length === 0 ? [] : ['Details:', ...failure.details.map(detail => `- ${fieldPath(detail.field)}: ${scrub(detail.message)} (${fieldPath(detail.code)})`)]),
    `Phase: Start ${current?.startedAt ?? 'unbekannt'}, Rückkehr ${current?.returnedAt ?? 'offen'}, ${String(input.phaseSeconds)} Sekunden, frühere Phasen: ${String(Math.max(0, input.periods.length - 1))}`,
    'Abschnitte:',
    ...input.allocations.map((part, index) => `${String(index + 1)}. Art: ${kindOf(part)}, ${String(part.seconds)} Sekunden`),
    `Summe der Abschnitte: ${String(sum)} Sekunden (Phase: ${String(input.phaseSeconds)})`,
    `Timer danach weiterlaufen: ${input.resume ? 'ja' : 'nein'}`,
  ].join('\n');
}

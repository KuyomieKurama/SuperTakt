/**
 * Takt — Protokoll abgelehnter Inaktivitäts-Zuordnungen (REQ-053, D3).
 *
 * Lehnt `POST /timer/idle/resolve` eine Zuordnung ab, schreibt der Dienst **eine** Zeile über seine
 * bestehende Protokollierung (`Logger.lifecycle`, dieselbe Zeichenvorgabe wie `reason` in `logger.ts`)
 * und je Fehlerfeld höchstens eine weitere. Das ist dieselbe Auskunft wie der Textblock
 * „Diagnose kopieren“ im Dialog — und wie dort steht **kein Inhalt** darin: kein Titel, keine Notiz,
 * keine Call-Nummer, keine Kennung eines Todos oder einer Buchung, nicht einmal die Meldung des
 * Prüfers (die kann einen Schlüsselnamen aus der Anfrage tragen). Gezählt und benannt wird nur:
 * der Fehlercode, die Phase (Anzahl, Sekunden), die Abschnitte (Art, Summe) und `resume`.
 *
 * Das Protokoll darf die Antwort nie verändern: Jeder Fehler hier wird verschluckt.
 */
import type { TaktFieldError } from '@takt/domain';
import type { AppContext } from '../../context.ts';
import { loadIdle } from './idle.ts';

const MESSAGE = 'Inaktivitäts-Zuordnung abgelehnt';
const MAX_FIELD_LINES = 5;

/** Ein Wert für `reason`: nur `[a-z0-9_]`, höchstens 32 Zeichen. */
const keyOf = (value: string): string => {
  const folded = value.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 32);
  return folded === '' ? 'unknown' : folded;
};

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** Was aus der rohen Anfrage gezählt wird — nie ein Wert daraus, nur Anzahlen und Sekunden. */
function sectionsOf(body: unknown): { sections: number; fresh: number; existing: number; sum: string; resume: string } {
  const root = record(body);
  const allocations = Array.isArray(root?.['allocations']) ? root['allocations'] as unknown[] : [];
  let fresh = 0;
  let existing = 0;
  let sum = 0;
  let sumKnown = allocations.length > 0;
  for (const part of allocations) {
    const section = record(part);
    if (section !== null && record(section['newTodo']) !== null) fresh += 1;
    else if (section !== null && typeof section['todoId'] === 'string') existing += 1;
    const seconds = section?.['seconds'];
    if (typeof seconds === 'number' && Number.isFinite(seconds)) sum += seconds; else sumKnown = false;
  }
  const resume = root?.['resume'];
  return {
    sections: allocations.length, fresh, existing,
    sum: sumKnown && Number.isSafeInteger(sum) ? String(sum) : 'na',
    resume: resume === true ? '1' : resume === false ? '0' : 'na',
  };
}

async function phaseOf(context: AppContext): Promise<{ periods: number; seconds: string }> {
  const pending = await loadIdle(context);
  if (pending === null) return { periods: 0, seconds: '0' };
  const periods = [...(pending.previousPeriods ?? []), pending];
  let seconds = 0;
  for (const period of periods) {
    if (period.returnedAt === null) return { periods: periods.length, seconds: 'na' };
    seconds += Math.max(0, Math.floor((Date.parse(period.returnedAt) - Date.parse(period.startedAt)) / 1000));
  }
  return { periods: periods.length, seconds: Number.isSafeInteger(seconds) ? String(seconds) : 'na' };
}

export async function logIdleRejection(context: AppContext, body: unknown, code: string, details: readonly TaktFieldError[] = []): Promise<void> {
  const logger = context.logger;
  if (logger === undefined) return;
  try {
    const phase = await phaseOf(context);
    const facts = sectionsOf(body);
    logger.lifecycle('warn', MESSAGE,
      `idle_resolve_rejected code=${keyOf(code)} periods=${String(phase.periods)} phase=${phase.seconds} sum=${facts.sum} sections=${String(facts.sections)} fresh=${String(facts.fresh)} existing=${String(facts.existing)} resume=${facts.resume}`);
    for (const detail of details.slice(0, MAX_FIELD_LINES)) {
      logger.lifecycle('warn', MESSAGE, `idle_resolve_field field=${keyOf(detail.field)} issue=${keyOf(detail.code)}`);
    }
  } catch {
    // Das Protokoll ist Beiwerk: Es verändert die Antwort an den Dialog nie.
  }
}

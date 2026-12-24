// Die lokale Kalenderrechnung bleibt unabhängig von der Domäne, deren Ergebnis diese Tests prüfen.

/**
 * The one zone of a test run, whatever `TZ` the run starts with: `services.ts` gives it to the local
 * service, `playwright.shared.ts` to the browser. It must not be UTC, or a mix-up of UTC day and local
 * day would be invisible.
 */
export const E2E_TIME_ZONE = 'Europe/Berlin';

/** Wall clock of an instant in the test zone, as `YYYY-MM-DDTHH:MM` (the format of `datetime-local`). */
export function localWallClock(instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: E2E_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant);
  const part = (type: string): string => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

/** Today's calendar day in the test zone, shifted by whole days (`YYYY-MM-DD`). */
export function localDayFromToday(offsetDays: number): string {
  const date = new Date(`${localWallClock(new Date()).slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

/** UTC instant of a wall-clock time on a fixed local day (`YYYY-MM-DD`), so a run across midnight cannot split a case. */
export function localInstant(day: string, hour: number, minute: number): string {
  const wanted = Date.parse(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`);
  let instant = wanted;
  // The second pass settles the offset next to a DST change.
  for (let pass = 0; pass < 2; pass += 1) {
    instant += wanted - Date.parse(`${localWallClock(new Date(instant))}:00Z`);
  }
  return new Date(instant).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function todayAt(hour: number, minute: number): string {
  return localInstant(localDayFromToday(0), hour, minute);
}

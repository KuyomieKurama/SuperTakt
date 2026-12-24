// Die lokale Kalenderrechnung bleibt unabhängig von der Domäne, deren Ergebnis diese Tests prüfen.
export function todayAt(hour: number, minute: number): string {
  const now = new Date();
  now.setHours(hour, minute, 0, 0);
  return now.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function localDayFromToday(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(year)}-${month}-${day}`;
}

/** Zone of the Node process, which the local service inherits. A real installation shares it with the UI. */
export const serviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** UTC instant of a wall-clock time on a fixed local day (`YYYY-MM-DD`), so a run across midnight cannot split a case. */
export function localInstant(day: string, hour: number, minute: number): string {
  const date = new Date(`${day}T00:00:00`);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

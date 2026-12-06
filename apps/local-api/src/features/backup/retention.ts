/**
 * Namen und Aufbewahrung der Sicherungsdateien (REQ-028 A3, A5). Rein: keine Uhr, kein Dateisystem.
 *
 * Der Dateiname trägt den Zeitpunkt in UTC (`SuperTakt-Sicherung-20261206T213015Z.json`). Er sortiert als Text wie
 * als Zeit, und er bleibt richtig, wenn ein externes Werkzeug die Datei kopiert und damit ihr Änderungsdatum
 * verändert (C2). Welcher Kalendertag das für den Benutzer ist, entscheidet die Zeitzone, nicht der Name.
 */

const NAME = /^SuperTakt-Sicherung-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.json$/;

/** Die Endung der unfertigen Datei aus `writeAtomically`: gleicher Name plus `.tmp`. */
const TEMP_NAME = /^SuperTakt-Sicherung-\d{8}T\d{6}Z\.json\.tmp$/;

export const isBackupTempName = (name: string): boolean => TEMP_NAME.test(name);

export function backupFileName(at: Date): string {
  const iso = at.toISOString(); // 2026-12-06T21:30:15.123Z
  const stamp = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  return `SuperTakt-Sicherung-${stamp}.json`;
}

/**
 * Die Namen für denselben Zeitpunkt, falls er schon vergeben ist: `0` ist der Name selbst, jeder weitere Versuch eine
 * Sekunde später. Der Name bleibt eindeutig, sortiert weiter in der Reihenfolge des Entstehens und passt zum Muster.
 */
export const backupNameCandidates = (at: Date) => (attempt: number): string => backupFileName(new Date(at.getTime() + attempt * 1000));

/** Der Zeitpunkt aus dem Namen — oder `null`, wenn die Datei nicht von SuperTakt stammt. */
export function parseBackupName(name: string): Date | null {
  const match = NAME.exec(name);
  if (match === null) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number) as [number, number, number, number, number, number];
  const at = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  // Ein Name wie `…20261340T…` ergäbe ein anderes Datum; er gilt nicht als eigener.
  return backupFileName(at) === name ? at : null;
}

/** Der Kalendertag (`YYYY-MM-DD`) in der Zeitzone des Benutzers. Über Zeitumstellungen hinweg stabil. */
export function localDay(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** ISO-Kalenderwoche eines Tages (`YYYY-MM-DD`) als Schlüssel `JJJJ-Www`; die Woche gehört dem Jahr ihres Donnerstags. */
function weekKey(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const thursday = new Date(Date.UTC(year, month - 1, date));
  thursday.setUTCDate(thursday.getUTCDate() - ((thursday.getUTCDay() + 6) % 7) + 3);
  const ordinal = Math.round((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86_400_000) + 1;
  return `${thursday.getUTCFullYear()}-W${String(Math.ceil(ordinal / 7)).padStart(2, '0')}`;
}

export interface RetentionPolicy {
  readonly daily: number;
  readonly weekly: number;
  readonly monthly: number;
}

export interface BackupEntry {
  readonly name: string;
  readonly at: Date;
}

/**
 * Welche Sicherungen bleiben: je Tag, Kalenderwoche und Monat die jüngste — für die letzten `daily` Tage, `weekly`
 * Wochen und `monthly` Monate, **in denen es Sicherungen gibt** (eine Pause von drei Wochen verbraucht keine Plätze).
 * Die jüngste Sicherung bleibt immer, was die Einstellung auch sagt.
 */
export function selectBackupsToKeep(entries: readonly BackupEntry[], policy: RetentionPolicy, timeZone: string): ReadonlySet<string> {
  const newestFirst = [...entries].sort((a, b) => b.at.getTime() - a.at.getTime() || (a.name < b.name ? 1 : -1));
  const keep = new Set<string>();
  const first = newestFirst[0];
  if (first !== undefined) keep.add(first.name);

  const buckets: readonly { readonly limit: number; readonly key: (day: string) => string }[] = [
    { limit: policy.daily, key: (day) => day },
    { limit: policy.weekly, key: weekKey },
    { limit: policy.monthly, key: (day) => day.slice(0, 7) },
  ];
  for (const { limit, key } of buckets) {
    const seen = new Set<string>();
    for (const entry of newestFirst) {
      const bucket = key(localDay(entry.at, timeZone));
      if (seen.has(bucket)) continue;
      if (seen.size >= limit) break;
      seen.add(bucket);
      keep.add(entry.name);
    }
  }
  return keep;
}

/**
 * Der Planer für die wiederkehrenden Sicherungen (REQ-028 A2, B3). Er läuft im Dienst, nicht in der Hülle: Dort liegen
 * Archiv, Schlüssel und Datenbank. Gestartet wird er von `main.ts`, nicht beim Zusammenbau — wie die Versionsprüfung.
 *
 * Alle 15 Minuten, und kurz nach dem Start, wird gefragt: Ist heute noch keine Sicherung gelungen (auch nachholen, wenn
 * ein Tag ausfiel)? War der zweite Ort nicht erreichbar? Nach einem Fehlschlag wartet der Planer eine Stunde, damit eine
 * volle Platte nicht alle 15 Minuten ein Archiv aufbaut. Fehler stören nie den Dienst (Q2).
 */
import type { AppContext } from '../../context.ts';
import { dailyBackupIsDue, retryExtraCopy, runBackup } from './backup.ts';

const CHECK_EVERY_MS = 15 * 60 * 1000;
const FIRST_CHECK_AFTER_MS = 30 * 1000;
const WAIT_AFTER_FAILURE_MS = 60 * 60 * 1000;

export interface BackupScheduler {
  stop(): void;
}

/** Ein Durchgang. Getrennt vom Zeitgeber, damit er ohne Wartezeit prüfbar ist. Gibt zurück, ob eine Sicherung versucht wurde und gelang. */
export async function runDueBackup(context: AppContext, lastFailureAt: number | null, nowMs: number): Promise<'ran' | 'failed' | 'idle'> {
  const env = context.backups;
  if (env === undefined || context.dataKeys === undefined) return 'idle';
  const setting = await context.transactions.inTransaction((unit) => unit.backupSettings.get());
  if (dailyBackupIsDue(setting, new Date(nowMs), env.timeZone)) {
    if (lastFailureAt !== null && nowMs - lastFailureAt < WAIT_AFTER_FAILURE_MS) return 'idle';
    return (await runBackup(context, 'daily')).ok ? 'ran' : 'failed';
  }
  await retryExtraCopy(context);
  return 'idle';
}

export function startBackupScheduler(context: AppContext): BackupScheduler {
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;
  let lastFailureAt: number | null = null;

  const schedule = (delay: number): void => {
    if (stopped) return;
    timer = setTimeout(() => {
      void runDueBackup(context, lastFailureAt, Date.now())
        .then((outcome) => {
          if (outcome === 'failed') lastFailureAt = Date.now();
          if (outcome === 'ran') lastFailureAt = null;
        })
        .catch(() => {
          lastFailureAt = Date.now();
        })
        .finally(() => schedule(CHECK_EVERY_MS));
    }, delay);
    timer.unref();
  };

  schedule(FIRST_CHECK_AFTER_MS);
  return {
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
    },
  };
}

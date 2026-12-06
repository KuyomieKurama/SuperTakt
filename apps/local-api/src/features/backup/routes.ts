/** Eingehende Tür für die wiederkehrenden Sicherungen (REQ-028). Keine Fachregel hier — nur lesen, prüfen, weiterreichen. */

import { Hono } from 'hono';
import { z } from 'zod';

import type { AppContext } from '../../context.ts';
import type { TaktEnv } from '../../http/guards.ts';
import { patchOf, readJson, toFieldErrors } from '../../http/input.ts';
import { data, fail, failValidation } from '../../http/problem.ts';
import { loadBackupStatus, restoreBackup, runBackup, updateBackupSettings } from './backup.ts';

const settingsSchema = z.object({
  keepDaily: z.number().int().min(1).max(365).optional(),
  keepWeekly: z.number().int().min(0).max(520).optional(),
  keepMonthly: z.number().int().min(0).max(240).optional(),
  warnAfterDays: z.number().int().min(1).max(365).optional(),
  extraDirectory: z.string().max(4096).nullable().optional(),
});
// Von außen sind nur diese beiden Anlässe erreichbar; die übrigen löst der Dienst selbst aus.
const runSchema = z.object({ reason: z.enum(['manual', 'exit']) });
const restoreSchema = z.object({
  fileName: z.string().min(1).max(260),
  recoveryKey: z.string().max(512).optional(),
  // Die Sicherung vor dem Wiederherstellen ist Pflicht: Ein Feld `skipSafetyBackup` wird nicht stillschweigend ignoriert, sondern abgewiesen.
}).strict();

/** Die Schemas der Anfragerümpfe; `proof:openapi` hält sie gegen die Beschreibung. */
export const REQUEST_SCHEMAS = Object.freeze({
  updateBackupSettings: settingsSchema,
  runBackup: runSchema,
  restoreBackup: restoreSchema,
});

export function createBackupRoutes(context: AppContext): Hono<TaktEnv> {
  const routes = new Hono<TaktEnv>();

  routes.get('/', async (c) => data(c, await loadBackupStatus(context)));

  routes.put('/settings', async (c) => {
    const parsed = settingsSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await updateBackupSettings(context, patchOf(parsed.data));
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/run', async (c) => {
    const parsed = runSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await runBackup(context, parsed.data.reason);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/restore', async (c) => {
    const parsed = restoreSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await restoreBackup(context, parsed.data.fileName, parsed.data.recoveryKey);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  return routes;
}

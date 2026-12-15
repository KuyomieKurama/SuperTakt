/** Eingehende Tür für Sicherung und Migration (A-20.*). */

import { Hono } from 'hono';
import { z } from 'zod';

import type { TaktEnv } from '../../http/guards.ts';
import { readJson } from '../../http/input.ts';
import { data, fail, failValidation } from '../../http/problem.ts';
import type { AppContext } from '../../context.ts';
import { exportDataArchive, importDataArchive } from './data-transfer.ts';
import { importSuperProductivity, importTodoist } from './foreign.ts';
import { openArchive, sealArchive } from './archive-seal.ts';
import { safetyBackup } from '../backup/backup.ts';

const todoistSchema = z.object({
  files: z.array(z.object({
    name: z.string().min(1).max(260),
    content: z.string().max(16 * 1024 * 1024),
  })).min(1).max(200),
  skipSafetyBackup: z.boolean().optional(),
});
// Ein Archiv einspielen heißt wiederherstellen: Die Sicherung davor ist Pflicht und nicht abschaltbar (REQ-028 A7). Ein Feld
// `skipSafetyBackup` wird abgewiesen, nicht stillschweigend ignoriert. Nur die Importe fremder Formate haben noch den Ausweg.
const archiveSchema = z.object({ archive: z.unknown(), recoveryKey: z.string().max(512).optional() }).strict();
const superProductivitySchema = z.object({
  backup: z.unknown(),
  excludeTransferred: z.boolean().default(true),
  callPattern: z.string().max(512).optional(),
  skipSafetyBackup: z.boolean().optional(),
});

export const REQUEST_SCHEMAS = Object.freeze({
  importDataArchive: archiveSchema,
  importTodoist: todoistSchema,
  importSuperProductivity: superProductivitySchema,
});

function issues(error: z.ZodError): readonly { field: string; message: string; code: string }[] {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
    code: issue.code,
  }));
}

export function createDataTransferRoutes(context: AppContext): Hono<TaktEnv> {
  const routes = new Hono<TaktEnv>();

  routes.get('/archive', async (c) => data(c, sealArchive(context, await exportDataArchive(context))));

  routes.post('/archive', async (c) => {
    const parsed = archiveSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, issues(parsed.error));
    const opened = openArchive(context, parsed.data.archive, parsed.data.recoveryKey);
    if (!opened.ok) return fail(c, opened.error);
    const safety = await safetyBackup(context, 'before-import', false);
    if (!safety.ok) return fail(c, safety.error);
    const result = await importDataArchive(context, opened.archive);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/todoist', async (c) => {
    const parsed = todoistSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, issues(parsed.error));
    const safety = await safetyBackup(context, 'before-import', parsed.data.skipSafetyBackup ?? false);
    if (!safety.ok) return fail(c, safety.error);
    const result = await importTodoist(context, parsed.data.files);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/super-productivity', async (c) => {
    const parsed = superProductivitySchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, issues(parsed.error));
    const safety = await safetyBackup(context, 'before-import', parsed.data.skipSafetyBackup ?? false);
    if (!safety.ok) return fail(c, safety.error);
    const result = await importSuperProductivity(context, parsed.data.backup, parsed.data.excludeTransferred, parsed.data.callPattern);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  return routes;
}

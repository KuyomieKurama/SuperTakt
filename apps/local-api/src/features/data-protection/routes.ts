/**
 * SuperTakt — Routen des Datenschutzes im Ruhezustand (REQ-026): Zustand, Wiederherstellungsschlüssel, Passwort.
 * Alle hinter dem Sitzungsgeheimnis; das Add-in-Token erreicht sie nicht (Routenfläche des Add-ins in `app.ts`).
 */
import { Hono } from 'hono';
import { z } from 'zod';

import type { AppContext } from '../../context.ts';
import type { TaktEnv } from '../../http/guards.ts';
import { readJson, toFieldErrors } from '../../http/input.ts';
import { data, fail, failValidation } from '../../http/problem.ts';
import {
  confirmRecoveryKey,
  protectionStatus,
  removePassword,
  renewRecoveryKey,
  setPassword,
  showRecoveryKey,
} from './data-protection.ts';

const passwordSchema = z.object({ password: z.string().min(1).max(256) });

export const REQUEST_SCHEMAS = Object.freeze({
  setDataPassword: passwordSchema,
  removeDataPassword: passwordSchema,
});

export function createDataProtectionRoutes(context: AppContext): Hono<TaktEnv> {
  const routes = new Hono<TaktEnv>();

  routes.get('/', (c) => data(c, protectionStatus(context)));

  routes.get('/recovery-key', (c) => {
    const result = showRecoveryKey(context);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/recovery-key/renew', (c) => {
    const result = renewRecoveryKey(context);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/recovery-key/confirm', (c) => {
    const result = confirmRecoveryKey(context);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.put('/password', async (c) => {
    const parsed = passwordSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await setPassword(context, parsed.data.password);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/password/remove', async (c) => {
    const parsed = passwordSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await removePassword(context, parsed.data.password);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  return routes;
}

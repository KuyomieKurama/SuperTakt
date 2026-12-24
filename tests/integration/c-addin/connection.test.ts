/** Stage C: add-in client, connection and token. Stand-ins: see support/addin.ts and support/service.ts. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { addinClient, issueToken } from '../support/addin.ts';
import { ADDIN_PANE_ORIGIN, browserFetch } from '../support/browser.ts';
import { startIntegrationService, type IntegrationService } from '../support/service.ts';

let service: IntegrationService;

beforeEach(async () => {
  service = await startIntegrationService();
});
afterEach(async () => {
  await service.stop();
});

describe('connection of the add-in', () => {
  it('works with a valid token and loads the context', async () => {
    const client = addinClient(service, await issueToken(service));

    expect(await client.checkConnection()).toEqual({ ok: true, value: true });
    const context = await client.loadContext();
    expect(context).toMatchObject({ ok: true, value: { mailAssignment: { accepted: true } } });
  });

  it('rejects an invalid token as unauthorized', async () => {
    await issueToken(service);
    const client = addinClient(service, `takt_${'x'.repeat(43)}`);

    expect(await client.checkConnection()).toMatchObject({ ok: false, kind: 'unauthorized' });
    expect(await client.loadContext()).toMatchObject({ ok: false, kind: 'unauthorized' });
  });

  it('rejects the old token once a new one was created', async () => {
    const before = await issueToken(service);
    const after = await issueToken(service);

    expect(await addinClient(service, before).checkConnection()).toMatchObject({ ok: false, kind: 'unauthorized' });
    expect(await addinClient(service, after).checkConnection()).toEqual({ ok: true, value: true });
  });

  it('gives the add-in token no access to the routes of the desktop app', async () => {
    const token = await issueToken(service);
    const asAddin = browserFetch(ADDIN_PANE_ORIGIN);
    const attempts: [string, string, unknown?][] = [
      ['GET', '/todos'],
      ['POST', '/todos', { title: 'Verwehrt' }],
      ['POST', '/timer/start', { todoId: null, stopRunning: false }],
      ['GET', '/settings'],
      ['PATCH', '/settings', { roundingMode: 'nearest' }],
      ['POST', '/token', {}],
      ['POST', '/export/runs', { templateId: null, timeEntryIds: [] }],
      ['GET', '/data-transfer/archive'],
    ];

    for (const [method, path, body] of attempts) {
      const response = await asAddin(`${service.origin}/api/v1${path}`, {
        method,
        headers: { 'X-Takt-Token': token, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      expect(response.status, `${method} ${path}`).toBe(401);
    }

    expect(service.rows('SELECT id FROM todo')).toEqual([]);
    expect(service.rows('SELECT id FROM time_entry')).toEqual([]);
    expect(service.rows('SELECT rounding_mode AS mode FROM app_setting')).toEqual([{ mode: 'up' }]);
    expect(await addinClient(service, token).checkConnection()).toEqual({ ok: true, value: true });
  });
});

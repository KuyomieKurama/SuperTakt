/**
 * The add-in client of the product against a test service. Stand-ins: Outlook and Office.js (the
 * test hands over invented mail facts), the task pane's browser (see browser.ts) and the user who
 * copies the token from SuperTakt into the add-in (the test takes it from the token route).
 */
import { createApiClient, type ApiClient, type CreateTodoRequest } from '../../../apps/outlook-addin/src/api/client.ts';
import type { MailFacts } from '../../../apps/outlook-addin/src/office/mail.ts';
import { ADDIN_PANE_ORIGIN, browserFetch } from './browser.ts';
import { call } from './http.ts';
import type { IntegrationService } from './service.ts';

/** What the settings page does: create a new add-in token, shown exactly once. */
export async function issueToken(service: IntegrationService): Promise<string> {
  const response = await call<{ token: string }>(service, 'POST', '/token', {});
  if (response.status >= 300) throw new Error(`token: ${response.status}`);
  return response.data.token;
}

export function addinClient(service: IntegrationService, token: string): ApiClient {
  return createApiClient({ baseUrl: service.origin, token: () => token, fetch: browserFetch(ADDIN_PANE_ORIGIN) });
}

export const INVENTED_MAIL: MailFacts = {
  internetMessageId: '<erfunden-1@example.invalid>',
  subject: 'Erfundene Anfrage zur Anlage',
  body: 'Guten Tag, das ist ein erfundener Text.',
  senderName: 'Erika Beispiel',
  senderAddress: 'erika@example.invalid',
  receivedAt: '2026-03-10T08:15:00Z',
};

/** The form of the task pane, filled in. */
export const FORM: CreateTodoRequest = {
  title: 'Erfundene Aufgabe aus E-Mail',
  callNumber: '1234567',
  statusId: null,
  tagIds: [],
  tagNames: [],
  note: 'Vermerk aus dem Add-in',
  dueDate: null,
  attachments: null,
};

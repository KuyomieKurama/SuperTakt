/** Plain HTTP calls with the session secret, for stage A where no product client takes part. */
import { browserFetch, UI_ORIGIN } from './browser.ts';
import { SESSION_SECRET, type IntegrationService } from './service.ts';

const uiFetch = browserFetch(UI_ORIGIN);

export async function call<T = any>(
  service: IntegrationService,
  method: string,
  path: string,
  body?: unknown,
  token: string = SESSION_SECRET,
): Promise<{ status: number; data: T }> {
  const response = await uiFetch(`${service.origin}/api/v1${path}`, {
    method,
    headers: {
      'X-Takt-Token': token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, data: text === '' ? (undefined as T) : (JSON.parse(text).data as T) };
}

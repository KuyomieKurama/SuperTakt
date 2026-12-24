/**
 * Connects the web client of the product to a test service. Stand-in: the Tauri shell, which in
 * the app hands `setConnection` the address and the session secret.
 *
 * `setConnection` is module-wide state. Every test connects anew to its own service, tests in a
 * file run one after another, and Vitest isolates files from each other.
 */
import { setConnection } from '../../../apps/web/src/api/client.ts';
import { actAsBrowser, UI_ORIGIN } from './browser.ts';
import { SESSION_SECRET, type IntegrationService } from './service.ts';

export function connectWebClient(service: IntegrationService, secret: string = SESSION_SECRET): void {
  actAsBrowser(UI_ORIGIN);
  setConnection({ baseUrl: `${service.origin}/api/v1`, headerName: 'X-Takt-Token', secret });
}

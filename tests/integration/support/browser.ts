/**
 * Stand-in for the browser engine around the two clients: Node's `fetch` plus the headers a
 * browser adds itself on a cross-origin call (`Origin`, `Sec-Fetch-Site`). `Host` is set by
 * Node from the address, exactly as a browser does. The service's checks stay switched on.
 * Not reproduced: the CORS preflight and the response check of a real browser.
 */
import { vi } from 'vitest';

/** Origin of the Tauri webview (the desktop shell is not part of this stage). */
export const UI_ORIGIN = 'tauri://localhost';
/** Origin of the Outlook task pane (Outlook is not part of this stage). */
export const ADDIN_PANE_ORIGIN = 'https://localhost:17844';

const nodeFetch = globalThis.fetch;

export function browserFetch(origin: string): typeof globalThis.fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set('Origin', origin);
    headers.set('Sec-Fetch-Site', 'cross-site');
    return nodeFetch(input, { ...init, headers });
  };
}

/** Replaces the global `fetch` the product clients use. Undo with `vi.unstubAllGlobals()`. */
export function actAsBrowser(origin: string): void {
  vi.stubGlobal('fetch', browserFetch(origin));
}

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * REQ-017 (Issue #27) — Absicherung der Add-in-CSP in `index.html`.
 *
 * `script-src` muss genau das eigene Bündel und die zwei Microsoft-Herkünfte
 * erlauben: `appsforoffice.microsoft.com` (office.js) und `ajax.aspnetcdn.com`
 * (MicrosoftAjax.js, beobachtet in Outlook Classic/win32; weitere Hosts
 * unbekannt). `frame-ancestors` und
 * `connect-src` bleiben unverändert; es gibt keine Platzhalter und kein
 * `'unsafe-eval'`/`'unsafe-inline'` in `script-src`.
 *
 * Geprüft wird die Quelle und — nur wenn vorhanden — das Bauergebnis in
 * `dist/`. Ein veraltetes `dist/` schlägt hier absichtlich an: ausgeliefert
 * wird das Bauergebnis, nicht die Quelle.
 */

const EXPECTED_SCRIPT_SRC = [
  "'self'",
  'https://appsforoffice.microsoft.com',
  'https://ajax.aspnetcdn.com',
];
const EXPECTED_CONNECT_SRC = [
  'http://127.0.0.1:17843',
  'http://localhost:17843',
  'https://appsforoffice.microsoft.com',
];
const EXPECTED_FRAME_ANCESTORS = [
  'https://outlook.office.com',
  'https://outlook.office365.com',
  'https://outlook.live.com',
];

function parseCsp(html: string): Map<string, string[]> {
  const tag = /<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/is.exec(html);
  if (!tag) throw new Error('Kein CSP-meta-Element gefunden');
  const content = /\bcontent="([^"]*)"/is.exec(tag[0]);
  if (!content?.[1]) throw new Error('CSP-meta-Element ohne content');
  const directives = new Map<string, string[]>();
  for (const part of content[1].split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    const name = tokens.shift();
    if (name === undefined) continue;
    if (directives.has(name)) throw new Error(`Direktive doppelt: ${name}`);
    directives.set(name, tokens);
  }
  return directives;
}

function resolveHtml(relative: string): string {
  return fileURLToPath(new URL(relative, import.meta.url));
}

const targets: { label: string; path: string }[] = [
  { label: 'Quelle apps/outlook-addin/index.html', path: resolveHtml('../../index.html') },
];
const builtPath = resolveHtml('../../dist/index.html');
if (existsSync(builtPath)) {
  targets.push({ label: 'Bauergebnis apps/outlook-addin/dist/index.html', path: builtPath });
}

describe.each(targets)('Add-in-CSP: $label', ({ path }) => {
  const csp = parseCsp(readFileSync(path, 'utf8'));

  it('erlaubt in script-src genau das Bündel und die zwei Microsoft-Herkünfte', () => {
    expect(csp.get('script-src')).toEqual(EXPECTED_SCRIPT_SRC);
  });

  it('enthält in script-src weder Platzhalter noch unsafe-Schlüsselwörter', () => {
    for (const token of csp.get('script-src') ?? []) {
      expect(token).not.toContain('*');
      expect(token).not.toContain('unsafe-');
    }
  });

  it('lässt connect-src unverändert', () => {
    expect(csp.get('connect-src')).toEqual(EXPECTED_CONNECT_SRC);
  });

  it('lässt frame-ancestors unverändert', () => {
    expect(csp.get('frame-ancestors')).toEqual(EXPECTED_FRAME_ANCESTORS);
  });

  it('lässt default-src auf none', () => {
    expect(csp.get('default-src')).toEqual(["'none'"]);
  });
});

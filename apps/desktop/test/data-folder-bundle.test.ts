/**
 * REQ-027 A5 — Der Datenordner `Daten` im Programmordner darf nie etwas sein, das der Installer selbst anlegt.
 *
 * Der Tauri-NSIS-Deinstaller löscht, was der Installer angelegt hat (Einzeldateien, Ressourcenunterordner per `RMDir` ohne `/r`),
 * und am Ende `RMDir "$INSTDIR"` ohne `/r`. Ein Ressourcenordner `Daten` würde mit seinem Inhalt in dieser Liste stehen und
 * beim Deinstallieren (und beim Aktualisieren, das den Programmordner überschreibt) mit angefasst. Deshalb: kein Eintrag in
 * `bundle.resources`, `externalBin` oder den `files`-Zuordnungen, dessen oberster Pfadteil `Daten` heißt.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** Entfernt `//`-Zeilenkommentare und Blockkommentare aus JSON5, ohne in Zeichenketten zu schneiden. */
function stripComments(text: string): string {
  let out = '';
  let inString = false;
  let inLine = false;
  let inBlock = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] as string;
    const next = text[i + 1];
    if (inLine) {
      if (char === '\n') {
        inLine = false;
        out += char;
      }
    } else if (inBlock) {
      if (char === '*' && next === '/') {
        inBlock = false;
        i += 1;
      }
    } else if (inString) {
      out += char;
      if (char === '\\') {
        out += next ?? '';
        i += 1;
      } else if (char === '"') {
        inString = false;
      }
    } else if (char === '"') {
      inString = true;
      out += char;
    } else if (char === '/' && next === '/') {
      inLine = true;
    } else if (char === '/' && next === '*') {
      inBlock = true;
    } else {
      out += char;
    }
  }
  return out;
}

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(stripComments(readFileSync(join(here, '..', 'src-tauri', 'tauri.conf.json'), 'utf8'))) as {
  readonly bundle: {
    readonly resources?: readonly string[] | Record<string, string>;
    readonly externalBin?: readonly string[];
    readonly windows?: { readonly nsis?: { readonly installMode?: string; readonly template?: string; readonly installerHooks?: string } };
  };
};

function firstSegment(path: string): string {
  return (path.replaceAll('\\', '/').split('/').find((part) => part !== '' && part !== '.' && part !== '..') ?? '').toLowerCase();
}

// Der Name steht dreimal: `APP_DATA_SUBFOLDER` (paths.ts), `APP_DATA_SUBFOLDER_WINDOWS` (appdata.rs) und hier. Ein Import aus
// apps/local-api ist wegen `rootDir` der Testkonfiguration nicht möglich; die beiden anderen prüfen ihren Wert gegen die Fixture.
const DATA_SUBFOLDER = 'Daten';

describe('Programmordner und Datenordner (REQ-027 A5)', () => {
  const name = DATA_SUBFOLDER.toLowerCase();

  it('kein Ressourcenziel und keine externe Binärdatei liegt unter „Daten“', () => {
    const resources = config.bundle.resources ?? [];
    const targets = Array.isArray(resources) ? resources : Object.values(resources);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of [...targets, ...(config.bundle.externalBin ?? [])]) {
      expect([target, firstSegment(target)]).not.toEqual([target, name]);
    }
  });

  it('der Installer ist der Standard-NSIS-Installer für den aktuellen Benutzer: keine eigene Vorlage, keine eigenen Hooks', () => {
    // Eine eigene Vorlage oder Hooks könnten Dateien unter $INSTDIR entfernen, die der Installer nicht angelegt hat (rekursiv).
    // Wer sie einführt, muss A5 neu belegen — dieser Test soll ihn darauf stoßen.
    expect(config.bundle.windows?.nsis?.installMode).toBe('currentUser');
    expect(config.bundle.windows?.nsis?.template).toBeUndefined();
    expect(config.bundle.windows?.nsis?.installerHooks).toBeUndefined();
  });
});

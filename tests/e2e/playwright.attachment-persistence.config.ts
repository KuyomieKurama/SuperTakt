// Takt — Ausführungskonfiguration für TP-ANH-10 Stufe 2 (T-150, `docs/testplan.md`
// Abschnitt 25): ein echter Prozess-Neustart des lokalen Dienstes, mit demselben
// Bestand.
//
// Eigene Konfiguration, nicht die Hauptreihe (`playwright.config.ts`): Diese Datei
// beendet den lokalen Dienst mitten im Testlauf und startet ihn neu
// (`support/services.ts#restartLocalApi`). Liefe das gegen die geteilte
// Ausführung der Hauptreihe, risse es jeder anderen, gleichzeitig oder danach
// laufenden Spezifikationsdatei den Dienst unter den Füßen weg — derselbe Grund,
// aus dem `web-build-smoke.spec.ts` und `version-check-live.spec.ts` eigene
// Konfigurationen brauchen.
//
// `globalSetup` startet **nur** die Oberfläche (`global-setup-attachment
// -persistence.ts`) — dieselbe Lage wie bei `TP-VER-11`/`-12`
// (`global-setup-version-check.ts`): Ein `globalSetup` läuft in einem eigenen
// Prozess, ein dort gehaltenes `ChildProcess` ist im Testprozess nicht mehr
// greifbar. Der lokale Dienst startet deshalb **innerhalb** der
// Spezifikationsdatei selbst (`test.beforeAll`), über die bereits
// exportierten `startLocalApi`/`restartLocalApi` aus `support/services.ts` —
// echter Dienst, echte Oberfläche, kein Attrappen-Server, wie in der
// Hauptreihe.
//
// Läuft nie gleichzeitig mit `playwright.config.ts`: derselbe Port (17843).
//
// Aufruf: pnpm exec playwright test -c tests/e2e/playwright.attachment-persistence.config.ts
import { defineConfig } from '@playwright/test';
import { browserUse, chromiumProjects } from './playwright.shared.ts';

export default defineConfig({
  testDir: '.',
  // REQ-062 K2: `kanban-collapse-restart.spec.ts` startet den Dienst ebenfalls mitten im Lauf neu.
  testMatch: ['attachment-persistence-live.spec.ts', 'kanban-collapse-restart.spec.ts'],

  fullyParallel: false,
  workers: 1,

  retries: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },

  forbidOnly: process.env['CI'] !== undefined,

  globalSetup: './support/global-setup-attachment-persistence.ts',

  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: '../../playwright-report-attachment-persistence' }],
  ],
  outputDir: '../../test-results-attachment-persistence',

  use: {
    ...browserUse,
    baseURL: 'http://127.0.0.1:5173',
  },

  projects: chromiumProjects,
});

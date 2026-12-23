/**
 * REQ-058 — der echte lokale Dienst (`main()` aus `apps/local-api`) auf eigenen Ports.
 *
 * Zwei Abweichungen vom Erzeugnis, beide nur über die Parameter, die `main()` für Prüfläufe anbietet
 * (`MainOptions`): freie Ports statt 17843/17844 (die Hauptreihe belegt 17843) und eine Versionsabfrage,
 * die nie nach außen geht. Start, Entsperren, Datenbank und Routen sind unverändert.
 */
import { main } from '../../../apps/local-api/src/main.ts';

await main({
  port: Number(process.env['TAKT_E2E_API_PORT']),
  taskpanePort: Number(process.env['TAKT_E2E_TASKPANE_PORT']),
  releaseSource: { latest: () => Promise.resolve({ ok: false, reason: 'unreachable' } as const) },
});

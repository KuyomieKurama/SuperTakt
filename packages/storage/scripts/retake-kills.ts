/**
 * Lange Fassung der zufälligen Abbrüche während der erneuten Übernahme aus „Takt“, gegen den wirklichen Dienst (REQ-072).
 * Aufruf: node packages/storage/scripts/retake-kills.ts [Abbrüche=50] [MB=50] [Startwert=zufällig]
 */
import { randomInt } from 'node:crypto';

import { runRetakeKills } from '../../../tests/integration/support/retake-kills.ts';

const [rounds = '50', megabytes = '50', seedText] = process.argv.slice(2);
const seed = seedText === undefined ? randomInt(2 ** 32) : Number(seedText);
console.log(`Startwert ${seed}`);
const report = await runRetakeKills({
  rounds: Number(rounds),
  bytes: Number(megabytes) * 1024 * 1024,
  seed,
  perSection: 5,
  strict: true,
  onKill: (kill) => console.log(`${kill.round}: ${kill.delayMs} ms${kill.targeted ? ' (gezielt)' : ''}, ${kill.section}, übrig: ${kill.left}`),
});
console.log(JSON.stringify({ ...report, kills: report.kills.length }, null, 2));

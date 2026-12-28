/**
 * Lange Fassung der zufälligen Abbrüche (REQ-072).
 * Aufruf: node packages/storage/scripts/random-kills.ts [Abbrüche=50] [MB=50] [Startwert=zufällig]
 */
import { randomInt } from 'node:crypto';

import { runRandomKills } from '../test/support/random-kills.ts';

const [rounds = '50', megabytes = '50', seedText] = process.argv.slice(2);
const seed = seedText === undefined ? randomInt(2 ** 32) : Number(seedText);
console.log(`Startwert ${seed}`);
const report = await runRandomKills({
  rounds: Number(rounds),
  bytes: Number(megabytes) * 1024 * 1024,
  seed,
  onKill: (kill) =>
    console.log(`${kill.round}: ${kill.delayMs} ms${kill.targeted ? ' (gezielt)' : ''}, nach ${kill.lastPoint}, ${kill.section}, Bestand ${kill.state}`),
});
console.log(JSON.stringify({ ...report, kills: report.kills.length }, null, 2));

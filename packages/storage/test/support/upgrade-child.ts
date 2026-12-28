/**
 * Ein Upgrade in einem eigenen Prozess, der sich an einer Stelle selbst hart beendet (REQ-072, U3).
 * Aufruf: node upgrade-child.ts <Datenbankdatei> <Stelle>
 * Mit der Stelle `report` läuft es durch und meldet jede erreichte Stelle in der Ausgabe.
 */
import { writeSync } from 'node:fs';

import { openConnection } from '../../src/sqlite/database.ts';
import { ALL_MIGRATIONS, runnerFor, TEST_KEY } from './old-database.ts';

const [file, killAt] = process.argv.slice(2);
if (file === undefined || killAt === undefined) throw new Error('Datei und Stelle fehlen.');

const conn = openConnection(file, { key: TEST_KEY });
if (killAt === 'content-in-wal') {
  // Eine Buchung, die beim Absturz nur im WAL steht.
  conn.exec("PRAGMA wal_autocheckpoint = 0; UPDATE todo SET title = 'nur im WAL' WHERE id = 'todo-2';");
  process.kill(process.pid, 'SIGKILL');
}
if (killAt === 'report') writeSync(1, 'start\n');
await runnerFor(conn, file, ALL_MIGRATIONS, {
  onUpgradePoint: (point) => {
    if (killAt === 'report') writeSync(1, `${point}\n`);
    if (point === killAt) process.kill(process.pid, 'SIGKILL');
  },
}).migrateToLatest();

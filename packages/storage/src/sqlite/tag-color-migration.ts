/**
 * Takt — REQ-039 T3: der Anwendungsschritt der Migration 0035 (Tag-Farbe).
 *
 * Das SQL der Migration hat zu jedem Tag, dessen Farbwert kein Paletten-Schlüssel ist, den alten Wert
 * in `tag_color_migration` festgehalten (`reason IS NULL` = noch offen). Dieser Schritt wendet die
 * **eine** Abbildungsregel an (`assignTagColors`, packages/domain/src/tag-color.ts), schreibt
 * `tag.color` und trägt Grund und neuen Schlüssel ins Protokoll ein.
 *
 * Er läuft im Migrationsläufer in **derselben Transaktion** wie das SQL (siehe `DATA_STEPS` in
 * `migration-runner.ts`) und ist für sich wiederholbar: Er fasst nur offene Zeilen an. `tag.updated_at`
 * bleibt unberührt — es ist keine Benutzeränderung.
 */
import { assignTagColors } from '@takt/domain';

import type { SqlConnection } from './database.ts';
import { text, textOrNull } from './database.ts';

export function completeTagColorMigration(conn: SqlConnection): void {
  const open = conn.prepare('SELECT tag_id FROM tag_color_migration WHERE reason IS NULL').all();
  if (open.length === 0) return;
  const openIds = new Set(open.map((row) => text(row, 'tag_id')));

  const tags = conn
    .prepare('SELECT id, color, created_at FROM tag ORDER BY created_at, id')
    .all()
    .map((row) => ({ id: text(row, 'id'), createdAt: text(row, 'created_at'), color: textOrNull(row, 'color') }));

  const updateTag = conn.prepare('UPDATE tag SET color = ? WHERE id = ?');
  const updateLog = conn.prepare(
    'UPDATE tag_color_migration SET reason = ?, new_color = ?, distributed = ? WHERE tag_id = ? AND reason IS NULL',
  );
  for (const assignment of assignTagColors(tags)) {
    if (!openIds.has(assignment.id)) continue;
    updateTag.run(assignment.color, assignment.id);
    updateLog.run(assignment.reason, assignment.color, assignment.distributed ? 1 : 0, assignment.id);
  }
}

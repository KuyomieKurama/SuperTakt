import type { Timestamp } from '@takt/domain';

import type { BackupSetting, BackupSettingPort, BackupSettingUpdate } from '../ports.ts';
import type { SqlConnection } from './database.ts';

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function toSetting(row: Record<string, unknown> | undefined): BackupSetting {
  return {
    keepDaily: Number(row?.['keep_daily'] ?? 7),
    keepWeekly: Number(row?.['keep_weekly'] ?? 4),
    keepMonthly: Number(row?.['keep_monthly'] ?? 12),
    warnAfterDays: Number(row?.['warn_after_days'] ?? 3),
    extraDirectory: text(row?.['extra_directory']),
    localVerifiedAt: text(row?.['local_verified_at']) as Timestamp | null,
    localError: text(row?.['local_error']),
    extraVerifiedAt: text(row?.['extra_verified_at']) as Timestamp | null,
    extraError: text(row?.['extra_error']),
  };
}

/** Einstellungen und Stand der Sicherungen (REQ-028). Eine Zeile, `id = 1`. */
export function createBackupSettingPort(conn: SqlConnection): BackupSettingPort {
  const read = (): BackupSetting => toSetting(conn.prepare('SELECT * FROM backup_setting WHERE id = 1').get());
  return {
    async get() {
      return read();
    },

    async update(update: BackupSettingUpdate) {
      const next = { ...read(), ...update };
      conn
        .prepare(
          `UPDATE backup_setting SET keep_daily = ?, keep_weekly = ?, keep_monthly = ?, warn_after_days = ?, extra_directory = ?
           WHERE id = 1`,
        )
        .run(next.keepDaily, next.keepWeekly, next.keepMonthly, next.warnAfterDays, next.extraDirectory);
      return read();
    },

    async recordLocal(outcome) {
      if (outcome.ok) {
        conn.prepare('UPDATE backup_setting SET local_verified_at = ?, local_error = NULL WHERE id = 1').run(outcome.at);
      } else {
        conn.prepare('UPDATE backup_setting SET local_error = ? WHERE id = 1').run(outcome.error);
      }
    },

    async recordExtra(outcome) {
      if (outcome.ok) {
        conn.prepare('UPDATE backup_setting SET extra_verified_at = ?, extra_error = NULL WHERE id = 1').run(outcome.at);
      } else {
        conn.prepare('UPDATE backup_setting SET extra_error = ? WHERE id = 1').run(outcome.error);
      }
    },

    async clearExtra() {
      conn.prepare('UPDATE backup_setting SET extra_verified_at = NULL, extra_error = NULL WHERE id = 1').run();
    },
  };
}

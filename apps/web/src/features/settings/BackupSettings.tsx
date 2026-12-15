import { Fragment, useState } from "react";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { TextField } from "../../shared/ui/FormDialog";
import { AsyncBoundary } from "../../shared/ui/AsyncBoundary";
import { Button, Card, InlineMessage } from "../../shared/ui/Primitives";
import { ServiceText } from "../../shared/ui/ServiceText";
import { chooseExportDirectory } from "../../app/connection";
import { useRefresh } from "../../app/RefreshContext";
import { useStructure } from "../../app/StructureContext";
import { useToasts } from "../../app/ToastContext";
import { useAsync, useMutation } from "../../app/useAsync";
import { formatDateTime } from "../../lib/format";
import {
  getBackups,
  restoreBackup,
  runBackupNow,
  updateBackupSettings,
  type BackupListEntry,
  type BackupStatus,
  type BackupWarning,
} from "./api";
import { backupTexts } from "./backupTexts";

function warningText(warning: BackupWarning, status: BackupStatus): string {
  const text = backupTexts();
  switch (warning) {
    case "never":
      return text.warnNever;
    case "local-failed":
      return text.warnLocalFailed;
    case "local-overdue":
      return text.warnOverdue(status.warnAfterDays);
    case "extra-failed":
      return text.warnExtraFailed;
  }
}

/** Zahlenfeld als Text: leer oder ungültig heißt „nicht ändern“; die Grenzen prüft der Dienst. */
function toInteger(value: string): number | undefined {
  return /^\d{1,4}$/.test(value.trim()) ? Number(value.trim()) : undefined;
}

/** Einstellungen → Daten: wiederkehrende, verschlüsselte Sicherungen (REQ-028). */
export function BackupSettings() {
  const text = backupTexts();
  const loaded = useAsync(getBackups, []);
  /* Erst mit dem Stand steht die Kopfaktion („Jetzt sichern“) fest; bis dahin zeigt die Karte Titel und Platzhalter. */
  if (loaded.state.status !== "ready") {
    return (
      <Card title={text.title}>
        <AsyncBoundary state={loaded.state} label={text.title} rows={4} onRetry={loaded.reload}>
          {() => null}
        </AsyncBoundary>
      </Card>
    );
  }
  return <BackupBody status={loaded.state.value} replace={loaded.replace} reload={loaded.reload} />;
}

function BackupBody({
  status,
  replace,
  reload,
}: {
  readonly status: BackupStatus;
  readonly replace: (status: BackupStatus) => void;
  readonly reload: () => void;
}) {
  const text = backupTexts();
  const toasts = useToasts();
  const structure = useStructure();
  const { bump } = useRefresh();
  const mutation = useMutation();
  const [extra, setExtra] = useState(status.extraDirectory ?? "");
  const [keepDaily, setKeepDaily] = useState(String(status.keepDaily));
  const [keepWeekly, setKeepWeekly] = useState(String(status.keepWeekly));
  const [keepMonthly, setKeepMonthly] = useState(String(status.keepMonthly));
  const [warnAfterDays, setWarnAfterDays] = useState(String(status.warnAfterDays));
  const [pickerNote, setPickerNote] = useState<string | null>(null);
  const [toRestore, setToRestore] = useState<BackupListEntry | null>(null);
  const [recoveryKey, setRecoveryKey] = useState("");

  if (!status.available) {
    return (
      <Card title={text.title}>
        <p className="field__hint">{text.unavailable}</p>
      </Card>
    );
  }

  const backupNow = (): void => {
    void mutation.run(async () => {
      const result = await runBackupNow();
      if (result.extra === "failed") toasts.failure(text.backupExtraFailed);
      else toasts.success(text.backupDone);
      reload();
    });
  };

  const saveSettings = (extraDirectory: string | null): void => {
    void mutation.run(async () => {
      const next = await updateBackupSettings({
        ...(toInteger(keepDaily) === undefined ? {} : { keepDaily: toInteger(keepDaily) as number }),
        ...(toInteger(keepWeekly) === undefined ? {} : { keepWeekly: toInteger(keepWeekly) as number }),
        ...(toInteger(keepMonthly) === undefined ? {} : { keepMonthly: toInteger(keepMonthly) as number }),
        ...(toInteger(warnAfterDays) === undefined ? {} : { warnAfterDays: toInteger(warnAfterDays) as number }),
        extraDirectory,
      });
      replace(next);
      setExtra(next.extraDirectory ?? "");
      toasts.success(text.saved);
    });
  };

  const pickFolder = (): void => {
    setPickerNote(null);
    void chooseExportDirectory(extra.trim() === "" ? null : extra.trim())
      .then((choice) => {
        if (choice.outcome === "chosen") setExtra(choice.path);
        else if (choice.outcome === "unavailable") setPickerNote(choice.reason);
      })
      .catch(() => setPickerNote(text.backupFailed));
  };

  const restore = (): void => {
    if (toRestore === null) return;
    void mutation.run(async () => {
      await restoreBackup(toRestore.name, recoveryKey);
      setToRestore(null);
      setRecoveryKey("");
      structure.reload();
      bump();
      toasts.success(text.restored);
      reload();
    });
  };

  return (
    <Card
      title={text.title}
      description={text.lead}
      actions={
        <Button variant="primary" iconStart="download" loading={mutation.busy} onClick={backupNow}>
          {text.backupNow}
        </Button>
      }
    >
      {status.warnings.length === 0 ? null : (
        <InlineMessage tone="warning" title={text.warningsTitle}>
          <ul>
            {status.warnings.map((warning) => <li key={warning}>{warningText(warning, status)}</li>)}
          </ul>
        </InlineMessage>
      )}

      <dl className="facts facts--aligned">
        <dt>{text.localLabel}</dt>
        <dd>
          {status.localVerifiedAt === null ? text.neverVerified : text.verifiedAt(formatDateTime(status.localVerifiedAt))}
          {status.localError === null ? null : (
            <p className="field__hint"><ServiceText text={status.localError} /></p>
          )}
        </dd>
        <dt>{text.extraLabel}</dt>
        <dd>
          {status.extraDirectory === null
            ? text.extraNone
            : status.extraVerifiedAt === null
              ? text.neverVerified
              : text.verifiedAt(formatDateTime(status.extraVerifiedAt))}
          {status.extraError === null ? null : (
            <p className="field__hint"><ServiceText text={status.extraError} /></p>
          )}
        </dd>
      </dl>

      <section className="form-section">
        <h4 className="form-section__title">{text.extraTitle}</h4>
        <p className="form-section__lead">{text.extraHint}</p>
        <TextField label={text.extraField} value={extra} onChange={setExtra} maxLength={4096} disabled={mutation.busy} />
        {pickerNote === null ? null : <p className="field__hint">{pickerNote}</p>}
        <div className="data-transfer__actions">
          <Button iconStart="folder-open" disabled={mutation.busy} onClick={pickFolder}>{text.chooseFolder}</Button>
          <Button disabled={mutation.busy} onClick={() => saveSettings(extra.trim() === "" ? null : extra.trim())}>{text.save}</Button>
          {status.extraDirectory === null ? null : (
            <Button disabled={mutation.busy} onClick={() => saveSettings(null)}>{text.removeExtra}</Button>
          )}
        </div>
      </section>

      <section className="form-section">
        <h4 className="form-section__title">{text.retentionTitle}</h4>
        <p className="form-section__lead">{text.retentionHint}</p>
        <div className="field-row">
          <TextField label={text.keepDaily} type="number" value={keepDaily} onChange={setKeepDaily} disabled={mutation.busy} />
          <TextField label={text.keepWeekly} type="number" value={keepWeekly} onChange={setKeepWeekly} disabled={mutation.busy} />
        </div>
        <div className="field-row">
          <TextField label={text.keepMonthly} type="number" value={keepMonthly} onChange={setKeepMonthly} disabled={mutation.busy} />
          <TextField label={text.warnAfterDays} type="number" value={warnAfterDays} onChange={setWarnAfterDays} disabled={mutation.busy} />
        </div>
        <div className="data-transfer__actions">
          <Button disabled={mutation.busy} onClick={() => saveSettings(status.extraDirectory)}>{text.save}</Button>
        </div>
      </section>

      <section className="form-section">
        <h4 className="form-section__title">{text.listTitle}</h4>
        {status.backups.length === 0 ? (
          <p className="field__hint">{text.listEmpty}</p>
        ) : (
          <dl className="facts facts--aligned">
            {status.backups.map((entry) => (
              <Fragment key={entry.name}>
                <dt>{formatDateTime(entry.takenAt)}</dt>
                <dd className="facts__with-action">
                  <span>{text.size(entry.bytes)}</span>
                  <Button size="sm" disabled={mutation.busy} aria-label={`${text.restore} – ${formatDateTime(entry.takenAt)}`} onClick={() => setToRestore(entry)}>{text.restore}</Button>
                </dd>
              </Fragment>
            ))}
          </dl>
        )}
        <p className="field__hint">{text.external}</p>
      </section>

      {mutation.error === null ? null : (
        <InlineMessage tone="danger" title={text.backupFailed}>
          <ServiceText text={mutation.error} fromService={mutation.errorFromService} />
        </InlineMessage>
      )}

      <ConfirmDialog
        open={toRestore !== null}
        tone="danger"
        title={text.restoreTitle}
        description={toRestore === null ? "" : text.restoreLead(formatDateTime(toRestore.takenAt))}
        consequence={
          <>
            <p>{text.restoreConsequence}</p>
            <TextField label={text.restoreKey} value={recoveryKey} onChange={setRecoveryKey} maxLength={512} disabled={mutation.busy} />
          </>
        }
        acknowledgeLabel={text.restoreAcknowledge}
        confirmLabel={text.restoreConfirm}
        busy={mutation.busy}
        onConfirm={restore}
        onCancel={() => setToRestore(null)}
      />
    </Card>
  );
}

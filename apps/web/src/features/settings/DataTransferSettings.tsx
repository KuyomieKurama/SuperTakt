import { DEFAULT_IMPORT_CALL_PATTERN } from "@takt/domain";
import { useRef, useState } from "react";
import { TextField } from "../../shared/ui/FormDialog";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Button, Card, InlineMessage } from "../../shared/ui/Primitives";
import { useRefresh } from "../../app/RefreshContext";
import { useStructure } from "../../app/StructureContext";
import { useToasts } from "../../app/ToastContext";
import { useMutation } from "../../app/useAsync";
import {
  exportDataArchive,
  importDataArchive,
  importSuperProductivity,
  importTodoistFiles,
  type DataImportSummary,
} from "./api";
import { ServiceText } from "../../shared/ui/ServiceText";
import { settingsTexts } from "./texts";
import { backupTexts } from "./backupTexts";
/* Daten — Sicherung, Wiederherstellung und Fremdimport                 */

function saveJsonFile(value: unknown): void {
  const stamp = new Date().toISOString().replaceAll(":", "-").replace(/\.\d{3}Z$/, "Z");
  const blob = new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `takt-datensicherung-${stamp}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

type TransferSource = "archive" | "todoist" | "superProductivity";

function ImportResult({ result }: { readonly result: DataImportSummary | null }) {
  if (result === null) return null;
  return (
    <InlineMessage tone={result.warnings.length === 0 ? "success" : "warning"} title={settingsTexts().importDone}>
      <p>{settingsTexts().importCounts(result.todos, result.projects, result.tags, result.timeEntries)}</p>
      {result.rejectedTimeEntries > 0 ? <p>{settingsTexts().importRejectedOver24h(result.rejectedTimeEntries)}</p> : null}
      {result.warnings.length === 0 ? null : (
        <ul>{result.warnings.map((warning, index) => <li key={index}><ServiceText text={warning} /></li>)}</ul>
      )}
    </InlineMessage>
  );
}

export function DataTransferSettings() {
  const structure = useStructure();
  const { bump } = useRefresh();
  const toasts = useToasts();
  const mutation = useMutation();
  const text = settingsTexts();
  const archiveInput = useRef<HTMLInputElement>(null);
  const todoistInput = useRef<HTMLInputElement>(null);
  const superProductivityInput = useRef<HTMLInputElement>(null);
  const [excludeTransferred, setExcludeTransferred] = useState(true);
  const [callPattern, setCallPattern] = useState(() => {
    try { return localStorage.getItem('supertakt.import.callPattern') ?? DEFAULT_IMPORT_CALL_PATTERN; }
    catch { return DEFAULT_IMPORT_CALL_PATTERN; }
  });
  const changeCallPattern = (value: string): void => {
    setCallPattern(value);
    try { localStorage.setItem('supertakt.import.callPattern', value); } catch { /* Remains editable for this import. */ }
  };
  const [pendingArchive, setPendingArchive] = useState<unknown | null>(null);
  const [restoreKey, setRestoreKey] = useState("");
  const [skipSafetyBackup, setSkipSafetyBackup] = useState(false);
  const [result, setResult] = useState<DataImportSummary | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  /* Welcher Abschnitt zuletzt etwas ausgelöst hat: Fehler und Ergebnis stehen unter ihm (REQ-032). */
  const [source, setSource] = useState<TransferSource | null>(null);

  const refreshAfterImport = (summary: DataImportSummary): void => {
    setResult(summary);
    structure.reload();
    bump();
    toasts.success(settingsTexts().dataImported);
  };

  const exportArchive = (): void => {
    setSource("archive");
    setFileError(null);
    void mutation.run(async () => {
      saveJsonFile(await exportDataArchive());
      toasts.success(settingsTexts().backupCreated);
    });
  };

  const readJson = async (file: File): Promise<unknown> => JSON.parse(await file.text()) as unknown;

  const chooseArchive = (files: FileList | null): void => {
    const file = files?.[0];
    if (file === undefined) return;
    setSource("archive");
    setFileError(null);
    void readJson(file).then(setPendingArchive).catch(() => setFileError(settingsTexts().invalidJson));
  };

  const restoreArchive = (): void => {
    if (pendingArchive === null) return;
    setSource("archive");
    void mutation.run(async () => {
      const summary = await importDataArchive(pendingArchive, restoreKey);
      setPendingArchive(null);
      setRestoreKey("");
      refreshAfterImport(summary);
    });
  };

  const chooseTodoist = (files: FileList | null): void => {
    if (files === null || files.length === 0) return;
    setSource("todoist");
    setFileError(null);
    void mutation.run(async () => {
      const selected = await Promise.all([...files].map(async (file) => ({ name: file.name, content: await file.text() })));
      refreshAfterImport(await importTodoistFiles(selected, skipSafetyBackup));
    });
  };

  const chooseSuperProductivity = (files: FileList | null): void => {
    const file = files?.[0];
    if (file === undefined) return;
    setSource("superProductivity");
    setFileError(null);
    void mutation.run(async () => refreshAfterImport(await importSuperProductivity(await readJson(file), excludeTransferred, callPattern, skipSafetyBackup)));
  };

  /* Fehler und Ergebnis stehen unmittelbar unter dem Abschnitt, der sie ausgelöst hat. */
  const feedback = (which: TransferSource) =>
    source !== which ? null : (
      <>
        {fileError === null && mutation.error === null ? null : (
          <InlineMessage tone="danger" title={text.fileFailed}>
            {fileError ?? <ServiceText text={mutation.error ?? ""} fromService={mutation.errorFromService} />}
          </InlineMessage>
        )}
        <ImportResult result={result} />
      </>
    );

  return (
    <>
      <Card
        title={text.backupTitle}
        description={text.backupLead}
        actions={
          <Button variant="primary" iconStart="download" loading={mutation.busy} onClick={exportArchive}>{text.downloadBackup}</Button>
        }
      >
        <p className="field__hint">{text.backupHint}</p>
        <section className="form-section">
          <h4 className="form-section__title">{text.restoreSection}</h4>
          <TextField
            label={text.restoreRecoveryKey}
            value={restoreKey}
            onChange={setRestoreKey}
            maxLength={512}
            disabled={mutation.busy}
            hint={text.restoreRecoveryKeyHint}
          />
          <label className="choice__option choice__option--sm">
            <input type="checkbox" checked={skipSafetyBackup} disabled={mutation.busy} onChange={event => setSkipSafetyBackup(event.target.checked)} />
            <span>{backupTexts().skipSafety}</span>
          </label>
          <div className="data-transfer__actions">
            <Button iconStart="folder-open" disabled={mutation.busy} onClick={() => archiveInput.current?.click()}>{text.restoreBackup}</Button>
            <input ref={archiveInput} className="data-transfer__input" type="file" accept="application/json,.json" onChange={(event) => { chooseArchive(event.currentTarget.files); event.currentTarget.value = ""; }} />
          </div>
        </section>
        {feedback("archive")}
      </Card>

      <Card title={text.todoistTitle} description={text.addsToData}>
        <p className="field__hint">{text.todoistHint}</p>
        <div className="data-transfer__actions">
          <Button iconStart="folder-open" disabled={mutation.busy} onClick={() => todoistInput.current?.click()}>{text.chooseTodoist}</Button>
          <input ref={todoistInput} className="data-transfer__input" type="file" accept="text/csv,.csv" multiple onChange={(event) => { chooseTodoist(event.currentTarget.files); event.currentTarget.value = ""; }} />
        </div>
        {feedback("todoist")}
      </Card>

      <Card title={text.superProductivityTitle} description={text.addsToData}>
        <p className="field__hint">{text.superProductivityHint} {text.outlookBridgeHint}</p>
        <TextField
          label={text.callPattern}
          value={callPattern}
          onChange={changeCallPattern}
          maxLength={512}
          disabled={mutation.busy}
          hint={text.callPatternHint}
        />
        <div className="field">
          <label className="choice__option choice__option--sm">
            <input type="checkbox" checked={excludeTransferred} disabled={mutation.busy} onChange={event => setExcludeTransferred(event.target.checked)} />
            <span>{text.excludeTransferred}</span>
          </label>
          <p className="field__hint">{text.excludeTransferredHint}</p>
        </div>
        <div className="data-transfer__actions">
          <Button iconStart="folder-open" disabled={mutation.busy} onClick={() => superProductivityInput.current?.click()}>{text.chooseSuperProductivity}</Button>
          <input ref={superProductivityInput} className="data-transfer__input" type="file" accept="application/json,.json" onChange={(event) => { chooseSuperProductivity(event.currentTarget.files); event.currentTarget.value = ""; }} />
        </div>
        {feedback("superProductivity")}
      </Card>

      <ConfirmDialog
        open={pendingArchive !== null}
        tone="danger"
        title={text.restoreTitle}
        description={text.restoreLead}
        consequence={text.restoreConsequence}
        acknowledgeLabel={text.restoreAcknowledge}
        confirmLabel={text.replaceData}
        busy={mutation.busy}
        onConfirm={restoreArchive}
        onCancel={() => setPendingArchive(null)}
      />
    </>
  );
}

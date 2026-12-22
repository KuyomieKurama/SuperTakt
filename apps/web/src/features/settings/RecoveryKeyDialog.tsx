import { useState } from "react";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Button, InlineMessage } from "../../shared/ui/Primitives";
import { useMutation } from "../../app/useAsync";
import { useToasts } from "../../app/ToastContext";
import { confirmRecoveryKey, type DataProtectionStatus } from "./api";
import { settingsTexts } from "./texts";

/** Druckt den Schlüssel in einem eigenen, leeren Fenster; nichts davon bleibt in der Anwendung stehen. */
function printKey(recoveryKey: string, title: string): void {
  const frame = window.open("", "_blank", "width=640,height=480");
  if (frame === null) return;
  const safe = recoveryKey.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
  const heading = title.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
  frame.document.write(`<!doctype html><title>${heading}</title><h1 style="font:600 18px sans-serif">${heading}</h1><p style="font:600 22px monospace;letter-spacing:.08em;word-break:break-all">${safe}</p>`);
  frame.document.close();
  frame.focus();
  frame.print();
}

/**
 * Zeigt den Wiederherstellungsschlüssel genau so lange, wie der Dialog offen ist (REQ-020 E5, D5), und verlangt die
 * ausdrückliche Bestätigung „abgelegt“. „Später“ schließt nur diesen Dialog; der Zustand bleibt „nicht abgelegt“. Der Schlüssel liegt nur im Zustand dieses Dialogs: nicht in der Adresse, nicht
 * im Speicher des Browsers, nicht im Protokoll.
 */
export function RecoveryKeyDialog({
  recoveryKey,
  replacesEarlier = false,
  onConfirmed,
  onLater,
}: {
  readonly recoveryKey: string | null;
  /** Ein früherer, nicht bestätigter Schlüssel ist durch diesen ersetzt worden. */
  readonly replacesEarlier?: boolean;
  readonly onConfirmed: (status: DataProtectionStatus) => void;
  readonly onLater: () => void;
}) {
  const text = settingsTexts();
  const toasts = useToasts();
  const mutation = useMutation();
  const [copied, setCopied] = useState(false);

  const copy = (): void => {
    if (recoveryKey === null) return;
    void navigator.clipboard.writeText(recoveryKey).then(() => {
      setCopied(true);
      toasts.success(text.recoveryCopied);
    }, () => undefined);
  };

  return (
    <ConfirmDialog
      open={recoveryKey !== null}
      tone="danger"
      title={text.recoveryDialogTitle}
      description={
        <>
          <p>{text.recoveryDialogLead}</p>
          {replacesEarlier ? <p className="field__hint">{text.recoveryReplacesEarlier}</p> : null}
          <p className="field__hint">{text.recoveryKeyLabel}</p>
          <p
            className="recovery-key"
            aria-label={text.recoveryKeyLabel}
            style={{ fontFamily: "monospace", fontWeight: 600, fontSize: "1.25em", letterSpacing: "0.08em", wordBreak: "break-all", userSelect: "all" }}
          >
            {recoveryKey}
          </p>
          <div className="data-transfer__actions">
            <Button iconStart="copy" onClick={copy}>{copied ? text.recoveryCopied : text.recoveryCopy}</Button>
            <Button iconStart="download" onClick={() => recoveryKey !== null && printKey(recoveryKey, text.recoveryDialogTitle)}>{text.recoveryPrint}</Button>
          </div>
          <p className="field__hint">{text.recoveryLaterHint}</p>
          {mutation.error === null ? null : <InlineMessage tone="danger" title={mutation.error} />}
        </>
      }
      consequence={text.recoveryDialogConsequence}
      acknowledgeLabel={text.recoveryAcknowledge}
      confirmLabel={text.recoveryConfirm}
      cancelLabel={text.recoveryLater}
      busy={mutation.busy}
      onConfirm={() => {
        void mutation.run(async () => {
          const status = await confirmRecoveryKey();
          toasts.success(text.recoveryConfirmed);
          onConfirmed(status);
        });
      }}
      onCancel={onLater}
    />
  );
}

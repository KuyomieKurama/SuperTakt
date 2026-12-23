import { useEffect, useState } from "react";
import { ConfirmDialog } from "../../shared/ui/ConfirmDialog";
import { Button, InlineMessage } from "../../shared/ui/Primitives";
import { useMutation } from "../../app/useAsync";
import { useToasts } from "../../app/ToastContext";
import { confirmRecoveryKey, type DataProtectionStatus } from "./api";
import { printRecoveryKey } from "./printRecoveryKey";
import { settingsTexts } from "./texts";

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
  const [printFailed, setPrintFailed] = useState(false);
  // The component stays mounted between two showings; an old failure must not come back.
  useEffect(() => setPrintFailed(false), [recoveryKey]);

  const copy = (): void => {
    if (recoveryKey === null) return;
    void navigator.clipboard.writeText(recoveryKey).then(() => {
      setCopied(true);
      toasts.success(text.recoveryCopied);
    }, () => undefined);
  };

  const print = (): void => {
    if (recoveryKey === null) return;
    setPrintFailed(!printRecoveryKey(recoveryKey, text.recoveryDialogTitle));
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
            <Button iconStart="download" onClick={print}>{text.recoveryPrint}</Button>
          </div>
          {printFailed ? <InlineMessage className="recovery-key__print-error" tone="danger" title={text.recoveryPrintFailed}>{text.recoveryPrintFailedWayOut}</InlineMessage> : null}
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

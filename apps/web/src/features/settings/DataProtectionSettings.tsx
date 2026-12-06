import { useState } from "react";
import { PasswordField } from "./PasswordField";
import { Button, Card, InlineMessage } from "../../shared/ui/Primitives";
import { ServiceText } from "../../shared/ui/ServiceText";
import { AsyncBoundary } from "../../shared/ui/AsyncBoundary";
import { useAsync, useMutation } from "../../app/useAsync";
import { useToasts } from "../../app/ToastContext";
import {
  getDataProtection,
  removeDataPassword,
  renewRecoveryKey,
  setDataPassword,
  showRecoveryKey,
  type DataProtectionStatus,
} from "./api";
import { RecoveryKeyDialog } from "./RecoveryKeyDialog";
import { recoveryKeyIsDue, recoveryKeyReplacesEarlier } from "./recoveryPrompt";
import { settingsTexts } from "./texts";

/** Einstellungen → Daten: Zustand der Verschlüsselung, Wiederherstellungsschlüssel, Passwort (REQ-026). */
export function DataProtectionSettings() {
  const text = settingsTexts();
  const toasts = useToasts();
  const mutation = useMutation();
  const loaded = useAsync(getDataProtection, []);
  const [shownKey, setShownKey] = useState<string | null>(null);
  const [replacesEarlier, setReplacesEarlier] = useState(false);
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");

  const replace = (status: DataProtectionStatus): void => loaded.replace(status);

  return (
    <Card title={text.protectionTitle}>
      <AsyncBoundary state={loaded.state} label={text.protectionTitle} rows={3} onRetry={loaded.reload}>
        {(status) => (
          <>
            <p className="field__hint">{text.protectionLead}</p>
            <p>{status.keystoreAvailable ? text.protectionKeystore : text.protectionNoKeystore}</p>
            <p>{status.passwordSet ? text.protectionPasswordOn : text.protectionPasswordOff}</p>
            <p>{status.recoveryConfirmed ? text.protectionRecoveryDone : text.protectionRecoveryOpen}</p>
            <p className="field__hint">{text.protectionBitlocker}</p>

            <div className="data-transfer__actions">
              {recoveryKeyIsDue(status) ? (
                <Button
                  variant="primary"
                  disabled={mutation.busy}
                  onClick={() =>
                    void mutation.run(async () => {
                      const earlier = recoveryKeyReplacesEarlier(status);
                      setShownKey((await showRecoveryKey()).recoveryKey);
                      setReplacesEarlier(earlier);
                    })
                  }
                >
                  {text.showRecoveryKey}
                </Button>
              ) : null}
              <Button
                disabled={mutation.busy}
                onClick={() =>
                  void mutation.run(async () => {
                    setShownKey((await renewRecoveryKey()).recoveryKey);
                    setReplacesEarlier(recoveryKeyReplacesEarlier(status));
                    toasts.success(text.recoveryRenewed);
                    loaded.reload();
                  })
                }
              >
                {text.renewRecoveryKey}
              </Button>
            </div>

            <PasswordField label={text.passwordNew} value={password} onChange={setPassword} hint={text.passwordHint} disabled={mutation.busy} autoComplete="new-password" />
            <Button
              disabled={mutation.busy || password === ""}
              onClick={() =>
                void mutation.run(async () => {
                  replace(await setDataPassword(password));
                  setPassword("");
                  toasts.success(text.passwordSaved);
                })
              }
            >
              {status.passwordSet ? text.passwordChange : text.passwordSet}
            </Button>

            {status.passwordSet && status.keystoreAvailable ? (
              <>
                <PasswordField label={text.passwordCurrent} value={current} onChange={setCurrent} hint={text.passwordRemoveHint} disabled={mutation.busy} autoComplete="current-password" />
                <Button
                  variant="danger"
                  disabled={mutation.busy || current === ""}
                  onClick={() =>
                    void mutation.run(async () => {
                      replace(await removeDataPassword(current));
                      setCurrent("");
                      toasts.success(text.passwordRemoved);
                    })
                  }
                >
                  {text.passwordRemove}
                </Button>
              </>
            ) : null}

            {mutation.error === null ? null : (
              <InlineMessage tone="danger" title={mutation.error}>
                <ServiceText text={mutation.error} fromService={mutation.errorFromService} />
              </InlineMessage>
            )}
          </>
        )}
      </AsyncBoundary>
      <RecoveryKeyDialog
        recoveryKey={shownKey}
        replacesEarlier={replacesEarlier}
        onConfirmed={(status) => {
          setShownKey(null);
          replace(status);
        }}
        onLater={() => {
          setShownKey(null);
          loaded.reload();
        }}
      />
    </Card>
  );
}

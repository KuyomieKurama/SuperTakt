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
  const [currentPassword, setCurrentPassword] = useState("");

  const replace = (status: DataProtectionStatus): void => loaded.replace(status);

  const status = loaded.state.status === "ready" ? loaded.state.value : null;

  const showKey = (current: DataProtectionStatus): void =>
    void mutation.run(async () => {
      const earlier = recoveryKeyReplacesEarlier(current);
      setShownKey((await showRecoveryKey()).recoveryKey);
      setReplacesEarlier(earlier);
    });

  return (
    <Card
      title={text.protectionTitle}
      description={text.protectionLead}
      actions={
        status !== null && recoveryKeyIsDue(status) ? (
          <Button variant="primary" disabled={mutation.busy} onClick={() => showKey(status)}>
            {text.showRecoveryKey}
          </Button>
        ) : undefined
      }
    >
      <AsyncBoundary state={loaded.state} label={text.protectionTitle} rows={3} onRetry={loaded.reload}>
        {(current) => (
          <>
            <dl className="facts facts--aligned">
              <dt>{text.protectionKeystoreLabel}</dt>
              <dd>{current.keystoreAvailable ? text.protectionKeystore : text.protectionNoKeystore}</dd>
              <dt>{text.protectionPasswordLabel}</dt>
              <dd>{current.passwordSet ? text.protectionPasswordOn : text.protectionPasswordOff}</dd>
              <dt>{text.protectionRecoveryLabel}</dt>
              <dd>{current.recoveryConfirmed ? text.protectionRecoveryDone : text.protectionRecoveryOpen}</dd>
            </dl>
            <p className="field__hint">{text.protectionBitlocker}</p>

            <div className="data-transfer__actions">
              <Button
                disabled={mutation.busy}
                onClick={() =>
                  void mutation.run(async () => {
                    setShownKey((await renewRecoveryKey()).recoveryKey);
                    setReplacesEarlier(recoveryKeyReplacesEarlier(current));
                    toasts.success(text.recoveryRenewed);
                    loaded.reload();
                  })
                }
              >
                {text.renewRecoveryKey}
              </Button>
            </div>

            <section className="form-section">
              <h4 className="form-section__title">{text.passwordSection}</h4>
              <PasswordField label={text.passwordNew} value={password} onChange={setPassword} hint={text.passwordHint} disabled={mutation.busy} autoComplete="new-password" />
              <div className="data-transfer__actions">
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
                  {current.passwordSet ? text.passwordChange : text.passwordSet}
                </Button>
              </div>

              {current.passwordSet && current.keystoreAvailable ? (
                <>
                  <PasswordField label={text.passwordCurrent} value={currentPassword} onChange={setCurrentPassword} hint={text.passwordRemoveHint} disabled={mutation.busy} autoComplete="current-password" />
                  <div className="data-transfer__actions">
                    <Button
                      variant="danger"
                      disabled={mutation.busy || currentPassword === ""}
                      onClick={() =>
                        void mutation.run(async () => {
                          replace(await removeDataPassword(currentPassword));
                          setCurrentPassword("");
                          toasts.success(text.passwordRemoved);
                        })
                      }
                    >
                      {text.passwordRemove}
                    </Button>
                  </div>
                </>
              ) : null}
            </section>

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

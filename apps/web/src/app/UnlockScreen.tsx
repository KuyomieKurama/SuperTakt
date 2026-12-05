import { useId, useState, type FormEvent } from "react";
import type { ShellLock, UnlockKind } from "@takt/desktop/shell";
import { Button, Card, InlineMessage } from "../shared/ui/Primitives";
import { appTexts } from "./texts";

export interface UnlockScreenProps {
  readonly lock: ShellLock;
  /** Reicht die Eingabe an die Hülle. Wirft nur, wenn sie nicht übergeben werden konnte. */
  readonly onUnlock: (kind: UnlockKind, secret: string) => Promise<void>;
  /** Die Eingabe ist übergeben: neu verbinden und nachsehen, ob der Dienst läuft oder `lock.error` steht. */
  readonly onUnlocked: () => void;
  readonly onQuit: () => void | Promise<void>;
}

/**
 * Der Datenbestand wartet auf ein Passwort oder einen Wiederherstellungsschlüssel (REQ-026, D3/D5).
 *
 * Die Eingabe bleibt in diesem Bauteil und in dem einen Aufruf an die Hülle: nicht im Speicher des Browsers, nicht in
 * einer Adresse, nicht in einem Protokoll. Nach dem Absenden wird das Feld geleert, auch bei einem Fehlschlag.
 * Ob die Eingabe stimmt, weiß nur der Dienst; die Oberfläche prüft nur, was sie selbst wissen kann (leer, zu kurz,
 * zwei Eingaben verschieden).
 */
export function UnlockScreen({ lock, onUnlock, onUnlocked, onQuit }: UnlockScreenProps) {
  const t = appTexts().unlock;
  const fieldId = useId();
  const repeatId = useId();
  const [useRecovery, setUseRecovery] = useState(!lock.create && !lock.password && lock.recovery);
  const [secret, setSecret] = useState("");
  const [repeat, setRepeat] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const kind: UnlockKind = lock.create ? "password_new" : useRecovery ? "recovery" : "password";
  const error = localError ?? lock.error;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (busy) return;
    if (secret.trim() === "") {
      setLocalError(t.empty);
      return;
    }
    if (kind === "password_new") {
      if ([...secret].length < lock.minPasswordChars) {
        setLocalError(t.tooShort(lock.minPasswordChars));
        return;
      }
      if (secret !== repeat) {
        setLocalError(t.mismatch);
        return;
      }
    }
    setLocalError(null);
    setBusy(true);
    const value = secret;
    setSecret("");
    setRepeat("");
    void onUnlock(kind, value)
      .then(() => {
        onUnlocked();
      })
      .catch((cause: unknown) => {
        setLocalError(cause instanceof Error && cause.message !== "" ? cause.message : typeof cause === "string" ? cause : t.failed);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <div className="boot">
      <Card title={lock.create ? t.createTitle : t.title}>
        <form onSubmit={submit} autoComplete="off">
          <p className="boot__text">
            {lock.create ? t.createText : useRecovery ? t.recoveryText : t.passwordText}
          </p>
          {lock.create ? <p className="boot__text">{t.createWarning}</p> : null}
          <div className="field">
            <label className="field__label" htmlFor={fieldId}>
              {kind === "recovery" ? t.recoveryKey : t.password}
            </label>
            <input
              id={fieldId}
              className="field__input"
              type={kind === "recovery" ? "text" : "password"}
              value={secret}
              autoComplete={kind === "recovery" ? "off" : kind === "password_new" ? "new-password" : "current-password"}
              autoCapitalize="off"
              spellCheck={false}
              disabled={busy}
              autoFocus
              onChange={(event) => {
                setSecret(event.target.value);
              }}
            />
          </div>
          {kind === "password_new" ? (
            <div className="field">
              <label className="field__label" htmlFor={repeatId}>
                {t.passwordRepeat}
              </label>
              <input
                id={repeatId}
                className="field__input"
                type="password"
                value={repeat}
                autoComplete="new-password"
                disabled={busy}
                onChange={(event) => {
                  setRepeat(event.target.value);
                }}
              />
            </div>
          ) : null}
          {error === null ? null : (
            <div role="alert">
              <InlineMessage tone="danger" title={error} />
            </div>
          )}
          <div className="boot__actions">
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? t.working : lock.create ? t.submitCreate : t.submit}
            </Button>
            {!lock.create && lock.password && lock.recovery ? (
              <Button
                variant="ghost"
                type="button"
                disabled={busy}
                onClick={() => {
                  setUseRecovery(!useRecovery);
                  setSecret("");
                  setLocalError(null);
                }}
              >
                {useRecovery ? t.usePassword : t.useRecovery}
              </Button>
            ) : null}
            <Button variant="ghost" type="button" onClick={() => void onQuit()}>
              {t.quit}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

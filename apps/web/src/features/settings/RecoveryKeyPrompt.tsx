import { useEffect, useState } from "react";
import { getDataProtection, showRecoveryKey } from "./api";
import { RecoveryKeyDialog } from "./RecoveryKeyDialog";
import { loadRecoveryPrompt, type RecoveryPromptContent } from "./recoveryPrompt";

/**
 * Nach dem Einrichten und nach der Umstellung auf die Verschlüsselung zeigt SuperTakt den Wiederherstellungsschlüssel
 * an und verlangt die Bestätigung „abgelegt“ (REQ-020 E5, D5). Ohne Bestätigung gilt der Schlüssel als nicht abgelegt:
 * Wer „Später“ wählt, sieht den Dialog bei jedem Start wieder (entscheidend ist der gespeicherte Zustand „bestätigt“,
 * nicht ein Schlüssel im Speicher des Dienstes). Nach der Bestätigung erscheint er nie wieder.
 */
export function RecoveryKeyPrompt() {
  const [content, setContent] = useState<RecoveryPromptContent | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadRecoveryPrompt({ getStatus: getDataProtection, showKey: showRecoveryKey })
      .then((loaded) => {
        if (!cancelled) setContent(loaded);
      })
      // Ohne Antwort bleibt alles beim Alten; die Einstellungen zeigen den Zustand und bieten den Schlüssel an.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <RecoveryKeyDialog
      recoveryKey={content?.recoveryKey ?? null}
      replacesEarlier={content?.replacesEarlier ?? false}
      onConfirmed={() => setContent(null)}
      onLater={() => setContent(null)}
    />
  );
}

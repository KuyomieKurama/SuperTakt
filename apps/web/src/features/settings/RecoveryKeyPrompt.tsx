import { useEffect, useState } from "react";
import { getDataProtection, showRecoveryKey } from "./api";
import { RecoveryKeyDialog } from "./RecoveryKeyDialog";

/**
 * Nach dem Einrichten und nach der Umstellung auf die Verschlüsselung zeigt SuperTakt den Wiederherstellungsschlüssel
 * einmal an und verlangt die Bestätigung „abgelegt“ (REQ-020 E5, D5). Wer „Später“ wählt, sieht ihn beim nächsten Start
 * wieder — solange er nicht bestätigt ist, bleibt er abrufbar; danach nie wieder.
 */
export function RecoveryKeyPrompt() {
  const [key, setKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getDataProtection()
      .then(async (status) => {
        if (!status.recoveryPending) return;
        const shown = await showRecoveryKey();
        if (!cancelled) setKey(shown.recoveryKey);
      })
      // Ohne Antwort bleibt alles beim Alten; die Einstellungen zeigen den Zustand und bieten den Schlüssel an.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return <RecoveryKeyDialog recoveryKey={key} onConfirmed={() => setKey(null)} onLater={() => setKey(null)} />;
}

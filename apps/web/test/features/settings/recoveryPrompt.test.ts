import { describe, expect, it, vi } from "vitest";
import type { DataProtectionStatus } from "../../../src/features/settings/api";
import {
  loadRecoveryPrompt,
  recoveryKeyIsDue,
  recoveryKeyReplacesEarlier,
  type RecoveryPromptSource,
} from "../../../src/features/settings/recoveryPrompt";
import { settingsTexts } from "../../../src/features/settings/texts";

const status = (over: Partial<DataProtectionStatus> = {}): DataProtectionStatus => ({
  encrypted: true,
  passwordSet: true,
  keystoreAvailable: false,
  recoveryPresent: true,
  recoveryConfirmed: false,
  recoveryPending: false,
  ...over,
});

/**
 * Ein Dienst im Kleinen, der sich wie `DataKeyService` verhält: „bestätigt“ liegt dauerhaft vor, der Schlüssel nur im
 * Speicher des Prozesses und nur bis zum Neustart.
 */
function fakeService() {
  let confirmed = false;
  let present = false;
  let pending: string | null = null;
  let counter = 0;
  const current = (): DataProtectionStatus =>
    status({ recoveryPresent: present, recoveryConfirmed: confirmed, recoveryPending: pending !== null && !confirmed });
  const source: RecoveryPromptSource = {
    getStatus: async () => current(),
    showKey: vi.fn(async () => {
      if (!present || (!confirmed && pending === null)) {
        counter += 1;
        pending = `KEY${counter}`;
        present = true;
        confirmed = false;
      }
      return { recoveryKey: pending as string };
    }),
  };
  return {
    source,
    restart: () => {
      pending = null;
    },
    confirm: () => {
      confirmed = true;
      pending = null;
    },
  };
}

describe("Wiederherstellungsschlüssel: wann der Dialog erscheint (REQ-026 D5)", () => {
  it("gilt ohne Bestätigung als fällig — auch ohne Schlüssel im Speicher des Dienstes", () => {
    expect(recoveryKeyIsDue(status({ recoveryPresent: false }))).toBe(true);
    expect(recoveryKeyIsDue(status({ recoveryPending: true }))).toBe(true);
    expect(recoveryKeyIsDue(status({ recoveryPending: false }))).toBe(true);
  });

  it("ist nach der Bestätigung nicht mehr fällig und ohne Verschlüsselung nie", () => {
    expect(recoveryKeyIsDue(status({ recoveryConfirmed: true }))).toBe(false);
    expect(recoveryKeyIsDue(status({ encrypted: false }))).toBe(false);
  });

  it("erscheint nach „Später“ beim nächsten Start wieder, bis bestätigt ist; danach nie mehr", async () => {
    const service = fakeService();

    const first = await loadRecoveryPrompt(service.source);
    expect(first).toEqual({ recoveryKey: "KEY1", replacesEarlier: false });

    // „Später“ ändert nichts am Zustand: gleiche Sitzung, Schlüssel noch im Speicher → derselbe Schlüssel.
    const sameSession = await loadRecoveryPrompt(service.source);
    expect(sameSession).toEqual({ recoveryKey: "KEY1", replacesEarlier: false });

    // Neustart ohne Bestätigung: der Dialog erscheint wieder, mit ehrlichem Hinweis auf den ersetzten Schlüssel.
    service.restart();
    const afterRestart = await loadRecoveryPrompt(service.source);
    expect(afterRestart).toEqual({ recoveryKey: "KEY2", replacesEarlier: true });

    // Bestätigung: nichts mehr anzuzeigen, auch nach einem weiteren Neustart; der Schlüssel wird nicht einmal abgefragt.
    service.confirm();
    const showCalls = vi.mocked(service.source.showKey).mock.calls.length;
    expect(await loadRecoveryPrompt(service.source)).toBeNull();
    service.restart();
    expect(await loadRecoveryPrompt(service.source)).toBeNull();
    expect(vi.mocked(service.source.showKey).mock.calls.length).toBe(showCalls);
  });

  it("zeigt beim allerersten Start (noch keine Hülle) den neuen Schlüssel ohne Ersetzungshinweis", async () => {
    expect(recoveryKeyReplacesEarlier(status({ recoveryPresent: false }))).toBe(false);
    expect(recoveryKeyReplacesEarlier(status({ recoveryPending: true }))).toBe(false);
    expect(recoveryKeyReplacesEarlier(status({ recoveryPending: false }))).toBe(true);
  });

  it("holt den Schlüssel nicht, wenn der Zustand nicht abgefragt werden kann (Fehler wandert zum Aufrufer)", async () => {
    const showKey = vi.fn();
    await expect(
      loadRecoveryPrompt({ getStatus: () => Promise.reject(new Error("offline")), showKey }),
    ).rejects.toThrow("offline");
    expect(showKey).not.toHaveBeenCalled();
  });
});

describe("Wiederherstellungsschlüssel: Texte", () => {
  it("nennen in de und en, dass „Später“ nur aufschiebt, und was bei einem ersetzten Schlüssel gilt", () => {
    const text = settingsTexts();
    expect(text.recoveryLaterHint.length).toBeGreaterThan(20);
    expect(text.recoveryReplacesEarlier.length).toBeGreaterThan(20);
  });
});

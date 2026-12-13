import { describe, expect, it, vi } from "vitest";
import type { RunningTimerView } from "../../../src/features/timer/api";
import { resolvePromptOnStop, startUnassignedStop, type UnassignedStopDeps } from "../../../src/features/timer/stopPlan";

/**
 * REQ-049 R2 (Z5) — die Einstellung „Leistung beim Stoppen abfragen“ zum Stoppzeitpunkt.
 * Geladen → Wert der Oberfläche. Nicht geladen → Abruf beim Dienst. Ist der Wert gar nicht bekannt (nicht geladen
 * UND Abruf gescheitert), wird nicht geraten: kein Rückfall auf den Ladestandard „an“, kein Dialog, kein Stopp.
 */

const LOADING_DEFAULT = { loaded: false, value: true } as const;

describe("resolvePromptOnStop", () => {
  it("(1) geladen, gespeichert aus → aus, ohne den Dienst zu fragen", async () => {
    const fetchStored = vi.fn(() => Promise.resolve(true));
    await expect(resolvePromptOnStop({ loaded: true, value: false }, fetchStored)).resolves.toBe(false);
    expect(fetchStored).not.toHaveBeenCalled();
  });

  it("(1b) geladen, an → an", async () => {
    await expect(resolvePromptOnStop({ loaded: true, value: true }, () => Promise.reject(new Error("nicht gefragt")))).resolves.toBe(true);
  });

  it("(2) nicht geladen, Abruf liefert aus → aus (der Ladestandard „an“ überstimmt es nicht)", async () => {
    await expect(resolvePromptOnStop(LOADING_DEFAULT, () => Promise.resolve(false))).resolves.toBe(false);
  });

  it("(3) nicht geladen, Abruf liefert an → an", async () => {
    await expect(resolvePromptOnStop(LOADING_DEFAULT, () => Promise.resolve(true))).resolves.toBe(true);
  });

  it("(4) nicht geladen, Abruf scheitert → kein Wert, kein Rückfall auf den Ladestandard „an“", async () => {
    const failure = new Error("settings unreachable");
    await expect(resolvePromptOnStop(LOADING_DEFAULT, () => Promise.reject(failure))).rejects.toBe(failure);
  });
});

const view = (elapsedSeconds: number): RunningTimerView =>
  ({
    entry: { id: "e1", todoId: null, startedAt: "2026-12-11T08:00:00.000Z", note: "Text", source: "timer" },
    todoTitle: "",
    elapsedSeconds,
  }) as unknown as RunningTimerView;

function stopFlow(known: { loaded: boolean; value: boolean }, fetchStored: () => Promise<boolean>) {
  const busy: boolean[] = [];
  const calls = {
    stopDirectly: vi.fn(() => Promise.resolve({})),
    openAssign: vi.fn(),
    openEndQuestion: vi.fn(),
    refresh: vi.fn(),
    fail: vi.fn(),
  };
  const deps: UnassignedStopDeps = {
    pending: { current: false },
    lookup: () => Promise.resolve(view(60)),
    promptOnTimerStop: () => resolvePromptOnStop(known, fetchStored),
    exceedsBookingLimit: (seconds) => seconds > 24 * 3600,
    setBusy: (value) => busy.push(value),
    ...calls,
  };
  return { deps, calls, busy };
}

describe("Stoppablauf eines Timers ohne Aufgabe, Einstellung zum Stoppzeitpunkt", () => {
  it("(1) geladen aus → kein Dialog, Stopp als nicht zugeordnet", async () => {
    const { deps, calls } = stopFlow({ loaded: true, value: false }, () => Promise.resolve(true));
    await startUnassignedStop(deps);
    expect(calls.openAssign).not.toHaveBeenCalled();
    expect(calls.stopDirectly).toHaveBeenCalledTimes(1);
  });

  it("(2) nicht geladen, Abruf aus → kein Dialog, Stopp", async () => {
    const { deps, calls } = stopFlow(LOADING_DEFAULT, () => Promise.resolve(false));
    await startUnassignedStop(deps);
    expect(calls.openAssign).not.toHaveBeenCalled();
    expect(calls.stopDirectly).toHaveBeenCalledTimes(1);
  });

  it("(3) nicht geladen, Abruf an → Zuweisungsdialog mit Leistungsfeld, kein Stopp", async () => {
    const { deps, calls } = stopFlow(LOADING_DEFAULT, () => Promise.resolve(true));
    await startUnassignedStop(deps);
    expect(calls.openAssign).toHaveBeenCalledTimes(1);
    expect(calls.openAssign.mock.calls[0]?.[1]).toBe(true);
    expect(calls.stopDirectly).not.toHaveBeenCalled();
  });

  it("(4) nicht geladen, Abruf scheitert → kein Dialog, kein Stopp, Fehlermeldung, Timer läuft weiter, Sperre frei", async () => {
    const failure = new Error("settings unreachable");
    const { deps, calls, busy } = stopFlow(LOADING_DEFAULT, () => Promise.reject(failure));
    await startUnassignedStop(deps);
    expect(calls.openAssign).not.toHaveBeenCalled();
    expect(calls.openEndQuestion).not.toHaveBeenCalled();
    expect(calls.stopDirectly).not.toHaveBeenCalled();
    expect(calls.fail).toHaveBeenCalledWith(failure);
    expect(deps.pending.current).toBe(false);
    expect(busy.at(-1)).toBe(false);
    // Ein neuer Versuch ist wieder möglich (Sperre frei).
    await expect(startUnassignedStop(deps)).resolves.toBe(true);
    expect(calls.fail).toHaveBeenCalledTimes(2);
  });
});

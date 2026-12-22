import { describe, expect, it, vi } from "vitest";
import type { RunningTimerView } from "../../../src/features/timer/api";
import { startUnassignedStop, type UnassignedStopDeps } from "../../../src/features/timer/stopPlan";

/**
 * REQ-043 (Nacharbeit R2, B3) — der Aufruf `GET /timer` in `requestStop` für einen Timer ohne Aufgabe:
 * Dienstfehler (Toast, kein stiller Stopp, Timer läuft weiter) und ein zweiter Stopp während der laufenden Abfrage
 * (genau ein Dialog bzw. genau ein Stopp).
 */

const view = (elapsedSeconds: number, todoId: string | null = null): RunningTimerView =>
  ({
    entry: { id: "e1", todoId, startedAt: "2026-12-11T08:00:00.000Z", note: "", source: "timer" },
    todoTitle: "",
    elapsedSeconds,
  }) as unknown as RunningTimerView;

interface Harness {
  readonly deps: UnassignedStopDeps;
  readonly calls: {
    readonly lookup: ReturnType<typeof vi.fn>;
    readonly stopDirectly: ReturnType<typeof vi.fn>;
    readonly openAssign: ReturnType<typeof vi.fn>;
    readonly openEndQuestion: ReturnType<typeof vi.fn>;
    readonly refresh: ReturnType<typeof vi.fn>;
    readonly fail: ReturnType<typeof vi.fn>;
    readonly busy: boolean[];
  };
}

function harness(lookup: () => Promise<RunningTimerView | null>, overrides: Partial<UnassignedStopDeps> = {}): Harness {
  const busy: boolean[] = [];
  const calls = {
    lookup: vi.fn(lookup),
    stopDirectly: vi.fn(() => Promise.resolve({})),
    openAssign: vi.fn(),
    openEndQuestion: vi.fn(),
    refresh: vi.fn(),
    fail: vi.fn(),
    busy,
  };
  const deps: UnassignedStopDeps = {
    pending: { current: false },
    lookup: calls.lookup,
    promptOnTimerStop: true,
    exceedsBookingLimit: (seconds) => seconds > 24 * 3600,
    setBusy: (value) => busy.push(value),
    stopDirectly: calls.stopDirectly,
    openEndQuestion: calls.openEndQuestion,
    openAssign: calls.openAssign,
    refresh: calls.refresh,
    fail: calls.fail,
    ...overrides,
  };
  return { deps, calls };
}

/** Eine Abfrage, die erst antwortet, wenn der Test es sagt. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((ok, no) => {
    resolve = ok;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe("startUnassignedStop — Dienstfehler bei GET /timer", () => {
  it("meldet den Fehler, stoppt nichts, öffnet nichts und gibt die Sperre frei", async () => {
    const cause = new Error("Dienst nicht erreichbar");
    const { deps, calls } = harness(() => Promise.reject(cause));

    await startUnassignedStop(deps);

    expect(calls.fail).toHaveBeenCalledTimes(1);
    expect(calls.fail).toHaveBeenCalledWith(cause);
    expect(calls.stopDirectly).not.toHaveBeenCalled(); // kein stiller Stopp: der Timer läuft weiter
    expect(calls.openAssign).not.toHaveBeenCalled();
    expect(calls.openEndQuestion).not.toHaveBeenCalled();
    expect(deps.pending.current).toBe(false); // ein neuer Versuch ist möglich
    expect(calls.busy).toEqual([true, false]);
  });

  it("nach dem Fehler führt ein zweiter Versuch normal zum Zuweisungsdialog", async () => {
    let attempt = 0;
    const { deps, calls } = harness(() => (attempt++ === 0 ? Promise.reject(new Error("boom")) : Promise.resolve(view(5))));

    await startUnassignedStop(deps);
    await startUnassignedStop(deps);

    expect(calls.fail).toHaveBeenCalledTimes(1);
    expect(calls.openAssign).toHaveBeenCalledTimes(1);
    expect(calls.stopDirectly).not.toHaveBeenCalled();
  });

  it("ein Fehler beim direkten Stopp wird gemeldet, die Sperre fällt danach", async () => {
    const cause = new Error("Stopp abgelehnt");
    const { deps, calls } = harness(() => Promise.resolve(view(0)));
    calls.stopDirectly.mockImplementation(() => Promise.reject(cause));

    await startUnassignedStop(deps);

    expect(calls.stopDirectly).toHaveBeenCalledTimes(1);
    expect(calls.fail).toHaveBeenCalledWith(cause);
    expect(deps.pending.current).toBe(false);
    expect(calls.busy).toEqual([true, false, true, false]);
  });

  it("der Timer ist inzwischen weg oder hat eine Aufgabe: nur nachziehen, nichts stoppen", async () => {
    for (const answer of [null, view(5, "todo-1")]) {
      const { deps, calls } = harness(() => Promise.resolve(answer));
      await startUnassignedStop(deps);
      expect(calls.refresh).toHaveBeenCalledTimes(1);
      expect(calls.stopDirectly).not.toHaveBeenCalled();
      expect(calls.openAssign).not.toHaveBeenCalled();
      expect(deps.pending.current).toBe(false);
    }
  });
});

describe("startUnassignedStop — zweiter Stopp während der laufenden Abfrage", () => {
  it("Doppelklick: genau eine Abfrage, genau ein Dialog", async () => {
    const answer = deferred<RunningTimerView | null>();
    const { deps, calls } = harness(() => answer.promise);

    const first = startUnassignedStop(deps);
    const second = startUnassignedStop(deps); // sofort, die Abfrage läuft noch
    expect(await second).toBe(false);
    expect(calls.lookup).toHaveBeenCalledTimes(1);

    answer.resolve(view(3));
    await first;

    expect(calls.openAssign).toHaveBeenCalledTimes(1);
    expect(calls.openAssign).toHaveBeenCalledWith(expect.objectContaining({ elapsedSeconds: 3 }), true);
    expect(calls.stopDirectly).not.toHaveBeenCalled();
  });

  it("Doppelklick bei unter einer Sekunde: genau ein Stopp, auch während der Stopp selbst läuft", async () => {
    const answer = deferred<RunningTimerView | null>();
    const stopping = deferred<unknown>();
    const { deps, calls } = harness(() => answer.promise);
    calls.stopDirectly.mockImplementation(() => stopping.promise);

    const first = startUnassignedStop(deps);
    answer.resolve(view(0));
    await Promise.resolve();
    await Promise.resolve();
    expect(calls.stopDirectly).toHaveBeenCalledTimes(1);
    expect(await startUnassignedStop(deps)).toBe(false); // der Stopp läuft noch

    stopping.resolve({});
    await first;

    expect(calls.stopDirectly).toHaveBeenCalledTimes(1);
    expect(calls.lookup).toHaveBeenCalledTimes(1);
    expect(deps.pending.current).toBe(false);
  });

  it("schlägt die Abfrage des ersten Klicks fehl, gibt es genau einen Fehlertoast, nicht zwei", async () => {
    const answer = deferred<RunningTimerView | null>();
    const { deps, calls } = harness(() => answer.promise);

    const first = startUnassignedStop(deps);
    await startUnassignedStop(deps);
    answer.reject(new Error("weg"));
    await first;

    expect(calls.fail).toHaveBeenCalledTimes(1);
    expect(calls.lookup).toHaveBeenCalledTimes(1);
  });
});

describe("startUnassignedStop — Einstellung „Leistung beim Stoppen abfragen“ (REQ-049)", () => {
  it("AUS, 90 Sekunden: kein Dialog, genau ein Stopp über den Dienstweg, die Sperre fällt danach", async () => {
    const { deps, calls } = harness(() => Promise.resolve(view(90)), { promptOnTimerStop: false });
    await startUnassignedStop(deps);
    expect(calls.openAssign).not.toHaveBeenCalled();
    expect(calls.openEndQuestion).not.toHaveBeenCalled();
    expect(calls.stopDirectly).toHaveBeenCalledTimes(1);
    expect(calls.fail).not.toHaveBeenCalled();
    expect(deps.pending.current).toBe(false);
  });

  it("AUS, Doppelklick: genau eine Abfrage, genau ein Stopp", async () => {
    const answer = deferred<RunningTimerView | null>();
    const { deps, calls } = harness(() => answer.promise, { promptOnTimerStop: false });
    const first = startUnassignedStop(deps);
    expect(await startUnassignedStop(deps)).toBe(false);
    answer.resolve(view(5));
    await first;
    expect(calls.lookup).toHaveBeenCalledTimes(1);
    expect(calls.stopDirectly).toHaveBeenCalledTimes(1);
    expect(calls.openAssign).not.toHaveBeenCalled();
  });

  it("AUS, Stopp scheitert: Fehlertoast, kein Dialog, Sperre frei", async () => {
    const { deps, calls } = harness(() => Promise.resolve(view(5)), { promptOnTimerStop: false });
    calls.stopDirectly.mockRejectedValueOnce(new Error("nope"));
    await startUnassignedStop(deps);
    expect(calls.fail).toHaveBeenCalledTimes(1);
    expect(calls.openAssign).not.toHaveBeenCalled();
    expect(deps.pending.current).toBe(false);
  });

  it("AUS, über 24 Stunden: Frage nach dem Ende statt Stopp (A-28.6)", async () => {
    const { deps, calls } = harness(() => Promise.resolve(view(90_000)), { promptOnTimerStop: false });
    await startUnassignedStop(deps);
    expect(calls.openEndQuestion).toHaveBeenCalledTimes(1);
    expect(calls.stopDirectly).not.toHaveBeenCalled();
    expect(calls.openAssign).not.toHaveBeenCalled();
  });

  it("AN, 90 Sekunden: Zuweisungsdialog mit Leistungsfeld wie bisher, kein Stopp", async () => {
    const { deps, calls } = harness(() => Promise.resolve(view(90)), { promptOnTimerStop: true });
    await startUnassignedStop(deps);
    expect(calls.openAssign).toHaveBeenCalledWith(expect.objectContaining({ elapsedSeconds: 90 }), true);
    expect(calls.stopDirectly).not.toHaveBeenCalled();
  });

  it("Einstellungen noch nicht geladen (Z5): zählt der vom Dienst gelesene Wert, nicht der Ladestandard — AUS stoppt ohne Dialog", async () => {
    const stored = deferred<boolean>();
    const { deps, calls } = harness(() => Promise.resolve(view(90)), { promptOnTimerStop: () => stored.promise });
    const done = startUnassignedStop(deps);
    await Promise.resolve();
    await Promise.resolve();
    expect(calls.stopDirectly).not.toHaveBeenCalled();
    expect(calls.openAssign).not.toHaveBeenCalled();
    expect(deps.pending.current).toBe(true); // bis zur Antwort gilt die Sperre, ein zweiter Klick tut nichts
    stored.resolve(false);
    await done;
    expect(calls.stopDirectly).toHaveBeenCalledTimes(1);
    expect(calls.openAssign).not.toHaveBeenCalled();
  });

  it("Einstellungen noch nicht geladen (Z5): gespeichertes AN öffnet den Zuweisungsdialog mit Leistungsfeld", async () => {
    const { deps, calls } = harness(() => Promise.resolve(view(90)), { promptOnTimerStop: () => Promise.resolve(true) });
    await startUnassignedStop(deps);
    expect(calls.openAssign).toHaveBeenCalledWith(expect.objectContaining({ elapsedSeconds: 90 }), true);
    expect(calls.stopDirectly).not.toHaveBeenCalled();
  });
});

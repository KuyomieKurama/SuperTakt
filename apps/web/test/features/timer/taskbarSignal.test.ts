/**
 * REQ-034 T2/T4 — die Zustandslogik des Zeichens am Taskleisten-/Dock-Symbol, ohne React und ohne Hülle.
 *
 * Der Zusammenhang mit dem echten Dienst und der Oberfläche (Start, Stopp, Wechsel, Timer von außen, Start mit
 * laufendem Timer, Fensterwechsel) steht in `tests/e2e/taskbar-signal.spec.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TASKBAR_STOP_GRACE_MS, createTaskbarSignal, taskbarState } from "../../../src/features/timer/taskbarSignal";

describe("taskbarState — was die Kopfzeile zeigt, zeigt auch das Zeichen", () => {
  it("läuft ein Timer, ist es wahr", () => {
    expect(taskbarState({ loading: false, hasRunningTimer: true, pausedForIdle: false })).toBe(true);
  });

  it("läuft keiner, ist es falsch", () => {
    expect(taskbarState({ loading: false, hasRunningTimer: false, pausedForIdle: false })).toBe(false);
  });

  it("ein Timer in der Pause wegen Inaktivität gilt nicht als laufend", () => {
    expect(taskbarState({ loading: false, hasRunningTimer: true, pausedForIdle: true })).toBe(false);
  });

  it("solange der erste Abruf läuft, ist nichts bekannt — es wird nichts behauptet", () => {
    expect(taskbarState({ loading: true, hasRunningTimer: false, pausedForIdle: false })).toBeNull();
    expect(taskbarState({ loading: true, hasRunningTimer: true, pausedForIdle: false })).toBeNull();
  });
});

describe("createTaskbarSignal", () => {
  let sent: boolean[];
  let send: ReturnType<typeof vi.fn<(running: boolean) => Promise<void>>>;

  beforeEach(() => {
    sent = [];
    send = vi.fn(async (running: boolean) => {
      sent.push(running);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("Start, Stopp, Start: jeder Wechsel geht sofort und in Reihenfolge hinaus", async () => {
    const signal = createTaskbarSignal(send, 0);
    signal.set(true);
    signal.set(false);
    signal.set(true);
    await settle();
    expect(sent).toEqual([true, false, true]);
  });

  it("derselbe Zustand wird nicht noch einmal gesendet", async () => {
    const signal = createTaskbarSignal(send, 0);
    signal.set(true);
    signal.set(true);
    signal.set(true);
    await settle();
    expect(sent).toEqual([true]);
  });

  it("Wechsel des Timers (A läuft, B läuft): bleibt wahr, kein Flackern über falsch", async () => {
    const signal = createTaskbarSignal(send, 0);
    signal.set(true); // A
    signal.set(true); // B — der Zustand „läuft\" ändert sich nicht
    await settle();
    expect(sent).toEqual([true]);
  });

  it("die Hülle bekommt genau einen Wahrheitswert und sonst nichts", async () => {
    const signal = createTaskbarSignal(send, 0);
    signal.set(true);
    await settle();
    expect(send.mock.calls).toEqual([[true]]);
  });

  it("ein Fehler der Hülle wird verschluckt, blockiert nichts und wird bei der nächsten Meldung nachgeholt", async () => {
    send.mockRejectedValueOnce(new Error("Overlay nicht setzbar"));
    const signal = createTaskbarSignal(send, 0);
    expect(() => signal.set(true)).not.toThrow();
    await settle();
    signal.set(true); // gleicher Zustand, aber der erste Versuch ist gescheitert
    await settle();
    expect(sent).toEqual([true]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("ein Fehler hält die folgenden Meldungen nicht auf", async () => {
    send.mockRejectedValueOnce(new Error("Overlay nicht setzbar"));
    const signal = createTaskbarSignal(send, 0);
    signal.set(true);
    signal.set(false);
    await settle();
    expect(send.mock.calls).toEqual([[true], [false]]);
  });

  it("resend wiederholt den zuletzt gemeldeten Zustand (verlorenes Zeichen nach Neustart der Taskleiste)", async () => {
    const signal = createTaskbarSignal(send, 0);
    signal.resend(); // noch nichts gemeldet: nichts zu senden
    await settle();
    expect(sent).toEqual([]);
    signal.set(true);
    signal.resend();
    await settle();
    expect(sent).toEqual([true, true]);
    signal.set(false);
    signal.resend();
    await settle();
    expect(sent).toEqual([true, true, false, false]);
  });

  it("ein langsamer Aufruf wird nicht überholt: der letzte Zustand gewinnt", async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    const slow = vi.fn(async (running: boolean) => {
      if (running) await new Promise<void>((resolve) => (release = resolve));
      order.push(String(running));
    });
    const signal = createTaskbarSignal(slow, 0);
    signal.set(true);
    signal.set(false);
    await settle();
    expect(order).toEqual([]);
    release();
    await settle();
    expect(order).toEqual(["true", "false"]);
  });

  it("retract nimmt ein gemeldetes Zeichen zurück, meldet aber nichts, wo nie etwas gemeldet wurde", async () => {
    const quiet = createTaskbarSignal(send, 0);
    quiet.retract(); // z. B. React-Strict-Mode: einhängen, aushängen, einhängen, bevor der Timer bekannt ist
    await settle();
    expect(sent).toEqual([]);

    const signal = createTaskbarSignal(send, 0);
    signal.set(true);
    signal.retract();
    await settle();
    expect(sent).toEqual([true, false]);
  });

  describe("Wartezeit vor „läuft nicht“ (Wechsel des Timers)", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("A stoppt, B startet kurz danach: „läuft“ bleibt, es geht nur ein Aufruf hinaus", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await vi.advanceTimersByTimeAsync(0);
      signal.set(false); // A gestoppt
      await vi.advanceTimersByTimeAsync(300);
      signal.set(true); // B gestartet
      await vi.advanceTimersByTimeAsync(TASKBAR_STOP_GRACE_MS * 2);
      expect(sent).toEqual([true]);
    });

    it("ein echter Stopp geht nach der Wartezeit hinaus, nicht früher", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await vi.advanceTimersByTimeAsync(0);
      signal.set(false);
      await vi.advanceTimersByTimeAsync(TASKBAR_STOP_GRACE_MS - 1);
      expect(sent).toEqual([true]);
      await vi.advanceTimersByTimeAsync(1);
      expect(sent).toEqual([true, false]);
    });

    it("„läuft“ geht ohne Wartezeit hinaus", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(false);
      signal.set(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(sent).toEqual([false, true]);
    });

    it("während der Wartezeit wiederholt resend nichts, und retract nimmt das Zeichen sofort zurück", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await vi.advanceTimersByTimeAsync(0);
      signal.set(false);
      signal.resend();
      await vi.advanceTimersByTimeAsync(0);
      expect(sent).toEqual([true]);
      signal.retract();
      await vi.advanceTimersByTimeAsync(0);
      expect(sent).toEqual([true, false]);
      await vi.advanceTimersByTimeAsync(TASKBAR_STOP_GRACE_MS * 2);
      expect(sent).toEqual([true, false]);
    });
  });
});

/**
 * REQ-034 T2/T4, REQ-035 T2a–T2d — die Zustandslogik des Zeichens am Taskleisten-/Dock-Symbol, ohne React und ohne Hülle.
 *
 * Der Zusammenhang mit dem echten Dienst und der Oberfläche (Start, Stopp, Wechsel, Timer von außen, Start mit
 * laufendem Timer, Fensterwechsel) steht in `tests/e2e/taskbar-signal.spec.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  TASKBAR_POLL_FAILURE_LIMIT,
  createTaskbarPoll,
  createTaskbarSignal,
  taskbarState,
} from "../../../src/features/timer/taskbarSignal";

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
    const signal = createTaskbarSignal(send);
    signal.set(true);
    signal.set(false);
    signal.set(true);
    await settle();
    expect(sent).toEqual([true, false, true]);
  });

  it("derselbe Zustand wird nicht noch einmal gesendet", async () => {
    const signal = createTaskbarSignal(send);
    signal.set(true);
    signal.set(true);
    signal.set(true);
    await settle();
    expect(sent).toEqual([true]);
  });

  it("Wechsel des Timers (A läuft, B läuft): bleibt wahr, kein Flackern über falsch", async () => {
    const signal = createTaskbarSignal(send);
    signal.set(true); // A
    signal.set(true); // B — der Zustand „läuft\" ändert sich nicht
    await settle();
    expect(sent).toEqual([true]);
  });

  it("die Hülle bekommt genau einen Wahrheitswert und sonst nichts", async () => {
    const signal = createTaskbarSignal(send);
    signal.set(true);
    await settle();
    expect(send.mock.calls).toEqual([[true]]);
  });

  it("ein Fehler der Hülle wird verschluckt, blockiert nichts und wird bei der nächsten Meldung nachgeholt", async () => {
    send.mockRejectedValueOnce(new Error("Overlay nicht setzbar"));
    const signal = createTaskbarSignal(send);
    expect(() => signal.set(true)).not.toThrow();
    await settle();
    signal.set(true); // gleicher Zustand, aber der erste Versuch ist gescheitert
    await settle();
    expect(sent).toEqual([true]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("ein Fehler hält die folgenden Meldungen nicht auf", async () => {
    send.mockRejectedValueOnce(new Error("Overlay nicht setzbar"));
    const signal = createTaskbarSignal(send);
    signal.set(true);
    signal.set(false);
    await settle();
    expect(send.mock.calls).toEqual([[true], [false]]);
  });

  it("resend wiederholt den zuletzt gemeldeten Zustand (verlorenes Zeichen nach Neustart der Taskleiste)", async () => {
    const signal = createTaskbarSignal(send);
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
    const signal = createTaskbarSignal(slow);
    signal.set(true);
    signal.set(false);
    await settle();
    expect(order).toEqual([]);
    release();
    await settle();
    expect(order).toEqual(["true", "false"]);
  });

  it("retract nimmt ein gemeldetes Zeichen zurück, meldet aber nichts, wo nie etwas gemeldet wurde", async () => {
    const quiet = createTaskbarSignal(send);
    quiet.retract(); // z. B. React-Strict-Mode: einhängen, aushängen, einhängen, bevor der Timer bekannt ist
    await settle();
    expect(sent).toEqual([]);

    const signal = createTaskbarSignal(send);
    signal.set(true);
    signal.retract();
    await settle();
    expect(sent).toEqual([true, false]);
  });

  describe("T2a — Wechsel A → B ohne Zeitverzögerung (hold/release)", () => {
    it("Stopp ohne Wechsel geht sofort hinaus, ohne Zeitgeber", async () => {
      vi.useFakeTimers();
      try {
        const signal = createTaskbarSignal(send);
        signal.set(true);
        await vi.advanceTimersByTimeAsync(0);
        signal.set(false); // Antwort des Dienstes auf den Stopp
        await vi.advanceTimersByTimeAsync(0); // keine Millisekunde Wartezeit
        expect(sent).toEqual([true, false]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("Wechsel: „falsch“ aus dem Zwischenzustand wird gehalten, die Antwort des Starts löst auf — nur ein Aufruf „wahr“", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true); // A läuft
      await settle();
      signal.hold();
      signal.set(false); // Stopp von A beantwortet
      await new Promise((resolve) => setTimeout(resolve, 50));
      signal.release(true); // Start von B beantwortet
      await settle();
      expect(sent).toEqual([true]);
    });

    it("Wechsel, dessen Start scheitert: release ohne Wert sendet den gemerkten Zustand „falsch“ sofort", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await settle();
      signal.hold();
      signal.set(false);
      await settle();
      expect(sent).toEqual([true]);
      signal.release();
      await settle();
      expect(sent).toEqual([true, false]);
    });

    it("Wechsel, dessen Stopp scheitert: release ohne Wert lässt „läuft“ stehen", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await settle();
      signal.hold();
      signal.release();
      await settle();
      expect(sent).toEqual([true]);
    });

    it("„Läuft“ geht auch während des Haltens sofort hinaus", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(false);
      signal.hold();
      signal.set(true);
      await settle();
      expect(sent).toEqual([false, true]);
    });

    it("release ohne vorheriges hold ist harmlos; mit Wert gilt der Wert", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      signal.release();
      await settle();
      expect(sent).toEqual([true]);
      signal.release(false);
      await settle();
      expect(sent).toEqual([true, false]);
    });

    it("resend ruht, solange gehalten wird, und retract beendet das Halten", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await settle();
      signal.hold();
      signal.set(false);
      signal.resend();
      await settle();
      expect(sent).toEqual([true]);
      signal.retract();
      await settle();
      expect(sent).toEqual([true, false]);
    });
  });

  describe("T2b/T2d — die schmale Abfrage (createTaskbarPoll)", () => {
    const never = (): Promise<boolean> => new Promise<boolean>(() => undefined);

    it("ein Timer aus anderer Quelle erreicht das Zeichen, ein Ende ebenso", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(false);
      let remote = true;
      const poll = createTaskbarPoll(signal, async () => remote, { paused: () => false });
      await poll.poll();
      remote = false;
      await poll.poll();
      await settle();
      expect(sent).toEqual([false, true, false]);
    });

    it("eine unveränderte Antwort sendet nichts", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      const poll = createTaskbarPoll(signal, async () => true, { paused: () => false });
      await poll.poll();
      await poll.poll();
      await settle();
      expect(sent).toEqual([true]);
    });

    it("ein Timer in der Pause wegen Inaktivität gilt nicht als laufend", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(false);
      const poll = createTaskbarPoll(signal, async () => true, { paused: () => true });
      await poll.poll();
      await settle();
      expect(sent).toEqual([false]);
    });

    it("eine Antwort, die vor einer Meldung aus dieser Anwendung gestartet wurde, wird verworfen", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(false);
      let answer: (value: boolean) => void = () => undefined;
      const poll = createTaskbarPoll(
        signal,
        () => new Promise<boolean>((resolve) => (answer = resolve)),
        { paused: () => false },
      );
      const pending = poll.poll();
      signal.set(true); // der Start dieser Anwendung ist beantwortet, während die Abfrage noch läuft
      answer(false); // veraltet: vor dem Start gelesen
      await pending;
      await settle();
      expect(sent).toEqual([false, true]);
    });

    it("während eines Wechsels (hold) ändert die Abfrage nichts", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await settle();
      signal.hold();
      const poll = createTaskbarPoll(signal, async () => false, { paused: () => false });
      await poll.poll();
      await settle();
      expect(sent).toEqual([true]);
    });

    it("Fehlversuche bleiben still und halten den letzten Zustand — erst der dritte nimmt das Zeichen zurück", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await settle();
      const read = vi.fn<() => Promise<boolean>>(async () => {
        throw new Error("Dienst nicht erreichbar");
      });
      const poll = createTaskbarPoll(signal, read, { paused: () => false });
      for (let at = 1; at < TASKBAR_POLL_FAILURE_LIMIT; at += 1) {
        await expect(poll.poll()).resolves.toBeUndefined(); // wirft nie
        await settle();
        expect(sent).toEqual([true]);
      }
      await poll.poll();
      await settle();
      expect(sent).toEqual([true, false]);
      await poll.poll(); // weitere Fehlversuche senden nichts mehr
      await settle();
      expect(sent).toEqual([true, false]);
    });

    it("ein gelungener Abruf setzt die Zählung zurück: zwei Fehlversuche, Erfolg, zwei Fehlversuche — nichts wird entfernt", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await settle();
      const outcomes = [false, false, true, false, false].map((fails) => async () => {
        if (fails) throw new Error("aus");
        return true;
      });
      let at = 0;
      const poll = createTaskbarPoll(signal, () => outcomes[at++]!(), { paused: () => false });
      for (let n = 0; n < outcomes.length; n += 1) await poll.poll();
      await settle();
      expect(sent).toEqual([true]);
    });

    it("nach dem Ausfall stellt die erste gelungene Abfrage das Zeichen wieder her", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await settle();
      let up = false;
      const poll = createTaskbarPoll(
        signal,
        async () => {
          if (!up) throw new Error("aus");
          return true;
        },
        { paused: () => false },
      );
      for (let n = 0; n < TASKBAR_POLL_FAILURE_LIMIT; n += 1) await poll.poll();
      await settle();
      expect(sent).toEqual([true, false]);
      up = true;
      await poll.poll();
      await settle();
      expect(sent).toEqual([true, false, true]);
    });

    it("ohne vorheriges Zeichen entfernt ein Ausfall nichts (es gibt nichts zu entfernen)", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(false);
      await settle();
      const poll = createTaskbarPoll(signal, () => Promise.reject(new Error("aus")), { paused: () => false });
      for (let n = 0; n < TASKBAR_POLL_FAILURE_LIMIT + 1; n += 1) await poll.poll();
      await settle();
      expect(sent).toEqual([false]);
    });

    it("eine Abfrage ohne Antwort ist ein Fehlversuch (Zeitgrenze) und blockiert die nächste nicht dauerhaft", async () => {
      vi.useFakeTimers();
      try {
        const signal = createTaskbarSignal(send);
        signal.set(true);
        await vi.advanceTimersByTimeAsync(0);
        const poll = createTaskbarPoll(signal, never, { paused: () => false, timeoutMs: 100, failureLimit: 2 });
        const first = poll.poll();
        const overlapping = poll.poll(); // läuft schon eine: kehrt sofort zurück, startet keine zweite
        await vi.advanceTimersByTimeAsync(100);
        await Promise.all([first, overlapping]);
        expect(sent).toEqual([true]);
        const second = poll.poll();
        await vi.advanceTimersByTimeAsync(100);
        await second;
        expect(sent).toEqual([true, false]);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

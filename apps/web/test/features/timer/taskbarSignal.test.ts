/**
 * REQ-034 T2/T4, REQ-035 T2a–T2d, REQ-036 A1–A3 — die Zustandslogik des Zeichens am Taskleisten-/Dock-Symbol, ohne React und ohne Hülle.
 *
 * Der Zusammenhang mit dem echten Dienst und der Oberfläche (Start, Stopp, Wechsel, Timer von außen, Start mit
 * laufendem Timer, Fensterwechsel) steht in `tests/e2e/taskbar-signal.spec.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setConnection } from "../../../src/api/client";
import { getRunningTimer } from "../../../src/features/timer/api";
import {
  TASKBAR_EXTERNAL_LIMIT_MS,
  TASKBAR_POLL_FAILURE_LIMIT,
  TASKBAR_POLL_MS,
  TASKBAR_POLL_TIMEOUT_MS,
  TASKBAR_POLL_WORST_CASE_MS,
  createTaskbarPoll,
  createTaskbarSignal,
  startTaskbarPollLoop,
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

  describe("REQ-036 A1/A3 — Zeitgrenze bricht die Anfrage ab, nie zwei Abfragen zugleich, späte Antwort ändert nichts", () => {
    // Ein Fetch-Mock, der wie `fetch` auf das Signal hört: Bei Abbruch endet die Anfrage mit einem AbortError.
    const fetchMock = (latencyMs: () => number, answer: () => boolean) => {
      const seen = { calls: 0, active: 0, maxActive: 0, signals: [] as AbortSignal[], aborts: 0, completed: 0 };
      const read = (abort: AbortSignal): Promise<boolean> =>
        new Promise<boolean>((resolve, reject) => {
          seen.calls += 1;
          seen.active += 1;
          seen.maxActive = Math.max(seen.maxActive, seen.active);
          seen.signals.push(abort);
          const value = answer();
          const done = setTimeout(() => {
            seen.active -= 1;
            seen.completed += 1;
            resolve(value);
          }, latencyMs());
          abort.addEventListener("abort", () => {
            clearTimeout(done);
            seen.active -= 1;
            seen.aborts += 1;
            reject(new DOMException("aborted", "AbortError"));
          });
        });
      return { seen, read };
    };

    it("A1: an der Zeitgrenze ist das Signal abgebrochen, der Fetch-Mock sieht den Abbruch, die Anfrage endet", async () => {
      vi.useFakeTimers();
      try {
        const signal = createTaskbarSignal(send);
        signal.set(true);
        await vi.advanceTimersByTimeAsync(0);
        const { seen, read } = fetchMock(() => 60_000, () => false);
        const poll = createTaskbarPoll(signal, read, { paused: () => false });
        const run = poll.poll();
        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_TIMEOUT_MS - 1);
        expect(seen.signals[0]!.aborted).toBe(false); // vor der Zeitgrenze läuft die Anfrage
        expect(seen.active).toBe(1);
        await vi.advanceTimersByTimeAsync(1);
        await run;
        expect(seen.signals[0]!.aborted).toBe(true);
        expect(seen.aborts).toBe(1);
        expect(seen.active).toBe(0); // wirklich beendet, nicht im Hintergrund
        expect(sent).toEqual([true]); // ein Fehlversuch ändert das Zeichen nicht
      } finally {
        vi.useRealTimers();
      }
    });

    it("A1: ein Fehlversuch durch Abbruch zählt — der dritte hintereinander nimmt das Zeichen zurück", async () => {
      vi.useFakeTimers();
      try {
        const signal = createTaskbarSignal(send);
        signal.set(true);
        await vi.advanceTimersByTimeAsync(0);
        const { seen, read } = fetchMock(() => 60_000, () => true);
        const poll = createTaskbarPoll(signal, read, { paused: () => false });
        for (let n = 0; n < TASKBAR_POLL_FAILURE_LIMIT; n += 1) {
          const run = poll.poll();
          await vi.advanceTimersByTimeAsync(TASKBAR_POLL_TIMEOUT_MS);
          await run;
        }
        expect(seen.aborts).toBe(TASKBAR_POLL_FAILURE_LIMIT);
        expect(sent).toEqual([true, false]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("A1/A3: viele Zyklen mit langsamen Antworten — nie zwei Anfragen zugleich, jede zu langsame wird abgebrochen", async () => {
      vi.useFakeTimers();
      try {
        const signal = createTaskbarSignal(send);
        signal.set(false);
        await vi.advanceTimersByTimeAsync(0);
        // abwechselnd: hängend, knapp zu langsam, schnell, knapp rechtzeitig
        const latencies = [60_000, TASKBAR_POLL_TIMEOUT_MS + 1, 50, TASKBAR_POLL_TIMEOUT_MS - 1];
        let at = 0;
        const { seen, read } = fetchMock(() => latencies[at++ % latencies.length]!, () => false);
        const poll = createTaskbarPoll(signal, read, { paused: () => false, failureLimit: 1_000 });
        const stop = startTaskbarPollLoop(() => poll.poll());
        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_MS * 100);
        stop();
        poll.cancel();
        expect(seen.calls).toBeGreaterThanOrEqual(50);
        expect(seen.maxActive).toBe(1);
        // Jede Anfrage hat ihr eigenes Signal; eine zu langsame ist abgebrochen, eine rechtzeitige nicht.
        expect(new Set(seen.signals).size).toBe(seen.calls);
        expect(seen.aborts).toBeGreaterThanOrEqual(Math.floor(seen.calls / 2) - 1);
        expect(seen.signals.filter((abort) => abort.aborted).length).toBe(seen.aborts);
        expect(seen.active).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it("A1/A3: eine verspätete Antwort einer abgebrochenen Abfrage verändert das Zeichen nie (auch wenn `read` das Signal ignoriert)", async () => {
      vi.useFakeTimers();
      try {
        const signal = createTaskbarSignal(send);
        signal.set(false);
        await vi.advanceTimersByTimeAsync(0);
        let late: (value: boolean) => void = () => undefined;
        const read = (): Promise<boolean> => new Promise<boolean>((resolve) => (late = resolve)); // hört nicht aufs Signal
        const poll = createTaskbarPoll(signal, read, { paused: () => false });
        const run = poll.poll();
        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_TIMEOUT_MS);
        await run;
        late(true); // die Antwort kommt nach der Zeitgrenze
        await vi.advanceTimersByTimeAsync(0);
        expect(sent).toEqual([false]);
        // die nächste Abfrage ist unabhängig und wird ausgewertet
        const next = poll.poll();
        late(true);
        await next;
        await vi.advanceTimersByTimeAsync(0);
        expect(sent).toEqual([false, true]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("A1/A3: das späte Ergebnis einer älteren Abfrage überschreibt nicht das Ergebnis der neueren", async () => {
      vi.useFakeTimers();
      try {
        const signal = createTaskbarSignal(send);
        signal.set(false);
        await vi.advanceTimersByTimeAsync(0);
        const resolvers: Array<(value: boolean) => void> = [];
        const read = (): Promise<boolean> => new Promise<boolean>((resolve) => resolvers.push(resolve));
        const poll = createTaskbarPoll(signal, read, { paused: () => false });
        const first = poll.poll();
        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_TIMEOUT_MS);
        await first;
        const second = poll.poll();
        resolvers[1]!(true); // neuere Abfrage: läuft
        await second;
        resolvers[0]!(false); // ältere, abgebrochene Abfrage meldet danach „läuft nicht“
        await vi.advanceTimersByTimeAsync(0);
        expect(sent).toEqual([false, true]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("A1: cancel (Abbau der Oberfläche) bricht die laufende Anfrage ab; ihr Ergebnis ändert das Zeichen nicht und zählt nicht als Ausfall", async () => {
      vi.useFakeTimers();
      try {
        const signal = createTaskbarSignal(send);
        signal.set(true);
        await vi.advanceTimersByTimeAsync(0);
        const { seen, read } = fetchMock(() => 1_000, () => false);
        const poll = createTaskbarPoll(signal, read, { paused: () => false, failureLimit: 1 });
        const run = poll.poll();
        await vi.advanceTimersByTimeAsync(10);
        poll.cancel();
        await run;
        expect(seen.signals[0]!.aborted).toBe(true);
        expect(seen.active).toBe(0);
        await poll.poll(); // nach cancel beginnt keine Abfrage mehr
        expect(seen.calls).toBe(1);
        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_MS * 3);
        expect(sent).toEqual([true]); // limit 1: wäre `cancel` ein Fehlversuch, wäre das Zeichen weg
      } finally {
        vi.useRealTimers();
      }
    });

    it("A1: ein `read`, das synchron wirft, ist ein Fehlversuch und blockiert nichts", async () => {
      const signal = createTaskbarSignal(send);
      signal.set(true);
      await settle();
      const poll = createTaskbarPoll(
        signal,
        () => {
          throw new Error("sofort");
        },
        { paused: () => false, failureLimit: 1 },
      );
      await poll.poll();
      await settle();
      expect(sent).toEqual([true, false]);
    });
  });

  describe("REQ-036 A1 — das Signal geht durch den API-Client bis in den Fetch", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("getRunningTimer(signal) reicht das Signal an fetch; ein Abbruch beendet die Anfrage mit AbortError", async () => {
      setConnection({ baseUrl: "http://127.0.0.1:1/api/v1", headerName: "X-Test", secret: "fixture" });
      const seen: Array<RequestInit | undefined> = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, init?: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
              seen.push(init);
              init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
            }),
        ),
      );
      const controller = new AbortController();
      const pending = getRunningTimer(controller.signal);
      expect(seen[0]?.signal).toBe(controller.signal);
      controller.abort();
      await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    });

    it("ohne Signal bleibt die Anfrage wie vorher (kein `signal` im Aufruf von fetch)", async () => {
      setConnection({ baseUrl: "http://127.0.0.1:1/api/v1", headerName: "X-Test", secret: "fixture" });
      const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify({ data: null }), { status: 200 }),
      );
      vi.stubGlobal("fetch", fetchSpy);
      await expect(getRunningTimer()).resolves.toBeNull();
      expect(fetchSpy.mock.calls[0]![1]).not.toHaveProperty("signal");
    });
  });

  describe("T2b — Zielwert 5 s: Konstanten und Takt (startTaskbarPollLoop)", () => {
    const PROCESSING_MARGIN_MS = 500; // Spielraum für Verarbeitung: Weg zur Hülle, Zusagen, Zeichnen

    it("die Konstanten halten die Grenze: Takt + Zeitgrenze + Verarbeitung < 5 s (Vorgabe: 2 s und 2 s)", () => {
      expect(TASKBAR_POLL_MS).toBe(2_000);
      expect(TASKBAR_POLL_TIMEOUT_MS).toBe(2_000);
      expect(TASKBAR_POLL_WORST_CASE_MS).toBe(TASKBAR_POLL_MS + TASKBAR_POLL_TIMEOUT_MS);
      expect(TASKBAR_POLL_MS + TASKBAR_POLL_TIMEOUT_MS + PROCESSING_MARGIN_MS).toBeLessThan(TASKBAR_EXTERNAL_LIMIT_MS);
      expect(TASKBAR_EXTERNAL_LIMIT_MS).toBe(5_000);
    });

    // Ein Dienst, der den Zustand beim Eingang der Anfrage liest und erst nach `latency` antwortet.
    const slowService = (latencyMs: () => number) => {
      const state = { remote: false, starts: [] as number[], running: 0, maxRunning: 0 };
      const read = async (): Promise<boolean> => {
        const seen = state.remote;
        state.starts.push(Date.now());
        state.running += 1;
        state.maxRunning = Math.max(state.maxRunning, state.running);
        try {
          await new Promise((resolve) => setTimeout(resolve, latencyMs()));
        } finally {
          state.running -= 1;
        }
        return seen;
      };
      return { state, read };
    };

    it("schlechtester Fall: Änderung gleich nach dem Lesen, Antwort knapp unter der Zeitgrenze — das Zeichen kommt vor 5 s", async () => {
      vi.useFakeTimers();
      try {
        const at: number[] = [];
        const signal = createTaskbarSignal(async (running) => {
          if (running) at.push(Date.now());
        });
        signal.set(false);
        const { state, read } = slowService(() => TASKBAR_POLL_TIMEOUT_MS - 1);
        const poll = createTaskbarPoll(signal, read, { paused: () => false });
        const stop = startTaskbarPollLoop(() => poll.poll());
        const t0 = Date.now();

        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_MS + 1); // erste Abfrage hat gelesen („läuft nicht“) und ist unterwegs
        expect(state.starts).toHaveLength(1);
        const changedAt = Date.now();
        state.remote = true; // Outlook startet den Timer unmittelbar nach dem Lesen
        await vi.advanceTimersByTimeAsync(TASKBAR_EXTERNAL_LIMIT_MS + 1_000);
        stop();

        expect(at).toHaveLength(1);
        const delay = at[0]! - changedAt;
        expect(delay).toBeLessThan(TASKBAR_EXTERNAL_LIMIT_MS - PROCESSING_MARGIN_MS);
        expect(delay).toBeLessThanOrEqual(TASKBAR_POLL_WORST_CASE_MS);
        expect(at[0]! - t0).toBeGreaterThan(TASKBAR_POLL_MS); // und nicht früher: die erste Antwort war veraltet
      } finally {
        vi.useRealTimers();
      }
    });

    it("schlechtester Fall bei hängender Abfrage: Zeitgrenze, dann sofort die nächste — wieder unter 5 s", async () => {
      vi.useFakeTimers();
      try {
        const at: number[] = [];
        const signal = createTaskbarSignal(async (running) => {
          if (running) at.push(Date.now());
        });
        signal.set(false);
        let hang = true;
        let remote = false;
        const starts: number[] = [];
        const read = (): Promise<boolean> => {
          starts.push(Date.now());
          return hang ? new Promise<boolean>(() => undefined) : Promise.resolve(remote);
        };
        const poll = createTaskbarPoll(signal, read, { paused: () => false });
        const stop = startTaskbarPollLoop(() => poll.poll());

        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_MS + 1); // erste Abfrage hängt
        const changedAt = Date.now();
        remote = true;
        hang = false; // der Dienst antwortet ab jetzt wieder
        await vi.advanceTimersByTimeAsync(TASKBAR_EXTERNAL_LIMIT_MS);
        stop();

        expect(starts[1]! - starts[0]!).toBe(TASKBAR_POLL_TIMEOUT_MS); // Ende der ersten (Zeitgrenze) = Beginn der zweiten
        expect(at).toHaveLength(1);
        expect(at[0]! - changedAt).toBeLessThan(TASKBAR_EXTERNAL_LIMIT_MS - PROCESSING_MARGIN_MS);
      } finally {
        vi.useRealTimers();
      }
    });

    it("der Abstand wird ab dem Start der Abfrage gemessen, nie überlappen zwei Abfragen, die nächste beginnt erst nach dem Ende der vorigen", async () => {
      vi.useFakeTimers();
      try {
        const latencies = [300, 1_999, 50, 1_999];
        let at = 0;
        const { state, read } = slowService(() => latencies[at++ % latencies.length]!);
        const loop = startTaskbarPollLoop(async () => void (await read()));
        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_MS * 4 + 10);
        loop();
        const t0 = state.starts[0]!;
        // Start-zu-Start genau ein Takt, auch wenn die Antwort schon früher da war (300 ms) oder spät (1 999 ms).
        expect(state.starts.map((start) => start - t0)).toEqual([0, 2_000, 4_000, 6_000]);
        expect(state.maxRunning).toBe(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("ist die Antwort langsamer als der Takt (Takt 100 ms, Antwort 250 ms), beginnt die nächste Abfrage erst nach deren Ende — ohne Pause und ohne Überlappung", async () => {
      vi.useFakeTimers();
      try {
        const { state, read } = slowService(() => 250);
        const stop = startTaskbarPollLoop(async () => void (await read()), { intervalMs: 100 });
        await vi.advanceTimersByTimeAsync(1_000);
        stop();
        const t0 = state.starts[0]!;
        expect(state.starts.slice(0, 4).map((start) => start - t0)).toEqual([0, 250, 500, 750]);
        expect(state.maxRunning).toBe(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("der Stopp beendet den Takt: keine Abfrage mehr, auch nicht aus einer laufenden", async () => {
      vi.useFakeTimers();
      try {
        const { state, read } = slowService(() => 500);
        const stop = startTaskbarPollLoop(async () => void (await read()));
        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_MS + 100); // eine Abfrage läuft
        stop();
        await vi.advanceTimersByTimeAsync(TASKBAR_POLL_MS * 5);
        expect(state.starts).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

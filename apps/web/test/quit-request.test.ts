import { beforeEach, describe, expect, it, vi } from "vitest";
import * as shell from "@takt/desktop/shell";
import { answerQuitRequest, subscribeQuitRequests } from "../src/app/connection";
import { backupBeforeQuit } from "../src/features/settings/api";

vi.mock("@takt/desktop/shell", () => ({
  isShellAvailable: vi.fn(),
  quit: vi.fn(),
  quitAcknowledge: vi.fn(),
  quitCancel: vi.fn(),
  onQuitRequested: vi.fn(),
}));
vi.mock("../src/features/settings/api", () => ({ backupBeforeQuit: vi.fn() }));

const calls: string[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  calls.length = 0;
  vi.mocked(shell.isShellAvailable).mockReturnValue(true);
  vi.mocked(shell.quitAcknowledge).mockImplementation(async () => void calls.push("ack"));
  vi.mocked(shell.quitCancel).mockImplementation(async () => void calls.push("cancel"));
  vi.mocked(shell.quit).mockImplementation(async () => void calls.push("quit"));
  vi.mocked(backupBeforeQuit).mockImplementation(async () => void calls.push("backup"));
});

describe("Beenden auf Anforderung der Hülle: Fensterkreuz und Menü (REQ-028 A2)", () => {
  it("bestätigt zuerst, sichert dann und beendet zuletzt", async () => {
    await answerQuitRequest();
    expect(calls).toEqual(["ack", "backup", "quit"]);
  });

  it("eine gescheiterte Sicherung hält das Beenden nicht auf", async () => {
    vi.mocked(backupBeforeQuit).mockRejectedValue(new Error("Platte voll"));
    await answerQuitRequest();
    expect(calls).toEqual(["ack", "quit"]);
  });

  it("eine hängende Sicherung wird nach der Frist abgebrochen und das Beenden folgt", async () => {
    vi.mocked(backupBeforeQuit).mockImplementation(
      (signal) =>
        new Promise<never>((_resolve, reject) => {
          calls.push("backup");
          signal?.addEventListener("abort", () => reject(new Error("abgebrochen")));
        }),
    );
    vi.useFakeTimers();
    try {
      const done = answerQuitRequest();
      await vi.advanceTimersByTimeAsync(3_100);
      await done;
    } finally {
      vi.useRealTimers();
    }
    expect(calls).toEqual(["ack", "backup", "quit"]);
  });

  it("scheitert das Beenden selbst, nimmt die Oberfläche die Anforderung zurück", async () => {
    vi.mocked(shell.quit).mockRejectedValue(new Error("nein"));
    await answerQuitRequest();
    expect(calls).toEqual(["ack", "backup", "cancel"]);
  });

  it("eine zweite Anforderung während der ersten läuft nicht doppelt", async () => {
    await Promise.all([answerQuitRequest(), answerQuitRequest()]);
    expect(calls.filter((call) => call === "quit")).toHaveLength(1);
    expect(calls.filter((call) => call === "backup")).toHaveLength(1);
  });

  it("ohne Hülle geschieht nichts, und das Abonnement ist ein leerer Abmelder", async () => {
    vi.mocked(shell.isShellAvailable).mockReturnValue(false);
    await answerQuitRequest();
    expect(calls).toEqual([]);
    const off = await subscribeQuitRequests(() => undefined);
    expect(shell.onQuitRequested).not.toHaveBeenCalled();
    expect(off()).toBeUndefined();
  });

  it("das Abonnement geht an die Hülle und gibt deren Abmelder zurück", async () => {
    const off = vi.fn();
    vi.mocked(shell.onQuitRequested).mockResolvedValue(off);
    const handler = vi.fn();
    expect(await subscribeQuitRequests(handler)).toBe(off);
    expect(shell.onQuitRequested).toHaveBeenCalledWith(handler);
  });
});

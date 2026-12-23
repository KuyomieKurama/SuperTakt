import { afterEach, describe, expect, it, vi } from "vitest";
import { printRecoveryKey } from "../../../src/features/settings/printRecoveryKey";

/** REQ-055 P4: the helper reports failure instead of throwing, and leaves no window with the key behind. */
const KEY = "BEISPIEL-AAAA-BBBB";

function fakeWindow(failingStep?: "write" | "focus" | "print") {
  const fail = (step: string): void => {
    if (step === failingStep) throw new Error(`${step} ${KEY}`);
  };
  return {
    document: { write: vi.fn((_html: string) => fail("write")), close: vi.fn() },
    focus: vi.fn(() => fail("focus")),
    print: vi.fn(() => fail("print")),
    close: vi.fn(),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("printRecoveryKey", () => {
  it("returns true and keeps the window after printing", () => {
    const frame = fakeWindow();
    vi.stubGlobal("window", { open: () => frame });
    expect(printRecoveryKey(KEY, "Titel <x>")).toBe(true);
    expect(frame.document.write.mock.calls[0]?.[0]).toContain(KEY);
    expect(frame.document.write.mock.calls[0]?.[0]).toContain("Titel &#60;x&#62;");
    expect(frame.close).not.toHaveBeenCalled();
  });

  it("returns false when no window opens", () => {
    vi.stubGlobal("window", { open: () => null });
    expect(printRecoveryKey(KEY, "Titel")).toBe(false);
  });

  it.each(["write", "focus", "print"] as const)("returns false and closes the window when %s throws", (step) => {
    const frame = fakeWindow(step);
    vi.stubGlobal("window", { open: () => frame });
    expect(printRecoveryKey(KEY, "Titel")).toBe(false);
    expect(frame.close).toHaveBeenCalledTimes(1);
  });
});

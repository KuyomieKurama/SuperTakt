import { describe, expect, it } from "vitest";
import { QUIT_BACKUP_MAX_MS } from "../src/app/connection";
import { QUIT_GRACE_MS } from "../src/app/ShellStatus";
import { backupTexts } from "../src/features/settings/backupTexts";

describe("Sicherung beim Beenden (REQ-028 A2)", () => {
  it("wartet kürzer, als die Oberfläche das Beenden für hängend hält", () => {
    expect(QUIT_BACKUP_MAX_MS).toBeGreaterThan(0);
    expect(QUIT_BACKUP_MAX_MS).toBeLessThan(QUIT_GRACE_MS);
  });

  it("nennt in keinem Satz einen Pfad oder Schlüssel, nur die Beispiele für den Zielordner", () => {
    const text = backupTexts();
    const sentences = [text.lead, text.warnNever, text.warnLocalFailed, text.warnOverdue(3), text.warnExtraFailed, text.restoreLead("1.1.2026")];
    for (const sentence of sentences) expect(sentence).not.toMatch(/[A-Z]:\\|\\\\\\\\/);
    expect(text.size(10)).toBe("1 KB");
    expect(text.size(5 * 1_048_576)).toBe("5.0 MB");
  });
});

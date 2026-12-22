const escapeHtml = (value: string): string => value.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

/**
 * Prints the recovery key in an empty window of its own. Returns false when printing could not be started
 * (REQ-055 P4). True only means that nothing threw, not that a sheet came out of a printer.
 */
export function printRecoveryKey(recoveryKey: string, title: string): boolean {
  let frame: Window | null = null;
  try {
    frame = window.open("", "_blank", "width=640,height=480");
    if (frame === null) return false;
    const heading = escapeHtml(title);
    frame.document.write(`<!doctype html><title>${heading}</title><h1 style="font:600 18px sans-serif">${heading}</h1><p style="font:600 22px monospace;letter-spacing:.08em;word-break:break-all">${escapeHtml(recoveryKey)}</p>`);
    frame.document.close();
    frame.focus();
    frame.print();
    return true;
  } catch {
    // The error is dropped on purpose: its text could quote the document, and with it the key.
    // The window already shows the key, so it must not stay open.
    frame?.close();
    return false;
  }
}

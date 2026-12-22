/**
 * SuperTakt — der Halter des Datenschlüssels im Dienst (REQ-026 D12/D13).
 *
 * Der Dienst bekommt DK von der Hülle über `stdin` (nie Argument, nie
 * Umgebungsvariable) und reicht ihn über diesen Halter an alles weiter, was
 * Dateien neben der Datenbank schreibt: Bildkopien, E-Mail-Dateien, Archive,
 * Geheimnisse. Der Halter verschlüsselt und entschlüsselt; er kennt keine
 * Pfade.
 *
 * Was JavaScript **nicht** kann: Zeichenketten überschreiben. DK liegt als
 * `Buffer` (löschbar, {@link DataProtector.destroy}) und als SQL-Zeichenkette im
 * Treiberaufruf (nicht löschbar) im Prozessspeicher. Speicherabbilder und
 * Auslagerungsdatei sind nicht abgedeckt (Bedrohungsmodell RR-2).
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { openBytes, sealBytes, type EnvelopePurpose } from './envelope.ts';

export class DataProtector {
  readonly #key: Buffer;
  readonly #recoveryWrap: (() => string | undefined) | undefined;

  /** `recoveryWrap` liefert die Hülle für Archive (Merkmal 1 im Kopf), solange es eine gibt. */
  constructor(dataKey: Uint8Array, recoveryWrap?: () => string | undefined) {
    if (dataKey.length !== 32) throw new Error('Der Datenschlüssel muss 32 Bytes lang sein.');
    this.#key = Buffer.from(dataKey);
    this.#recoveryWrap = recoveryWrap;
  }

  seal(purpose: EnvelopePurpose, plaintext: Uint8Array): Buffer {
    const wrap = purpose === 'archive' ? this.#recoveryWrap?.() : undefined;
    return sealBytes(this.#key, purpose, plaintext, wrap === undefined ? {} : { recoveryWrap: wrap });
  }

  open(purpose: EnvelopePurpose, sealed: Uint8Array): Buffer {
    return openBytes(this.#key, purpose, sealed);
  }

  /** Der Schlüssel als Kopie für den Treiber. Der Aufrufer löscht die Kopie. */
  databaseKey(): Buffer {
    return Buffer.from(this.#key);
  }

  readFile(purpose: EnvelopePurpose, file: string): Buffer {
    return this.open(purpose, readFileSync(file));
  }

  writeFile(purpose: EnvelopePurpose, file: string, plaintext: Uint8Array, mode: number): void {
    writeFileSync(file, this.seal(purpose, plaintext), { mode });
  }

  destroy(): void {
    this.#key.fill(0);
  }
}

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { confirmedNewTodo, emptyQuickFields, IdleNewTodo, newTodoLabel, titleRejection, unconfirmedNewTodo } from '../../../src/features/timer/IdleNewTodo';
import { IdleTaskSelect } from '../../../src/features/timer/IdleTaskSelect';
import type { ForeignText } from '../../../src/api/types';

const fields = (quickTitle: string, quickCall = '') => ({ ...emptyQuickFields, quickOpen: true, quickTitle, quickCall });

describe('A-24.4: Schnellanlage im Inaktivitätsdialog — dieselbe Prüfung wie im Zuweisungsdialog (A-6.10)', () => {
  it('verlangt einen Titel; Leerraum zählt nicht', () => {
    expect(confirmedNewTodo(fields(''))).toBeNull();
    expect(confirmedNewTodo(fields('   '))).toBeNull();
  });
  it('nimmt Titel ohne Call-Nummer als null', () => {
    expect(confirmedNewTodo(fields('  X  '))).toEqual({ title: 'X', callNumber: null });
    expect(confirmedNewTodo(fields('X', '   '))).toEqual({ title: 'X', callNumber: null });
  });
  it('nimmt eine zulässige Call-Nummer getrimmt und weist eine unzulässige ab', () => {
    expect(confirmedNewTodo(fields('X', ' CALL-42 '))).toEqual({ title: 'X', callNumber: 'CALL-42' });
    expect(confirmedNewTodo(fields('X', 'ab'))).toBeNull();
    expect(confirmedNewTodo(fields('X', 'ä!?'))).toBeNull();
    expect(confirmedNewTodo(fields('X', 'a'.repeat(65)))).toBeNull();
  });
});

describe('REQ-053: der Titel wird mit der Regel des Dienstes geprüft, nicht erst beim Buchen', () => {
  const CHARACTERS: Record<string, string> = { 'LRM U+200E': '\u200e', 'RLO U+202E': '\u202e', 'Tab': '\t', 'Steuerzeichen U+0085': '\u0085', 'DEL': '\u007f' };
  for (const [name, character] of Object.entries(CHARACTERS)) {
    it(`weist einen Titel mit ${name} ab (der Dienst antwortet sonst „Die Eingabe ist unvollständig oder unzulässig.“)`, () => {
      expect(titleRejection(`Test anlage${character}über xyz`)).toBe('forbidden_characters');
      expect(confirmedNewTodo(fields(`Test anlage${character}über xyz`))).toBeNull();
    });
  }
  it('weist einen zu langen Titel ab und nimmt die Obergrenze an', () => {
    expect(titleRejection('x'.repeat(501))).toBe('too_long');
    expect(titleRejection('x'.repeat(500))).toBeNull();
  });
  it('nimmt den Titel aus dem Screenshot an — Umlaut, Leerzeichen, auch geschütztes und Null-Breite', () => {
    expect(confirmedNewTodo(fields('Test anlage über xyz'))).toEqual({ title: 'Test anlage über xyz', callNumber: null });
    expect(titleRejection('Test\u00a0anlage u\u0308ber\u200bxyz 😀')).toBeNull();
  });
  it('zeigt am Titelfeld, was nicht stimmt — nach dem Versuch, die Aufgabe anzulegen', () => {
    const markup = newTodoMarkup({ fields: { quickOpen: true, quickTitle: 'Test\u200e', quickAttempted: true } });
    expect(markup).toContain('unsichtbare Steuer- oder Richtungszeichen');
    expect(newTodoMarkup({ fields: { quickOpen: true, quickTitle: 'Test', quickAttempted: true } })).not.toContain('unsichtbare');
  });
});

const noop = () => undefined;
const selectMarkup = (extra: Record<string, unknown>): string => renderToStaticMarkup(createElement(IdleTaskSelect, {
  label: 'Todo', value: '', title: '' as ForeignText, allowPause: false, disabled: false, onChange: noop, ...extra,
}));
const newTodoMarkup = (props: { newTodo?: { title: string; callNumber: string | null } | null; fields?: Partial<typeof emptyQuickFields> }): string => renderToStaticMarkup(createElement(IdleNewTodo, {
  newTodo: props.newTodo ?? null, fields: { ...emptyQuickFields, ...props.fields }, onChange: noop, onCreated: noop,
}));

describe('A-24.4 R2 / A1: das Auswahlfeld trägt die gewählte neue Aufgabe', () => {
  it('benennt die neue Aufgabe mit Titel und Kennzeichnung „neu“, mit Call-Nummer, wenn es eine gibt', () => {
    expect(newTodoLabel({ title: 'Telefonat', callNumber: null })).toBe('Telefonat – neu');
    expect(newTodoLabel({ title: 'Telefonat', callNumber: 'IDLE-1' })).toBe('Telefonat (IDLE-1) – neu');
  });
  it('zeigt im Feld den Titel statt des Platzhalters', () => {
    const html = selectMarkup({ newLabel: 'Telefonat (IDLE-1) – neu' });
    expect(html).toContain('value="Telefonat (IDLE-1) – neu"');
  });
  it('zeigt ohne neue Aufgabe weiter den Titel der gewählten Aufgabe bzw. den leeren Platzhalter', () => {
    expect(selectMarkup({ value: 'a', title: 'Bestand' as ForeignText })).toContain('value="Bestand"');
    expect(selectMarkup({})).toContain('value=""');
  });
});

describe('A-24.4 R2 / A2 und A3: Bestätigung als Live-Region, eigener Text für den Inaktivitätsdialog', () => {
  it('trägt die Live-Region immer im Baum (leer, solange nichts gewählt ist)', () => {
    const html = newTodoMarkup({});
    expect(html).toContain('<div class="idle-new__live" role="status" aria-live="polite"></div>');
  });
  it('sagt „wird beim Buchen angelegt“ in der Live-Region, nicht „Zuweisen“', () => {
    const html = newTodoMarkup({ newTodo: { title: 'Telefonat', callNumber: null } });
    expect(html).toContain('<div class="idle-new__live" role="status" aria-live="polite"><p class="dialog__hint">Neue Aufgabe „Telefonat“ – wird beim Buchen angelegt.</p></div>');
    expect(html).not.toContain('beim Zuweisen');
  });
});

describe('A-24.4 R2 / A4: offene, gültige Maske beim Buchen', () => {
  const open = { quickOpen: true, quickTitle: 'Telefonat', quickCall: '' };
  it('erkennt die offene, gültige und noch nicht übernommene Maske', () => {
    expect(unconfirmedNewTodo({ ...emptyQuickFields, ...open })).toBe(true);
    expect(unconfirmedNewTodo({ ...emptyQuickFields, ...open, quickTitle: '  ' })).toBe(false);
    expect(unconfirmedNewTodo({ ...emptyQuickFields, ...open, quickCall: 'ä!' })).toBe(false);
    expect(unconfirmedNewTodo({ ...emptyQuickFields, ...open, quickOpen: false })).toBe(false);
  });
  it('zeigt erst nach dem Buchungsversuch die feldnahe Meldung mit dem Namen der Schaltfläche', () => {
    const before = newTodoMarkup({ fields: open });
    expect(before).not.toContain('erst mit „Als Ziel anlegen“');
    const after = newTodoMarkup({ fields: { ...open, quickUnconfirmed: true } });
    expect(after).toMatch(/<div class="idle-new__pending" role="alert"><p class="field__error">Die neue Aufgabe wird erst mit „Als Ziel anlegen“ übernommen/);
    expect(after).not.toContain('Wählen Sie das Todo aus');
  });
  it('lässt die Meldung stehen, solange die Eingaben gültig sind, und nimmt sie zurück, wenn sie es nicht mehr sind', () => {
    expect(newTodoMarkup({ fields: { ...open, quickTitle: '', quickUnconfirmed: true } })).not.toContain('erst mit „Als Ziel anlegen“');
  });
});

import { describe, expect, it } from 'vitest';
import { confirmedNewTodo, emptyQuickFields } from '../../../src/features/timer/IdleNewTodo';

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

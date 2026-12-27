import { describe, expect, it } from 'vitest';

import { MAX_CHECKLIST_TEXT_CHARACTERS, checkChecklistText } from '../src/checklist.ts';

describe('checkChecklistText (A-2.7, REQ-071)', () => {
  it('trims and accepts up to 500 characters', () => {
    expect(checkChecklistText('  Angebot prüfen  ')).toEqual({ ok: true, value: 'Angebot prüfen' });
    expect(MAX_CHECKLIST_TEXT_CHARACTERS).toBe(500);
    expect(checkChecklistText(` ${'x'.repeat(500)} `).ok).toBe(true);
  });

  it.each([
    ['', 'empty'],
    [' \t\n ', 'empty'],
    ['x'.repeat(501), 'too_long'],
    ['a\nb', 'forbidden_character'],
    ['a\u0000b', 'forbidden_character'],
    ['a\u202Eb', 'forbidden_character'],
    ['a\u200Fb', 'forbidden_character'],
  ])('refuses %j as %s', (text, reason) => {
    expect(checkChecklistText(text)).toEqual({ ok: false, reason });
  });
});

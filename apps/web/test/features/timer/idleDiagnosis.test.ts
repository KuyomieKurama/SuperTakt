import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TaktApiError, TaktTransportError } from '../../../src/api/client';
import type { ForeignText } from '../../../src/api/types';
import { IdleFailureMessage, idleDiagnosisText, idleFailureOf } from '../../../src/features/timer/idleDiagnosis';

/** D1/D2 (REQ-053): the dialog names what the service refused; the copied block carries no content. */
const validation = new TaktApiError(422, {
  code: 'validation_error',
  message: 'Die Eingabe ist unvollständig oder unzulässig.',
  details: [{ field: 'allocations.0.newTodo.title', message: 'Steuerzeichen und Richtungszeichen sind in einem Namen nicht erlaubt.', code: 'custom' } as never],
});

const SECRET_TITLE = 'GEHEIMER-TITEL über Kunde Müller';
const SECRET_NOTE = 'GEHEIME-NOTIZ Rechnung 4711';
const SECRET_CALL = 'CALL-GEHEIM-99';

const input = (failure = idleFailureOf(validation)) => ({
  failure,
  version: '1.4.2' as string | null,
  at: new Date('2026-12-14T23:00:40.789Z'),
  periods: [{ startedAt: '2026-12-14T22:59:03Z', returnedAt: '2026-12-14T23:00:07Z' as string | null }],
  phaseSeconds: 64,
  allocations: [{ newTodo: { title: SECRET_TITLE, callNumber: SECRET_CALL }, seconds: 64, note: SECRET_NOTE as ForeignText }],
  resume: true,
});

describe('D1: idleFailureOf — was der Dienst abgelehnt hat', () => {
  it('übernimmt Code, Meldung, Status und feldbezogene Details des Dienstes', () => {
    expect(idleFailureOf(validation)).toEqual({
      code: 'validation_error', status: 422, message: 'Die Eingabe ist unvollständig oder unzulässig.',
      details: [{ field: 'allocations.0.newTodo.title', message: 'Steuerzeichen und Richtungszeichen sind in einem Namen nicht erlaubt.', code: 'custom' }],
    });
  });
  it('Verbindungsfehler tragen keinen Dienstcode und keine Details', () => {
    const failure = idleFailureOf(new TaktTransportError('Keine Antwort.'));
    expect(failure).toMatchObject({ code: 'transport_error', status: null, message: 'Keine Antwort.', details: [] });
  });
  it('ein unbekannter Wurf bekommt einen Schlüssel und die Meldung der Oberfläche', () => {
    expect(idleFailureOf(new Error('kaputt'))).toMatchObject({ code: 'client_error', status: null, message: 'kaputt', details: [] });
  });
});

describe('D1: IdleFailureMessage — der Dialog zeigt mehr als den Allgemeintext', () => {
  const markup = renderToStaticMarkup(createElement(IdleFailureMessage, { failure: idleFailureOf(validation), copy: () => undefined, copied: null }));
  it('nennt Meldung, Code und das betroffene Feld samt Dienstmeldung', () => {
    expect(markup).toContain('Die Eingabe ist unvollständig oder unzulässig.');
    expect(markup).toContain('validation_error');
    expect(markup).toContain('Titel der neuen Aufgabe');
    expect(markup).toContain('Steuerzeichen und Richtungszeichen sind in einem Namen nicht erlaubt.');
  });
  it('bietet „Diagnose kopieren“ an', () => {
    expect(markup).toContain('Diagnose kopieren');
  });
});

describe('D2: idleDiagnosisText — Textblock zum Kopieren', () => {
  const text = idleDiagnosisText(input());
  it('enthält Version, Zeitpunkt, Code, Meldung, Details, Phase, Abschnitte, Summe und resume', () => {
    expect(text).toContain('App-Version: 1.4.2');
    expect(text).toContain('Zeitpunkt: 2026-12-14T23:00:40Z');
    expect(text).toContain('Fehlercode: validation_error');
    expect(text).toContain('HTTP-Status: 422');
    expect(text).toContain('Meldung: Die Eingabe ist unvollständig oder unzulässig.');
    expect(text).toContain('allocations.0.newTodo.title: Steuerzeichen und Richtungszeichen sind in einem Namen nicht erlaubt. (custom)');
    expect(text).toContain('Phase: Start 2026-12-14T22:59:03Z, Rückkehr 2026-12-14T23:00:07Z, 64 Sekunden, frühere Phasen: 0');
    expect(text).toContain('1. Art: neu, 64 Sekunden');
    expect(text).toContain('Summe der Abschnitte: 64 Sekunden');
    expect(text).toContain('Timer danach weiterlaufen: ja');
  });
  it('unterscheidet bestehende Aufgabe, neue Aufgabe und Pause', () => {
    const kinds = idleDiagnosisText({ ...input(), resume: false, allocations: [
      { todoId: 'abc', seconds: 30, note: SECRET_NOTE as ForeignText },
      { newTodo: { title: SECRET_TITLE, callNumber: null }, seconds: 20, note: '' as ForeignText },
      { todoId: null, seconds: 14, note: '' as ForeignText },
    ] });
    expect(kinds).toContain('1. Art: bestehend, 30 Sekunden');
    expect(kinds).toContain('2. Art: neu, 20 Sekunden');
    expect(kinds).toContain('3. Art: Pause, 14 Sekunden');
    expect(kinds).toContain('Summe der Abschnitte: 64 Sekunden');
    expect(kinds).toContain('Timer danach weiterlaufen: nein');
  });
  it('zählt frühere Phasen und weist eine offene Rückkehr aus', () => {
    const many = idleDiagnosisText({ ...input(), periods: [
      { startedAt: '2026-12-14T20:00:00Z', returnedAt: '2026-12-14T20:10:00Z' },
      { startedAt: '2026-12-14T22:59:03Z', returnedAt: null },
    ], phaseSeconds: 700 });
    expect(many).toContain('Phase: Start 2026-12-14T22:59:03Z, Rückkehr offen, 700 Sekunden, frühere Phasen: 1');
  });
  it('Datenschutz: kein Titel, keine Notiz, keine Call-Nummer, keine Kennung', () => {
    const everything = [text, renderToStaticMarkup(createElement(IdleFailureMessage, { failure: idleFailureOf(validation), copy: () => undefined, copied: null }))].join('\n');
    for (const secret of [SECRET_TITLE, SECRET_NOTE, SECRET_CALL, 'Müller', '4711']) expect(everything).not.toContain(secret);
    expect(idleDiagnosisText({ ...input(), allocations: [{ todoId: 'todo-id-0815', seconds: 64, note: '' as ForeignText }] })).not.toContain('todo-id-0815');
  });
  it('Datenschutz: Inhalt in Anführungszeichen einer Dienstmeldung wird nicht übernommen', () => {
    const leaky = new TaktApiError(422, { code: 'validation_error', message: `Das Feld „${SECRET_TITLE}“ ist ungültig: "${SECRET_NOTE}".`, details: [{ field: 'allocations.0.note', message: `Unrecognized key: "${SECRET_CALL}"`, code: 'unrecognized_keys' } as never] });
    const out = idleDiagnosisText(input(idleFailureOf(leaky)));
    for (const secret of [SECRET_TITLE, SECRET_NOTE, SECRET_CALL]) expect(out).not.toContain(secret);
    expect(out).toContain('Fehlercode: validation_error');
  });
  it('ohne Hülle (Browser) steht „unbekannt“ als Version', () => {
    expect(idleDiagnosisText({ ...input(), version: null })).toContain('App-Version: unbekannt');
  });
});

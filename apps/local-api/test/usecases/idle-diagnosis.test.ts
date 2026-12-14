import { afterEach, describe, expect, it } from 'vitest';
import { call, startService } from '../support/service.ts';
import { recordLogs } from '../support/record-logs.ts';

/**
 * REQ-053. B1/B4: der Ablauf aus dem Nutzer-Screenshot und seine Verwandten über den echten HTTP-Weg
 * (Zod, Route, Anwendungsfall, In-Memory-SQLite, keine Mocks). D3: abgelehnte Zuordnungen stehen
 * inhaltsfrei im Protokoll des Dienstes.
 */
const PHASE_START = '2026-12-14T22:59:03Z'; // 23:59:03 Europe/Berlin
const PHASE_END = '2026-12-14T23:00:07Z'; // 00:00:07 Berlin — über die lokale Mitternacht, 64 Sekunden
const SECRET_TITLE = 'GEHEIMER-TITEL über Kunde Müller';
const SECRET_NOTE = 'GEHEIME-NOTIZ Rechnung 4711';
const SECRET_CALL = 'CALL-GEHEIM-99';

type Json = { data?: Record<string, any>; error?: { code: string; message: string; details?: { field: string; code: string; message: string }[] } };
let services: Awaited<ReturnType<typeof startService>>[] = [];
afterEach(() => { for (const service of services) service.database?.close(); services = []; });

async function idleSession(options: { todo: 'none' | 'existing'; start?: string; end?: string; zone?: string; withLogs?: boolean }) {
  const start = Date.parse(options.start ?? PHASE_START);
  let now = start - 3_600_000;
  const logs = recordLogs();
  const service = await startService({ clock: () => new Date(now), timeZone: options.zone ?? 'Europe/Berlin', logger: logs.logger });
  services.push(service);
  const send = (method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown) => call(service, method, path, body);
  await send('PATCH', '/settings', { idleThresholdMinutes: 1 });
  const todoId = options.todo === 'existing' ? ((await send('POST', '/todos', { title: 'Vorhanden' })).json as Json).data!['todo'].id as string : null;
  const entryId = ((await send('POST', '/timer/start', { todoId })).json as Json).data!['started'].id as string;
  now = start + 70_000;
  const begun = await send('POST', '/timer/idle/begin', { entryId, startedAt: options.start ?? PHASE_START, returnedAt: options.end ?? PHASE_END });
  expect(begun.status).toBe(200);
  now = Date.parse(options.end ?? PHASE_END) + 30_000;
  return { send, entryId, todoId, logs, seconds: Math.floor((Date.parse(options.end ?? PHASE_END) - start) / 1000) };
}

describe('B4: Ablauf aus dem Nutzer-Screenshot (REQ-053 (1))', () => {
  for (const resume of [true, false]) {
    it(`neue Aufgabe ohne Call-Nummer, Timer ohne Aufgabe, 00:01:04 über Mitternacht — resume=${String(resume)}`, async () => {
      const s = await idleSession({ todo: 'none' });
      const res = await s.send('POST', '/timer/idle/resolve', { id: s.entryId, resume, allocations: [{ newTodo: { title: 'Test anlage über xyz', callNumber: null }, seconds: s.seconds, note: '' }] });
      expect(res.status).toBe(200);
      expect((res.json as Json).data).toMatchObject({ recordedSeconds: 64, breakSeconds: 0, resumed: resume, alreadyResolved: false });
      const todos = ((await s.send('GET', '/todos')).json as Json).data!['items'] as { title: string }[];
      expect(todos.map(todo => todo.title)).toEqual(['Test anlage über xyz']);
    });
  }
});

describe('B4: bestehende Aufgabe (REQ-053 (2))', () => {
  for (const todo of ['none', 'existing'] as const) for (const resume of [true, false]) for (const note of ['', 'Leistung']) {
    it(`Timer ${todo === 'none' ? 'ohne' : 'mit'} Aufgabe, vorhandenes Todo gewählt, resume=${String(resume)}, Notiz=${JSON.stringify(note)}`, async () => {
      const s = await idleSession({ todo });
      const target = ((await s.send('POST', '/todos', { title: 'Zielaufgabe' })).json as Json).data!['todo'].id as string;
      const res = await s.send('POST', '/timer/idle/resolve', { id: s.entryId, resume, allocations: [{ todoId: target, seconds: s.seconds, note }] });
      expect(res.status).toBe(200);
      expect((res.json as Json).data).toMatchObject({ recordedSeconds: 64, resumed: resume });
    });
  }
});

describe('B1: Matrix der Variationen aus A-24 — jede erlaubte Eingabe wird gebucht', () => {
  const zones = ['Europe/Berlin', 'UTC'];
  const phases = [
    { name: 'über Mitternacht', start: PHASE_START, end: PHASE_END },
    { name: 'tagsüber', start: '2026-12-14T10:15:00Z', end: '2026-12-14T10:16:04Z' },
    { name: 'sekundengenau an der Schwelle', start: '2026-12-14T10:15:00Z', end: '2026-12-14T10:16:00Z' },
  ];
  for (const zone of zones) for (const phase of phases) for (const todo of ['none', 'existing'] as const) for (const kind of ['neu', 'bestehend', 'geteilt']) {
    it(`${zone} · ${phase.name} · Timer ${todo === 'none' ? 'ohne' : 'mit'} Aufgabe · ${kind}`, async () => {
      const s = await idleSession({ todo, zone, start: phase.start, end: phase.end });
      const target = ((await s.send('POST', '/todos', { title: 'Zielaufgabe' })).json as Json).data!['todo'].id as string;
      const half = Math.floor(s.seconds / 2);
      const allocations = kind === 'neu' ? [{ newTodo: { title: 'Neu', callNumber: 'CALL-42' }, seconds: s.seconds, note: 'x' }]
        : kind === 'bestehend' ? [{ todoId: target, seconds: s.seconds, note: '' }]
        : [{ todoId: target, seconds: half, note: '' }, { newTodo: { title: 'Neu', callNumber: null }, seconds: s.seconds - half - 1, note: '' }, { todoId: null, seconds: 1, note: '' }];
      const res = await s.send('POST', '/timer/idle/resolve', { id: s.entryId, resume: true, allocations });
      expect(res.status, res.text).toBe(200);
      expect((await s.send('GET', '/timer/idle')).json).toMatchObject({ data: null });
    });
  }
});

describe('D3: abgelehnte Zuordnungen stehen inhaltsfrei im Protokoll', () => {
  const lineFor = (lines: { level: string; message: string; reason?: string }[]) => lines.find(line => line.reason?.startsWith('idle_resolve_rejected'));

  it('Zod-Ablehnung (Steuerzeichen im Titel): eine Zeile mit Code, Phase, Abschnitten, Summe und resume', async () => {
    const s = await idleSession({ todo: 'none' });
    const res = await s.send('POST', '/timer/idle/resolve', { id: s.entryId, resume: true, allocations: [{ newTodo: { title: `${SECRET_TITLE}\u200e`, callNumber: SECRET_CALL }, seconds: 64, note: SECRET_NOTE }] });
    expect(res.status).toBe(422);
    const line = lineFor(s.logs.lines);
    expect(line).toMatchObject({ level: 'warn', message: 'Inaktivitäts-Zuordnung abgelehnt' });
    expect(line?.reason).toBe('idle_resolve_rejected code=validation_error periods=1 phase=64 sum=64 sections=1 fresh=1 existing=0 resume=1');
    const field = s.logs.lines.find(entry => entry.reason?.startsWith('idle_resolve_field'));
    expect(field?.reason).toBe('idle_resolve_field field=allocations_0_newtodo_title issue=custom');
  });

  it('fachliche Ablehnung (Summe passt nicht zur Phase): Code des Dienstes und die Summe', async () => {
    const s = await idleSession({ todo: 'none' });
    const target = ((await s.send('POST', '/todos', { title: 'Ziel' })).json as Json).data!['todo'].id as string;
    const res = await s.send('POST', '/timer/idle/resolve', { id: s.entryId, resume: false, allocations: [{ todoId: target, seconds: 40, note: '' }, { todoId: null, seconds: 10, note: '' }] });
    expect(res.status).toBe(422);
    expect(lineFor(s.logs.lines)?.reason).toBe('idle_resolve_rejected code=validation_error periods=1 phase=64 sum=50 sections=2 fresh=0 existing=1 resume=0');
  });

  it('Datenschutz: weder Titel noch Notiz noch Call-Nummer noch Kennungen gelangen in eine Zeile', async () => {
    const s = await idleSession({ todo: 'existing' });
    const bodies = [
      { id: s.entryId, resume: true, allocations: [{ newTodo: { title: `${SECRET_TITLE}\u200e`, callNumber: SECRET_CALL }, seconds: 64, note: SECRET_NOTE }] },
      { id: s.entryId, resume: true, allocations: [{ newTodo: { title: SECRET_TITLE, callNumber: 'ä!' }, seconds: 64, note: SECRET_NOTE }] },
      { id: s.entryId, resume: true, allocations: [{ newTodo: { title: SECRET_TITLE, callNumber: SECRET_CALL, unbekannt: SECRET_NOTE }, seconds: 64, note: SECRET_NOTE }] },
      { id: s.entryId, resume: true, allocations: [{ todoId: 'x', newTodo: { title: SECRET_TITLE }, seconds: 64, note: SECRET_NOTE }] },
    ];
    for (const body of bodies) expect((await s.send('POST', '/timer/idle/resolve', body)).status).toBe(422);
    const rejected = s.logs.lines.filter(line => line.reason?.startsWith('idle_resolve'));
    expect(rejected.length).toBeGreaterThanOrEqual(4);
    const everything = JSON.stringify(s.logs.lines);
    for (const secret of [SECRET_TITLE, SECRET_NOTE, SECRET_CALL, 'Müller', '4711', s.entryId, s.todoId!]) expect(everything).not.toContain(secret);
  });

  it('eine erfolgreiche Zuordnung schreibt keine Ablehnungszeile', async () => {
    const s = await idleSession({ todo: 'none' });
    const res = await s.send('POST', '/timer/idle/resolve', { id: s.entryId, resume: true, allocations: [{ newTodo: { title: 'Neu', callNumber: null }, seconds: 64, note: '' }] });
    expect(res.status).toBe(200);
    expect(s.logs.lines.filter(line => line.reason?.startsWith('idle_resolve'))).toEqual([]);
  });
});

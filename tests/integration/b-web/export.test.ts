/** Stage B: web client, export preview, export run, export status. The export folder is a throwaway folder. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readdir, readFile } from 'node:fs/promises';

import { createTimeEntry, listTimeEntries } from '../../../apps/web/src/features/bookings/api.ts';
import {
  createExportTemplate,
  listExportAudit,
  previewExport,
  runExport,
} from '../../../apps/web/src/features/export/api.ts';
import { updateSettings } from '../../../apps/web/src/features/settings/api.ts';
import { createTodo } from '../../../apps/web/src/features/todos/api.ts';
import { call } from '../support/http.ts';
import { startIntegrationService, type IntegrationService } from '../support/service.ts';
import { connectWebClient } from '../support/web.ts';

let service: IntegrationService;

beforeEach(async () => {
  service = await startIntegrationService();
  connectWebClient(service);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await service.stop();
});

const NOTE = 'VERMERK-NUR-INTERN';
const PERFORMANCE = 'Leistung: Pruefung Ärger & Co';
const base64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

async function bookedTodo(): Promise<string> {
  const todoId = (await createTodo({ title: 'Erfundene Exportaufgabe', callNumber: '1234567', note: NOTE })).todo.id;
  await createTimeEntry({ todoId, startedAt: '2026-03-09T08:00:00Z', endedAt: '2026-03-09T08:30:00Z', note: PERFORMANCE });
  return todoId;
}

const statuses = () => service.rows('SELECT export_status AS status, export_count AS count FROM time_entry');

describe('export', () => {
  it('previews and writes base64 of the performance text only, never the note, and marks the booking', async () => {
    await bookedTodo();
    await updateSettings({ exportDirectory: service.exportDirectory });

    const preview = await previewExport(null);
    expect(preview.rows).toEqual([
      { Call: '1234567', Zeit: 0.5, Notiz: base64(PERFORMANCE), WindowsUser: 'test.benutzer' },
    ]);
    expect(statuses()).toEqual([{ status: 'open', count: 0 }]);

    const { run } = await runExport(null);

    const names = await readdir(service.exportDirectory);
    expect(names).toHaveLength(1);
    const content = await readFile(`${service.exportDirectory}/${names[0]}`, 'utf8');
    expect(JSON.parse(content.replace(/^\uFEFF/, ''))).toEqual(preview.rows);
    expect(content).not.toContain(NOTE);
    expect(content).not.toContain(base64(NOTE));
    expect(statuses()).toEqual([{ status: 'exported', count: 1 }]);
    expect((await listTimeEntries({ exportStatus: 'exported' })).items).toHaveLength(1);
    expect((await listExportAudit()).items.map((a) => [a.event, a.exportRunId])).toEqual([['exported', run.id]]);
  });

  it('a plain text template delivers the performance text in clear, still without the note', async () => {
    await bookedTodo();
    const template = await createExportTemplate('Erfundene Klartextvorlage', {
      version: 1,
      fields: [{ name: 'Leistung', source: 'group.bookingNotes', transformation: 'raw' }],
    });

    const preview = await previewExport(template.id);

    expect(preview.rows).toEqual([{ Leistung: PERFORMANCE }]);
    expect(JSON.stringify(preview)).not.toContain(NOTE);
  });

  it('never delivers checklist items, whatever source and transformation a template uses (A-2.7, REQ-071)', async () => {
    const ITEM = 'PUNKT-NUR-INTERN';
    const todoId = await bookedTodo();
    const added = await call(service, 'POST', `/todos/${todoId}/checklist`, { texts: [ITEM] });
    expect(added.status).toBe(201);
    await updateSettings({ exportDirectory: service.exportDirectory });

    const sources = (await call(service, 'GET', '/export/sources')).data as unknown;
    const paths = [...new Set(JSON.stringify(sources).match(/(?:todo|group|system)\.[A-Za-z]+/g))];
    expect(paths).toContain('todo.title');
    const template = await createExportTemplate('Alle Quellen', {
      version: 1,
      fields: paths.flatMap((source) =>
        (['raw', 'base64'] as const).map((transformation) => ({ name: `${source.replace('.', '_')}-${transformation}`, source, transformation }))),
    } as Parameters<typeof createExportTemplate>[1]);

    const preview = await previewExport(template.id);
    expect(JSON.stringify(preview)).toContain(base64('Erfundene Exportaufgabe'));
    await runExport(template.id);
    const [name] = await readdir(service.exportDirectory);
    const content = await readFile(`${service.exportDirectory}/${name}`, 'utf8');
    expect(content).toContain(base64('Erfundene Exportaufgabe'));
    for (const output of [JSON.stringify(preview), content]) {
      expect(output).not.toContain(ITEM);
      expect(output).not.toContain(base64(ITEM));
      expect(output.toLowerCase()).not.toContain('checklist');
    }
  });

  it('without an export folder the run arrives as an error and marks nothing', async () => {
    await bookedTodo();

    await expect(runExport(null)).rejects.toMatchObject({ name: 'TaktApiError', status: 422, code: 'export_directory_missing' });
    expect(statuses()).toEqual([{ status: 'open', count: 0 }]);
    expect(service.rows('SELECT id FROM export_run')).toEqual([]);
  });
});

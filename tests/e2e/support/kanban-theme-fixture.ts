import {
  createPool,
  createPriority,
  createStatus,
  createTag,
  createTimeEntry,
  createTodo,
  deletePoolByName,
  deletePriorityByName,
  deleteTag,
  deleteTodo,
  deleteTodoStatus,
  markNotBilled,
  runExport,
  setExportStatus,
  setTodoPriority,
  startTimer,
  stopRunningTimerIfAny,
} from './api';

/**
 * REQ-046 — ein Board, das jede Flaeche zeigt, die sich mit dem Theme faerben muss: drei Spalten (zwei mit derselben
 * Regel, damit „Steht auch in“ erscheint; eine als Ablageziel fuer das Ablageband), Karte mit Prioritaet, Marken, Frist,
 * Status-Chip, Exportmarkern, eine laufende Karte und eine schlichte. Gebraucht von `kanban-theme.spec.ts` und vom
 * Bildschirmfoto-Lauf; Aufraeumen ueber `cleanup`.
 */
export interface ThemeBoardFixture {
  readonly run: number;
  readonly columnA: string;
  readonly columnB: string;
  readonly columnTarget: string;
  readonly rich: string;
  readonly plain: string;
  readonly runner: string;
  readonly startRunner: () => Promise<void>;
  readonly cleanup: () => Promise<void>;
}

export async function setupThemeBoard(): Promise<ThemeBoardFixture> {
  const run = Date.now();
  const short = String(run).slice(-6);
  const tagA = await createTag(`Kunde-${run}`, null, 'blue');
  const tagB = await createTag(`Projekt-${run}`, null, 'green');
  const tagC = await createTag(`Intern-${run}`, null, 'red');
  const priorityName = `Hoch-${short}`;
  const priority = await createPriority(priorityName, 80, 'red');
  const statusWait = await createStatus(`Wartet-${short}`);
  const statusTarget = await createStatus(`Ziel-${short}`);
  const columnA = `Spalte-A-${run}`;
  const columnB = `Spalte-B-${run}`;
  const columnTarget = `Spalte-Ziel-${run}`;
  await createPool({ name: columnA, placement: 'board', requiredTagIds: [tagA.id] });
  await createPool({ name: columnB, placement: 'board', requiredTagIds: [tagA.id] });
  await createPool({
    name: columnTarget,
    placement: 'board',
    statusIds: [statusTarget.id],
    dropAction: { statusId: statusTarget.id },
  });
  const rich = await createTodo({
    title: `Angebot fuer die Erweiterung der Schnittstelle pruefen ${run}`,
    callNumber: `INC-${short}`,
    tagIds: [tagA.id, tagB.id, tagC.id],
    dueDate: '2026-12-12',
    statusId: statusWait.id,
  });
  await setTodoPriority(rich.id, priority.id);
  const entry = (day: number) =>
    createTimeEntry({
      todoId: rich.id,
      startedAt: `2026-12-0${day}T08:00:00Z`,
      endedAt: `2026-12-0${day}T09:30:00Z`,
      note: 'Abstimmung mit dem Kunden',
    });
  await entry(1);
  const exported = await entry(2);
  const reopened = await entry(3);
  await runExport({ timeEntryIds: [exported.id, reopened.id] });
  await setExportStatus(reopened.id, 'open', 'Korrektur');
  const notBilled = await entry(4);
  await markNotBilled(notBilled.id, 'Kulanz');
  const plain = await createTodo({ title: `Einfache Karte ${run}`, callNumber: null, tagIds: [tagA.id] });
  const runner = await createTodo({ title: `Laufende Karte ${run}`, callNumber: `RUN-${short}`, tagIds: [tagA.id] });
  return {
    run,
    columnA,
    columnB,
    columnTarget,
    rich: rich.title,
    plain: plain.title,
    runner: runner.title,
    cleanup: async () => {
      await stopRunningTimerIfAny().catch(() => undefined);
      for (const name of [columnA, columnB, columnTarget]) await deletePoolByName(name).catch(() => undefined);
      for (const todo of [rich, plain, runner]) await deleteTodo(todo.id).catch(() => undefined);
      await deletePriorityByName(priorityName).catch(() => undefined);
      for (const status of [statusWait, statusTarget]) await deleteTodoStatus(status.id).catch(() => undefined);
      for (const tag of [tagA, tagB, tagC]) await deleteTag(tag.id).catch(() => undefined);
    },
    // Der Zeitgeber laeuft erst, wenn der Aufrufer ihn startet (nach dem Anlegen, vor dem Laden des Boards).
    startRunner: async () => {
      await startTimer(runner.id, true);
    },
  };
}

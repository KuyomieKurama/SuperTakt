import {
  createPool, createPriority, createStatus, createTag, createTimeEntry, createTodo, deletePoolByName, deletePriorityByName,
  deleteTag, deleteTodo, deleteTodoStatus, runExport, setTodoPriority, startTimer, stopRunningTimerIfAny,
} from './api';

/**
 * REQ-069 B7: ein Board, dessen Spaltenkopf, Karte und Schnelleingabe so voll sind, wie sie werden können:
 * langer Spaltenname, langer Titel, Nummer, Priorität, Frist, Status, Tags, Zeit, Export und laufender Timer.
 */
export interface FullBoard {
  readonly columns: readonly { readonly id: string; readonly name: string }[];
  readonly full: { readonly id: string; readonly title: string };
  readonly running: { readonly id: string; readonly title: string };
  readonly cleanup: () => Promise<void>;
}

let counter = 0;

export async function createFullBoard(): Promise<FullBoard> {
  const run = `${String(Date.now()).slice(-7)}${counter++}`;
  const undo: (() => Promise<unknown>)[] = [];
  const tag = async (name: string, color: string) => {
    const created = await createTag(`${name} ${run}`, null, color);
    undo.push(() => deleteTag(created.id));
    return created;
  };
  const status = async (name: string) => {
    const created = await createStatus(`${name} ${run}`);
    undo.push(() => deleteTodoStatus(created.id));
    return created;
  };
  const customer = await tag('Kundenprojekt Rechenzentrumserweiterung', 'blue');
  const internal = await tag('Intern', 'green');
  const third = await tag('Rückfrage', 'red');
  const waiting = await status('Wartet auf Rückmeldung');
  const review = await status('In Prüfung');
  const done = await status('Abgenommen');
  const priorityName = `Sehr dringend ${run}`;
  const priority = await createPriority(priorityName, 80, 'red');
  undo.push(() => deletePriorityByName(priorityName));

  const columns: { id: string; name: string }[] = [];
  const column = async (name: string, rule: Omit<Parameters<typeof createPool>[0], 'name' | 'placement'>) => {
    const created = await createPool({ name: `${name} ${run}`, placement: 'board', ...rule });
    columns.push({ id: created.id, name: created.name });
  };
  await column('Kundenprojekte Rechenzentrumserweiterungsmaßnahmen', {
    requiredTagIds: [customer.id, internal.id], matchMode: 'any', statusIds: [waiting.id], dropAction: { statusId: waiting.id },
  });
  await column('In Prüfung', { statusIds: [review.id], dropAction: { statusId: review.id } });
  await column('Kunde', { requiredTagIds: [customer.id] });
  await column('Abgenommen', { statusIds: [done.id], dropAction: { statusId: done.id } });

  const todo = async (input: Parameters<typeof createTodo>[0]) => {
    const created = await createTodo(input);
    undo.push(() => deleteTodo(created.id));
    return created;
  };
  const full = await todo({
    title: `Donaudampfschifffahrtsgesellschaftskapitänskajüte neu ausschreiben und das Angebot mit dem Einkauf abstimmen ${run}`,
    callNumber: `CALL-2026-${run}`, statusId: waiting.id, dueDate: '2026-01-05', tagIds: [customer.id, internal.id, third.id],
  });
  await setTodoPriority(full.id, priority.id);
  const hours = (day: number, endedAt: string) => createTimeEntry({
    todoId: full.id, startedAt: `2026-02-0${day}T00:00:00Z`, endedAt, note: 'Abstimmung mit dem Einkauf',
  });
  const exported = await hours(1, '2026-02-01T20:15:00Z');
  await hours(3, '2026-02-03T20:30:00Z');
  await runExport({ timeEntryIds: [exported.id] });
  const running = await todo({ title: `Protokoll schreiben ${run}`, statusId: waiting.id, dueDate: '2027-12-01', tagIds: [internal.id] });
  const reviewed = await todo({ title: `Rechnung für die Wartung des zweiten Standorts prüfen ${run}`, statusId: review.id, dueDate: '2027-03-01', tagIds: [internal.id] });
  await setTodoPriority(reviewed.id, priority.id);
  await todo({ title: `Abnahmeprotokoll ablegen ${run}`, statusId: done.id, tagIds: [third.id] });
  await startTimer(running.id, true);

  return {
    columns, full, running,
    cleanup: async () => {
      await stopRunningTimerIfAny();
      for (const { name } of columns) await deletePoolByName(name);
      // Ein Todo mit Buchungen lässt sich nicht löschen (409); es bleibt mit seinen Tags und seinem Status stehen.
      for (const step of undo.reverse()) await step().catch(() => undefined);
    },
  };
}

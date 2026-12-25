import type { CoreApiClient } from 'twenty-client-sdk/core';
import { v5 as uuid } from 'uuid';

import { projectDate, type DateInput } from './calendar.ts';

type Client = Pick<CoreApiClient, 'query' | 'mutation'>;
type ImportantDate = DateInput & {
  id: string;
  personId: string | null;
  ownerId: string | null;
  nextOccurrence: string | null;
  inputIssue: string | null;
};

type Task = {
  id: string;
  importantDateKey: string;
  deletedAt: string | null;
  status: string | null;
  dueAt: string | null;
  assigneeId: string | null;
};

type Page<TRecord> = {
  edges: { node: TRecord }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

const TASK_NAMESPACE = '04d87521-ba4a-4ecd-8541-823982ca272a';
const WITH_DELETED = {
  or: [{ deletedAt: { is: 'NULL' } }, { deletedAt: { is: 'NOT_NULL' } }],
} as const;

const readAll = async <TRecord>(
  getPage: (after?: string) => Promise<Page<TRecord>>,
) => {
  const records: TRecord[] = [];
  const cursors = new Set<string>();
  let after: string | undefined;
  while (true) {
    const { edges, pageInfo } = await getPage(after);
    records.push(...edges.map(({ node }) => node));
    if (pageInfo.hasNextPage === false) return records;
    const cursor = pageInfo.endCursor;
    if (!cursor || cursors.has(cursor))
      throw new Error('Incomplete reminder snapshot');
    cursors.add(cursor);
    after = cursor;
  }
};

const listDates = (client: Client, id?: string) =>
  readAll<ImportantDate>(async (after) => {
    const { importantDates } = await client.query({
      importantDates: {
        __args: {
          first: 100,
          after,
          orderBy: [{ id: 'AscNullsLast' }],
          ...(id ? { filter: { id: { eq: id } } } : {}),
        },
        edges: {
          node: {
            id: true,
            calendarDay: true,
            annual: true,
            reminderDays: true,
            personId: true,
            ownerId: true,
            person: { id: true },
            owner: { id: true },
            nextOccurrence: true,
            inputIssue: true,
          },
        },
        pageInfo: { hasNextPage: true, endCursor: true },
      },
    });
    return importantDates;
  });

const listTasks = (client: Client, key?: string) =>
  readAll<Task>(async (after) => {
    const { tasks } = await client.query({
      tasks: {
        __args: {
          first: 100,
          after,
          orderBy: [{ id: 'AscNullsLast' }],
          filter: {
            importantDateKey: key ? { eq: key } : { like: '%/%' },
            ...WITH_DELETED,
          },
        },
        edges: {
          node: {
            id: true,
            importantDateKey: true,
            deletedAt: true,
            status: true,
            dueAt: true,
            assigneeId: true,
          },
        },
        pageInfo: { hasNextPage: true, endCursor: true },
      },
    });
    return tasks;
  });

const openTaskFilter = (task: Pick<Task, 'id' | 'importantDateKey'>) => ({
  id: { eq: task.id },
  importantDateKey: { eq: task.importantDateKey },
  or: [
    { status: { is: 'NULL' as const } },
    { not: { status: { in: ['DONE'] } } },
  ],
});

const ensureTarget = async (
  client: Client,
  taskId: string,
  importantDateKey: string,
  targetPersonId: string,
) => {
  const id = uuid('person', taskId);
  const { taskTargets } = await client.query({
    taskTargets: {
      __args: { filter: { id: { eq: id }, ...WITH_DELETED }, first: 1 },
      edges: { node: { taskId: true, targetPersonId: true, deletedAt: true } },
    },
  });
  const existing = taskTargets.edges[0]?.node;
  if (existing && existing.taskId !== taskId)
    throw new Error('Unexpected reminder target owner');
  if (
    existing &&
    !existing.deletedAt &&
    existing.targetPersonId === targetPersonId
  )
    return;

  // A TaskTarget can exist without a Person. Attach the Person only in a
  // filtered mutation so a concurrent completion protects the original link.
  const task = openTaskFilter({ id: taskId, importantDateKey });
  const filter = {
    id: { eq: id },
    task: { ...task, deletedAt: { is: 'NULL' as const } },
    deletedAt: {
      is: existing?.deletedAt ? ('NOT_NULL' as const) : ('NULL' as const),
    },
  };
  const { taskTargets: matching } = await client.query({
    taskTargets: {
      __args: {
        first: 1,
        filter: {
          taskId: { eq: taskId },
          targetPersonId: { eq: targetPersonId },
        },
      },
      edges: { node: { id: true } },
    },
  });
  if (matching.edges.length) {
    // A member can already have linked this Person. Keep their link and
    // clear only the old managed association to avoid the unique pair index.
    if (existing?.targetPersonId) {
      await client.mutation({
        updateTaskTargets: {
          __args: { filter, data: { targetPersonId: null } },
          id: true,
        },
      });
    }
    return;
  }
  if (!existing) {
    const { tasks } = await client.query({
      tasks: {
        __args: { first: 1, filter: task },
        edges: { node: { id: true } },
      },
    });
    if (!tasks.edges.length) return;
    await client.mutation({
      createTaskTarget: { __args: { data: { id, taskId } }, id: true },
    });
  }
  // Repoint a deleted target before restoring it. Its former Person
  // may already have a different active link to this task.
  if (existing?.targetPersonId !== targetPersonId) {
    await client.mutation({
      updateTaskTargets: {
        __args: { filter, data: { targetPersonId } },
        id: true,
      },
    });
  }
  if (existing?.deletedAt) {
    await client.mutation({
      restoreTaskTargets: {
        __args: {
          filter: { ...filter, targetPersonId: { eq: targetPersonId } },
        },
        id: true,
      },
    });
  }
};

const ensureReminder = async (
  client: Client,
  date: ImportantDate,
  day: string,
  existing?: Task,
) => {
  if (!date.person || !date.owner) return;
  const importantDateKey = `${date.id}/${day}`;
  const id = uuid(importantDateKey, TASK_NAMESPACE);
  const dueAt = `${day}T12:00:00.000Z`;
  const assigneeId = date.owner.id;

  const filter = openTaskFilter({ id, importantDateKey });
  if (!existing) {
    // Link first so a partial write never delivers an unlinked task to the owner.
    await client.mutation({
      createTask: {
        __args: {
          data: {
            id,
            importantDateKey,
            title: 'Important date',
            assigneeId: null,
            status: 'TODO',
          },
        },
        id: true,
      },
    });
  } else if (existing.deletedAt) {
    // Twenty restores every target with its Task. Empty our retired slot
    // first so a manually re-linked Person cannot collide with it.
    await client.mutation({
      updateTaskTargets: {
        __args: {
          filter: {
            id: { eq: uuid('person', id) },
            taskId: { eq: id },
            deletedAt: { is: 'NOT_NULL' },
            task: { ...filter, deletedAt: { is: 'NOT_NULL' } },
          },
          data: { targetPersonId: null },
        },
        id: true,
      },
    });
    await client.mutation({ restoreTasks: { __args: { filter }, id: true } });
  }
  await ensureTarget(client, id, importantDateKey, date.person.id);
  if (
    !existing ||
    Date.parse(existing.dueAt ?? '') !== Date.parse(dueAt) ||
    existing.assigneeId !== assigneeId
  ) {
    await client.mutation({
      updateTasks: {
        __args: { filter, data: { dueAt, assigneeId } },
        id: true,
      },
    });
  }
};

const match = <TValue>(value: TValue | null) =>
  value === null ? { is: 'NULL' as const } : { eq: value };

const projectionFilter = (date: ImportantDate) => ({
  id: { eq: date.id },
  calendarDay: match(date.calendarDay),
  annual: match(date.annual),
  reminderDays: match(date.reminderDays),
  personId: match(date.personId),
  ownerId: match(date.ownerId),
  nextOccurrence: match(date.nextOccurrence),
});

const reminderFor = (
  source: ImportantDate | undefined,
  day: string,
  today: string,
) => {
  if (!source) return;
  // Midnight alone must not retire an unfinished follow-up.
  const projection = projectDate(source, day < today ? day : today);
  if (projection.remind && projection.nextOccurrence === day) return source;
};

const reconcileCandidate = async (
  client: Client,
  key: string,
  today: string,
  initial?: Task,
) => {
  const [sourceId, day] = key.split('/');
  let task = initial;
  let [source] = await listDates(client, sourceId);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (task && task.status === 'DONE') return;
    const desired = reminderFor(source, day, today);
    if (desired) {
      await ensureReminder(client, desired, day, task);
    } else if (task && !task.deletedAt) {
      await client.mutation({
        deleteTasks: { __args: { filter: openTaskFilter(task) }, id: true },
      });
    } else {
      return;
    }

    // Task writes cannot lock the source. Repair a racing edit immediately,
    // including a re-enabled reminder just before the UTC day rolls over.
    [source] = await listDates(client, sourceId);
    const latest = reminderFor(source, day, today);
    if (
      desired?.person?.id === latest?.person?.id &&
      desired?.owner?.id === latest?.owner?.id
    )
      return;
    task = (await listTasks(client, key)).find(
      (item) => item.id === uuid(key, TASK_NAMESPACE),
    );
  }
  throw new Error('Reminder changed repeatedly during reconciliation');
};

export const reconcile = async (client: Client, now = new Date()) => {
  const today = now.toISOString().slice(0, 10);
  // Finish both reads before cleanup. An incomplete page must never imply deletion.
  const [dates, tasks] = await Promise.all([
    listDates(client),
    listTasks(client),
  ]);
  const managed = new Map(
    tasks
      .filter((task) => task.id === uuid(task.importantDateKey, TASK_NAMESPACE))
      .map((task) => [task.importantDateKey, task]),
  );

  const candidates = new Set(
    [...managed.values()]
      .filter((task) => !task.deletedAt && task.status !== 'DONE')
      .map((task) => task.importantDateKey),
  );

  // Keep one failed write from blocking unrelated reminders and cleanup.
  let firstFailure: unknown;
  const attempt = async (write: () => Promise<void>) => {
    try {
      await write();
    } catch (error) {
      firstFailure ??= error;
    }
  };

  for (const date of dates) {
    const { nextOccurrence, inputIssue, remind } = projectDate(date, today);
    if (
      date.nextOccurrence !== nextOccurrence ||
      (date.inputIssue ?? '') !== inputIssue
    ) {
      await attempt(async () => {
        await client.mutation({
          updateImportantDates: {
            __args: {
              filter: projectionFilter(date),
              data: { nextOccurrence, inputIssue },
            },
            id: true,
          },
        });
      });
    }
    if (remind && nextOccurrence)
      candidates.add(`${date.id}/${nextOccurrence}`);
  }

  for (const key of candidates) {
    await attempt(() =>
      reconcileCandidate(client, key, today, managed.get(key)),
    );
  }
  if (firstFailure) throw firstFailure;
};

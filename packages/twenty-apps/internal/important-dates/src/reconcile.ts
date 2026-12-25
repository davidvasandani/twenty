import type { CoreApiClient } from 'twenty-client-sdk/core';
import { v5 as uuid } from 'uuid';

import { projectDate, type DateInput } from './calendar.ts';

type Client = Pick<CoreApiClient, 'query' | 'mutation'>;
type ImportantDate = DateInput & {
  id: string;
  nextOccurrence: string | null;
  inputIssue: string | null;
};

type Task = {
  id: string;
  importantDateKey: string;
  deletedAt: string | null;
  status: string;
  dueAt: string | null;
  assigneeId: string | null;
};

type Page<TRecord> = {
  edges: { node: TRecord }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

const TASK_NAMESPACE = '04d87521-ba4a-4ecd-8541-823982ca272a';
const OPEN = ['TODO', 'IN_PROGRESS'];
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

const listDates = (client: Client) =>
  readAll<ImportantDate>(async (after) => {
    const { importantDates } = await client.query({
      importantDates: {
        __args: { first: 100, after, orderBy: [{ id: 'AscNullsLast' }] },
        edges: {
          node: {
            id: true,
            calendarDay: true,
            annual: true,
            reminderDays: true,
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

const listTasks = (client: Client) =>
  readAll<Task>(async (after) => {
    const { tasks } = await client.query({
      tasks: {
        __args: {
          first: 100,
          after,
          orderBy: [{ id: 'AscNullsLast' }],
          filter: { importantDateKey: { like: '%/%' }, ...WITH_DELETED },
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

const openTaskFilter = (task: Task) => ({
  id: { eq: task.id },
  importantDateKey: { eq: task.importantDateKey },
  status: { in: OPEN },
});

const ensureTarget = async (
  client: Client,
  taskId: string,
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
  if (!existing) {
    await client.mutation({
      createTaskTarget: {
        __args: { data: { id, taskId, targetPersonId } },
        id: true,
      },
    });
    return;
  }
  if (existing.taskId !== taskId)
    throw new Error('Unexpected reminder target owner');
  if (existing.deletedAt) {
    await client.mutation({ restoreTaskTarget: { __args: { id }, id: true } });
  }
  if (existing.targetPersonId !== targetPersonId) {
    await client.mutation({
      updateTaskTarget: { __args: { id, data: { targetPersonId } }, id: true },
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

  if (!existing) {
    await client.mutation({
      createTask: {
        __args: {
          data: {
            id,
            importantDateKey,
            title: 'Important date',
            dueAt,
            assigneeId,
            status: 'TODO',
          },
        },
        id: true,
      },
    });
  } else {
    if (!OPEN.includes(existing.status)) return;
    const filter = openTaskFilter(existing);
    if (existing.deletedAt) {
      await client.mutation({ restoreTasks: { __args: { filter }, id: true } });
    }
    if (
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
  }
  await ensureTarget(client, id, date.person.id);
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
  const sources = new Map(dates.map((date) => [date.id, date]));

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
          updateImportantDate: {
            __args: { id: date.id, data: { nextOccurrence, inputIssue } },
            id: true,
          },
        });
      });
    }
    if (remind && nextOccurrence) {
      const key = `${date.id}/${nextOccurrence}`;
      await attempt(() =>
        ensureReminder(client, date, nextOccurrence, managed.get(key)),
      );
      managed.delete(key);
    }
  }

  for (const task of managed.values()) {
    if (task.deletedAt || !OPEN.includes(task.status)) continue;
    const [sourceId, day] = task.importantDateKey.split('/');
    const source = sources.get(sourceId);
    // A day rolling over does not complete someone's unfinished follow-up.
    if (source && day < today) {
      const original = projectDate(source, day);
      if (original.remind && original.nextOccurrence === day) {
        await attempt(() => ensureReminder(client, source, day, task));
        continue;
      }
    }
    await attempt(async () => {
      await client.mutation({
        deleteTasks: { __args: { filter: openTaskFilter(task) }, id: true },
      });
    });
  }
  if (firstFailure) throw firstFailure;
};

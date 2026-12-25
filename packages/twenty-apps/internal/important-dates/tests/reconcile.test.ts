import assert from 'node:assert/strict';
import test from 'node:test';

import { reconcile } from '../src/reconcile.ts';

const today = new Date('2027-01-01T23:59:59Z');

const source = () => ({
  id: 'birthday',
  personId: 'person',
  ownerId: 'owner',
  person: { id: 'person' },
  owner: { id: 'owner' },
  calendarDay: '01-03',
  annual: true,
  reminderDays: 2 as number | null,
  nextOccurrence: null as string | null,
  inputIssue: '',
});

type RecordData = Record<string, string | null>;
type PendingFilter = {
  or: [{ status: { is: string } }, { not: { status: { in: string[] } } }];
};

const matchesPending = (filter: PendingFilter, status: string | null) =>
  status === null
    ? filter.or[0].status.is === 'NULL'
    : !filter.or[1].not.status.in.includes(status);

type Operation = Record<
  string,
  {
    __args: {
      after?: string;
      data: RecordData;
      filter: PendingFilter & {
        id: { eq: string };
        calendarDay: { eq: string };
        deletedAt: { is: string };
        taskId: { eq: string };
        targetPersonId: { eq: string };
        task: PendingFilter & {
          deletedAt: { is: string };
          id: { eq: string };
          importantDateKey: { eq: string };
        };
        importantDateKey: { eq: string };
      };
    };
  }
>;

const workspace = () => {
  const dates = [source()];
  const tasks = new Map<string, RecordData>();
  const targets = new Map<string, RecordData>();
  const writes: string[] = [];
  const faults = new Set<string>();

  const query = async (request: Operation) => {
    const [name, { __args: args }] = Object.entries(request)[0];
    if (
      name === 'importantDates' &&
      !args.filter &&
      faults.delete('staleDateScan')
    ) {
      return {
        importantDates: {
          edges: [],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      };
    }
    if (name === 'importantDates' && args.filter && faults.delete('optOut')) {
      dates[0].reminderDays = null;
    }
    if (name === 'taskTargets' && faults.delete('completeDuringSync')) {
      for (const task of tasks.values()) task.status = 'DONE';
    }
    const records =
      name === 'importantDates'
        ? dates.filter((date) => !args.filter || date.id === args.filter.id.eq)
        : name === 'tasks'
          ? [...tasks.values()].filter(
              (task) =>
                !args.filter.id ||
                (task.id === args.filter.id.eq &&
                  !task.deletedAt &&
                  matchesPending(args.filter, task.status) &&
                  args.filter.importantDateKey.eq === task.importantDateKey),
            )
          : [...targets.values()].filter((target) =>
              args.filter.id
                ? target.id === args.filter.id.eq
                : !target.deletedAt &&
                  target.taskId === args.filter.taskId.eq &&
                  target.targetPersonId === args.filter.targetPersonId.eq,
            );
    const offset = Number(args.after ?? 0);
    const hasNextPage = offset + 1 < records.length;
    return {
      [name]: {
        edges: records
          .slice(offset, offset + 1)
          .map((node) => ({ node: { ...node } })),
        pageInfo: {
          hasNextPage,
          endCursor: faults.has('cursor') ? null : String(offset + 1),
        },
      },
    };
  };

  const mutation = async (request: Operation) => {
    const [
      name,
      {
        __args: { data, filter },
      },
    ] = Object.entries(request)[0];
    writes.push(name);
    if (faults.delete(name)) throw new Error(name);
    if (name === 'updateImportantDates') {
      const date = dates.find((date) => date.id === filter.id.eq)!;
      if (faults.delete('editBeforeProjection')) {
        date.calendarDay = '01-06';
        date.nextOccurrence = '2027-01-06';
      }
      if (filter.calendarDay.eq === date.calendarDay) Object.assign(date, data);
      return;
    }
    if (name === 'deleteTasks' && faults.delete('reEnable'))
      dates[0].reminderDays = 2;
    if (name === 'createTask' && faults.delete('disableDuringCreate'))
      dates[0].reminderDays = null;
    if (name === 'createTask' || name === 'createTaskTarget') {
      const table = name === 'createTask' ? tasks : targets;
      if (table.has(data.id!)) throw new Error('duplicate primary key');
      table.set(data.id!, { ...data, deletedAt: null });
      return;
    }
    if (name.endsWith('TaskTargets')) {
      const target = targets.get(filter.id.eq);
      if (!target) return;
      const parent = tasks.get(target.taskId!)!;
      if (faults.delete('completeBeforeWrite')) parent.status = 'DONE';
      if (
        parent.id !== filter.task.id.eq ||
        parent.importantDateKey !== filter.task.importantDateKey.eq ||
        !matchesPending(filter.task, parent.status) ||
        (filter.task.deletedAt.is === 'NOT_NULL') !== Boolean(parent.deletedAt)
      )
        return;
      if ((filter.deletedAt.is === 'NOT_NULL') !== Boolean(target.deletedAt))
        return;
      const updated: RecordData =
        name === 'restoreTaskTargets'
          ? { ...target, deletedAt: null }
          : { ...target, ...data };
      if (
        !updated.deletedAt &&
        updated.targetPersonId &&
        [...targets.values()].some(
          (other) =>
            other.id !== target.id &&
            !other.deletedAt &&
            other.taskId === target.taskId &&
            other.targetPersonId === updated.targetPersonId,
        )
      )
        throw new Error('duplicate active Task/Person');
      if (
        name === 'restoreTaskTargets' &&
        target.targetPersonId !== filter.targetPersonId.eq
      )
        return;
      Object.assign(target, updated);
      return;
    }
    const task = tasks.get(filter.id.eq)!;
    if (
      !matchesPending(filter, task.status) ||
      task.importantDateKey !== filter.importantDateKey.eq
    )
      return;
    if (name === 'updateTasks') return Object.assign(task, data);
    assert.ok(['deleteTasks', 'restoreTasks'].includes(name));
    task.deletedAt = name === 'deleteTasks' ? 'deleted' : null;
    const people = new Set<string>();
    for (const target of targets.values()) {
      if (target.taskId !== task.id) continue;
      if (!task.deletedAt && target.targetPersonId) {
        if (people.has(target.targetPersonId))
          throw new Error('duplicate during Task restore');
        people.add(target.targetPersonId);
      }
      target.deletedAt = task.deletedAt;
    }
  };

  return {
    dates,
    tasks,
    targets,
    writes,
    faults,
    run: (now = today) => reconcile({ query, mutation }, now),
  };
};

test('assignment, Person link, idempotent replay and edits stay in one workspace', async () => {
  const { run, dates, tasks, targets, writes } = workspace();
  const other = workspace();
  await run();
  const [task] = [...tasks.values()];
  const [target] = [...targets.values()];
  assert.equal(dates[0].nextOccurrence, '2027-01-03');
  assert.equal(task.dueAt, '2027-01-03T12:00:00.000Z');
  assert.equal(task.assigneeId, 'owner');
  assert.equal(target.taskId, task.id);
  assert.equal(target.targetPersonId, 'person');
  writes.length = 0;
  await run();
  assert.deepEqual(writes, []);
  dates[0].owner.id = 'new owner';
  dates[0].person.id = 'other person';
  await run();
  assert.equal(task.assigneeId, 'new owner');
  assert.equal(target.targetPersonId, 'other person');
  assert.equal(tasks.size, 1);
  assert.equal(targets.size, 1);
  assert.equal(other.tasks.size, 0);
});

test('opt-out, re-enable, reschedule, then delete only affect open reminders', async () => {
  const { run, dates, tasks, targets } = workspace();
  await run();
  const [task] = [...tasks.values()];
  task.status = 'IN_PROGRESS';
  dates[0].reminderDays = null;
  await run();
  assert.ok(task.deletedAt);
  dates[0].reminderDays = 2;
  await run();
  assert.equal(task.deletedAt, null);
  assert.equal(task.status, 'IN_PROGRESS');
  assert.equal(tasks.size, 1);
  dates[0].calendarDay = '01-02';
  await run();
  assert.ok(task.deletedAt);
  const active = [...tasks.values()].filter((item) => !item.deletedAt);
  assert.equal(active.length, 1);
  assert.equal(active[0].dueAt, '2027-01-02T12:00:00.000Z');
  tasks.set('unrelated', { ...active[0], id: 'unrelated' });
  dates.pop();
  await run();
  assert.ok(active[0].deletedAt);
  assert.equal(tasks.get('unrelated')!.deletedAt, null);
  assert.ok([...targets.values()].every((target) => target.deletedAt));
});

test('overdue work remains open, annual rollover creates a new task and completion survives deletion', async () => {
  const { run, dates, tasks } = workspace();
  await run();
  const [first] = [...tasks.values()];
  await run(new Date('2027-01-04'));
  assert.equal(first.deletedAt, null);
  assert.equal(dates[0].nextOccurrence, '2028-01-03');
  first.status = 'DONE';
  await run(new Date('2028-01-01'));
  assert.equal(tasks.size, 2);
  dates.pop();
  await run(new Date('2028-01-01'));
  assert.equal(first.deletedAt, null);
  assert.equal(first.status, 'DONE');
});

test('retry repairs a partial write and a missing target', async () => {
  const { run, tasks, targets, faults } = workspace();
  faults.add('createTaskTarget');
  await assert.rejects(run(), /createTaskTarget/);
  const [partial] = [...tasks.values()];
  assert.equal(partial.assigneeId, null);
  faults.add('updateTaskTargets');
  await assert.rejects(run(), /updateTaskTargets/);
  assert.equal(partial.assigneeId, null);
  await run();
  assert.equal(partial.assigneeId, 'owner');
  assert.equal(tasks.size, 1);
  const [target] = [...targets.values()];
  target.deletedAt = 'deleted';
  await run();
  assert.equal(target.deletedAt, null);
  assert.equal(targets.size, 1);
});

test('incomplete pages abort before writes and valid pages reconcile all records', async () => {
  const { run, dates, tasks, faults, writes } = workspace();
  dates.push({ ...source(), id: 'second' });
  faults.add('cursor');
  await assert.rejects(run(), /Incomplete/);
  assert.deepEqual(writes, []);
  faults.clear();
  await run();
  await run();
  assert.equal(tasks.size, 2);
  assert.ok([...tasks.values()].every((task) => !task.deletedAt));
});

test('overlapping creates use the same primary key and converge on retry', async () => {
  const { run, tasks, targets } = workspace();
  await Promise.allSettled([run(), run()]);
  await run();
  assert.equal(tasks.size, 1);
  assert.equal(targets.size, 1);
});

test('a failed task write reports the error while other dates and stale tasks still reconcile', async () => {
  const { run, dates, tasks, faults } = workspace();
  await run();
  const [obsolete] = [...tasks.values()];
  dates.splice(
    0,
    1,
    { ...source(), id: 'first' },
    { ...source(), id: 'second' },
  );
  faults.add('createTask');
  await assert.rejects(run(), /createTask/);
  assert.ok(obsolete.deletedAt);
  assert.equal(tasks.size, 2);
  await run();
  assert.equal(tasks.size, 3);
});

test('cleanup rechecks a source missing from an older run before deleting its new reminder', async () => {
  const { run, faults, tasks, writes } = workspace();
  await run();
  faults.add('staleDateScan');
  await run();
  assert.ok(!writes.includes('deleteTasks'));
  assert.equal([...tasks.values()][0].deletedAt, null);
});

test('a concurrent opt-out blocks creation and restoration from stale scans', async () => {
  for (const restore of [false, true]) {
    const { run, dates, tasks, faults } = workspace();
    if (restore) {
      await run();
      dates[0].reminderDays = null;
      await run();
      dates[0].reminderDays = 2;
    }
    faults.add('optOut');
    await run();
    assert.ok([...tasks.values()].every((task) => task.deletedAt));
  }
});

for (const timing of ['completeDuringSync', 'completeBeforeWrite']) {
  test(
    timing +
      ' protects Person links from reassignment, restoration or creation',
    async () => {
      for (const state of ['linked', 'deleted', 'missing']) {
        const { run, dates, targets, faults } = workspace();
        await run();
        dates[0].person.id = 'other';
        const [target] = [...targets.values()];
        if (state === 'deleted') target.deletedAt = 'deleted';
        if (state === 'missing') targets.clear();
        faults.add(timing);
        await run();
        const [after] = [...targets.values()];
        assert.equal(
          after?.targetPersonId,
          state === 'missing' ? undefined : 'person',
        );
        if (state === 'deleted') assert.ok(after.deletedAt);
      }
    },
  );
}

test('an older projection cannot overwrite a newly edited day', async () => {
  const { run, dates, tasks, faults } = workspace();
  faults.add('editBeforeProjection');
  await run();
  assert.equal(dates[0].nextOccurrence, '2027-01-06');
  assert.equal(tasks.size, 0);
});

test('re-enable during cleanup restores the same task before midnight', async () => {
  const { run, dates, tasks, faults } = workspace();
  dates[0].calendarDay = '01-01';
  await run();
  dates[0].reminderDays = null;
  faults.add('reEnable');
  await run();
  assert.equal(tasks.size, 1);
  assert.equal([...tasks.values()][0].deletedAt, null);
});

test('opt-out during insertion immediately retires the stale reminder', async () => {
  const { run, tasks, faults } = workspace();
  faults.add('disableDuringCreate');
  await run();
  assert.ok([...tasks.values()][0].deletedAt);
});

test('a cleared status remains pending for reassignment and opt-out', async () => {
  const { run, dates, tasks } = workspace();
  await run();
  const [task] = [...tasks.values()];
  task.status = null;
  dates[0].owner.id = 'second';
  await run();
  assert.equal(task.assigneeId, 'second');
  dates.pop();
  await run();
  assert.ok(task.deletedAt);
});

test('a manually linked Person can take over without a duplicate or losing other links', async () => {
  const { run, dates, targets } = workspace();
  await run();
  const [managed] = [...targets.values()];
  for (const id of ['other', 'unrelated'])
    targets.set(id, {
      id,
      taskId: managed.taskId,
      targetPersonId: id,
      deletedAt: null,
    });
  dates[0].person.id = 'other';
  await run();
  await run();
  assert.equal(managed.targetPersonId, null);
  assert.equal(targets.get('other')!.targetPersonId, 'other');
  assert.equal(targets.get('unrelated')!.targetPersonId, 'unrelated');
  targets.delete('other');
  await run();
  assert.equal(managed.targetPersonId, 'other');
});

test('repoint a deleted target before restoring when the old Person was manually relinked', async () => {
  const { run, dates, targets } = workspace();
  await run();
  const [managed] = [...targets.values()];
  targets.set('manual', { ...managed, id: 'manual' });
  managed.deletedAt = 'deleted';
  dates[0].person.id = 'other';
  await run();
  await run();
  assert.equal(managed.deletedAt, null);
  assert.equal(managed.targetPersonId, 'other');
  assert.equal(targets.get('manual')!.targetPersonId, 'person');
  assert.equal(targets.size, 2);
});

test('parent restoration preserves manual relinking across opt-out and re-enable', async () => {
  const { run, dates, targets, tasks } = workspace();
  await run();
  const [managed] = [...targets.values()];
  managed.deletedAt = 'deleted';
  targets.set('manual', { ...managed, id: 'manual', deletedAt: null });
  dates[0].reminderDays = null;
  await run();
  dates[0].reminderDays = 2;
  dates[0].person.id = 'other';
  await run();
  await run();
  assert.equal(tasks.size, 1);
  assert.equal(managed.targetPersonId, 'other');
  assert.equal(targets.get('manual')!.targetPersonId, 'person');
  assert.ok([...targets.values()].every((target) => !target.deletedAt));
});

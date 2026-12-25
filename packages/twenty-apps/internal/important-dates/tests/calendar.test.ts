import assert from 'node:assert/strict';
import test from 'node:test';

import { projectDate, type DateInput } from '../src/calendar.ts';

const birthday: DateInput = {
  calendarDay: '02-29',
  annual: true,
  person: { id: 'person' },
  owner: { id: 'member' },
  reminderDays: 0,
};

test('yearless leap day clamps only in common years and includes today', () => {
  for (const [today, next] of [
    ['2023-02-28', '2023-02-28'],
    ['2023-03-01', '2024-02-29'],
    ['2024-02-28', '2024-02-29'],
    ['2024-02-29', '2024-02-29'],
    ['2024-03-01', '2025-02-28'],
    ['2100-02-01', '2100-02-28'],
  ]) {
    assert.deepEqual(projectDate(birthday, today), {
      nextOccurrence: next,
      inputIssue: '',
      remind: today === next,
    });
  }
});

test('known years set a floor and a passed one-off expires', () => {
  const event = { ...birthday, calendarDay: '2028-02-29' };
  assert.equal(
    projectDate(event, '2026-01-01').nextOccurrence,
    event.calendarDay,
  );
  assert.equal(
    projectDate({ ...event, annual: false }, '2028-03-01').nextOccurrence,
    null,
  );
});

test('invalid days, missing year for one-off and missing Person need attention', () => {
  for (const patch of [
    { annual: false },
    { person: null },
    ...['02-30', '04-31', '2023-02-29', '2025-1-01', '13-01', null].map(
      (calendarDay) => ({ calendarDay }),
    ),
  ]) {
    const result = projectDate({ ...birthday, ...patch }, '2025-01-01');
    assert.ok(result.inputIssue);
    assert.equal(result.nextOccurrence, null);
    assert.equal(result.remind, false);
  }
});

test('advance reminders cross years, require an owner and accept zero but never a blank lead', () => {
  const event = { ...birthday, calendarDay: '01-01', reminderDays: 2 };
  assert.equal(projectDate(event, '2026-12-29').remind, false);
  assert.equal(projectDate(event, '2026-12-30').remind, true);
  assert.equal(
    projectDate({ ...event, reminderDays: null }, '2027-01-01').remind,
    false,
  );
  for (const patch of [
    { owner: null },
    ...[-1, 0.5, 365].map((reminderDays) => ({ reminderDays })),
  ]) {
    const result = projectDate({ ...event, ...patch }, '2027-01-01');
    assert.equal(result.remind, false);
    assert.ok(result.inputIssue);
    assert.equal(result.nextOccurrence, '2027-01-01');
  }
});

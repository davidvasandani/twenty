export type DateInput = {
  calendarDay: string | null;
  annual: boolean;
  person: { id: string } | null;
  owner: { id: string } | null;
  reminderDays: number | null;
};

const isCalendarDay = (day: string) => {
  const time = Date.parse(day);
  return (
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day
  );
};

const inYear = (monthDay: string, year: number) => {
  const day = `${year}-${monthDay}`;
  return monthDay === '02-29' && !isCalendarDay(day) ? `${year}-02-28` : day;
};

export const projectDate = (input: DateInput, today: string) => {
  const { annual, owner, person, reminderDays } = input;
  const invalid = (inputIssue: string) => ({
    inputIssue,
    nextOccurrence: null,
    remind: false,
  });
  if (!person) return invalid('Link a Person.');

  const match = /^(?:([1-9]\d{3})-)?(\d{2}-\d{2})$/.exec(
    input.calendarDay?.trim() ?? '',
  );
  if (
    !match ||
    (!annual && !match[1]) ||
    !isCalendarDay(`${match[1] ?? '2000'}-${match[2]}`)
  ) {
    return invalid(
      annual
        ? 'Enter a valid YYYY-MM-DD or MM-DD.'
        : 'Enter a valid YYYY-MM-DD.',
    );
  }

  const [, year, monthDay] = match;
  let nextOccurrence = match[0];
  if (annual) {
    const firstYear = Math.max(Number(today.slice(0, 4)), Number(year ?? 0));
    nextOccurrence = inYear(monthDay, firstYear);
    if (nextOccurrence < today)
      nextOccurrence = inYear(monthDay, firstYear + 1);
  } else if (nextOccurrence < today) {
    return invalid('');
  }

  if (reminderDays === null)
    return { nextOccurrence, inputIssue: '', remind: false };
  if (
    !Number.isInteger(reminderDays) ||
    reminderDays < 0 ||
    reminderDays > 364
  ) {
    return {
      nextOccurrence,
      inputIssue: 'Enter 0 to 364 whole days or clear Days before.',
      remind: false,
    };
  }
  if (!owner)
    return {
      nextOccurrence,
      inputIssue: 'Choose a reminder owner.',
      remind: false,
    };

  const daysUntil =
    (Date.parse(nextOccurrence) - Date.parse(today)) / 86_400_000;
  return { nextOccurrence, inputIssue: '', remind: daysUntil <= reminderDays };
};

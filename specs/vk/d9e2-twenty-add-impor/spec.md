# Family dates on People

Created 2026-12-25 • d9e2-twenty-add-impor

## User scenarios and tests

1. **P1 · Keep dates with the person.** A member opens a Person, records an annual birthday without a year, an anniversary with a year and a one-time follow-up. Changing or removing one leaves the other two, contact data and Notes intact.
2. **P1 · See what comes next.** A member opens Upcoming and finds today's and future dates in order, with the Person and responsible member. Tomorrow's list drops yesterday's follow-up and rolls the birthday forward.
3. **P1 · Share the work.** A member chooses a lead and owner. When the window opens the owner receives one assigned task with a working Person link. Repeating the run leaves one task. Changing the date or owner, disabling reminders or deleting the date reconciles pending work.
4. **P1 · Respect access.** Members without object access cannot read or change the date through a related record or view. A member without task access cannot open the reminder. No household details flow into contact exports.

## Requirements and success criteria

Every valid linked date has exactly one next day until it expires. Invalid dates and ambiguous reminder settings produce no tasks. The same calendar rules apply to all members, including on February 29. Completed work survives edits. A second run after a partial failure repairs missing links without duplicating tasks. All changes are confined to the installed workspace.

## Clarifications

- Use UTC calendar days. Include today. Repeat February 29 on February 28 in common years. A known year sets the earliest possible occurrence.
- Blank lead means off, zero means on the day, and 1–364 means that many days early. Assigning an owner alone never sends a reminder. The due date is the occurrence. Catch up within the window on the next successful run.
- Preserve completed tasks. Retire obsolete open reminders. Display input issues on the date so members can correct them. Use ordinary workspace permissions on each object and a generic task title.
- No open questions.

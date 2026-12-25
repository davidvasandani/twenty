# Important Dates

Keep a birthday, anniversary or follow-up on a Person. Open **Important Dates** on the Person, enter an occasion such as “Birthday” and create the related record. Open a related record to edit it or delete it from its menu. Removing the link leaves the date in **All dates** without an active reminder.

| Occasion | Date | Repeat annually | Days before |
| --- | --- | --- | --- |
| Birthday with unknown year | 02-29 | Yes | 7 |
| Anniversary | 2019-10-18 | Yes | Empty |
| Call after the move | 2028-05-12 | No | 0 |

Choose a **Reminder owner** and enter **Days before** to opt in. Zero means the day itself. Use 1–364 for advance notice. Clear the number to turn reminders off. **Upcoming** lists the next day and owner in date order. **All dates** also shows expired, unlinked and invalid records. Check **Needs attention** if a date or reminder is missing.

All members share UTC calendar days. Today counts. A known year sets the earliest occurrence. February 29 repeats on February 28 in common years and returns to February 29 in leap years. One-offs need a full date.

## Install in one workspace

Use Twenty 2.63 or later with a running worker, scheduled jobs and app logic functions enabled. From this directory with the Node version in `.nvmrc`, Yarn 4 and the Twenty CLI matching the server, sign in as a workspace administrator. Replace the example URL with the intended workspace.

```sh
yarn install --immutable
twenty auth login --url https://crm.example.org --name family
twenty app publish --private --remote family
twenty app install --remote family
```

Use workspace roles to grant the intended members access to People, Important Dates, Tasks and their relation fields. Grant date editing only to members trusted to schedule and reassign tasks. The app does not change member permissions. If the Person layout has a fixed field list, add **Important Dates** to its Fields widget. Keep Notes in place.

Important Dates and Tasks have separate access rules. A reader of a task can see its due date, assignee, reference and permitted Person link. Align those roles and any record restrictions with the household before entering private data. The automation role reads People and workspace members, updates dates, manages Tasks and links, and can soft-delete and restore Tasks and their Person links. It has no Notes or settings grant. Tasks use a generic title so a private occasion and original birth year stay on the date.

## Operation and verification

Date changes trigger a refresh. The hourly job catches missed changes and rolls the calendar forward. It scans the workspace's dates and marked tasks, targeting family-sized lists. An outage can delay a reminder until the next successful run through the occurrence day. No new tasks are backfilled for expired dates.

A task is due at noon UTC on the occurrence day and links to the Person. Local task displays may convert this time. Update assignment and scheduling on the date. Mark the task **Done** to finish it. Deleting a still-scheduled task can cause it to be restored. Pending work survives midnight. Removing the date, opting out or changing the occurrence retires obsolete pending tasks. Completed history stays intact.

Run `yarn lint`, `yarn typecheck`, `yarn test:unit` and `twenty app build` locally. In a disposable workspace, check the following after installation.

1. On a Person with a Note, add a yearless birthday and a follow-up for today with lead zero and an owner. Check **Upcoming**, the Note and the Person link from the assigned Task.
2. Run `twenty app exec --name refresh-important-dates --remote family` twice. Expect one task. Use the same command to retry after a worker failure. Check the app execution logs for persistent errors.
3. Change the owner, move the follow-up outside its window, bring it back, then delete it. Verify reassignment, retirement, restoration and cleanup. Repeat after completing the task and confirm history remains.
4. Sign in as a member denied date and task access. Verify neither view, relation nor direct record URL exposes the restricted data. Recheck ordinary People and Notes.

Before uninstalling, export **All dates**, clear reminder leads and verify pending reminders are retired. Uninstalling removes app-owned data and stops future runs. Keep the export for recovery.

# Scheduled reconciliation

Use one UTC day per pass. Load live source records and managed tasks under the application identity. Ignore unrecognized markers. Refresh changed projections only. Inside the inclusive lead window ensure a task, assignee and target exist. Retire stale open reminders and leave DONE untouched. An interrupted pass must converge on retry. Propagate read errors. Test with a fixed clock and independent workspace fixtures.

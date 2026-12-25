# Technical plan

Implement in packages/twenty-apps/internal/important-dates. Mirror internal/real-estate for the app package and native definitions. Declare both sides of Person and workspace member relations. Add navigation, an unfiltered table for corrections and Upcoming sorted by a derived calendar day.

Build a pure calendar projection. Run reconciliation on the app's CoreApiClient, reading pages in stable order. Use separate Task and TaskTarget identities derived from the occurrence. Match pending tasks by both a marker and the expected ID, filter destructive writes by open status, restore a retired occurrence if needed and repair partial work. Never interpret a failed read as deletion. Run on a cron and refresh on date edits. Test the handler with simulated persisted records and validate the app build before release.

## Constitution check

Native API permissions and a narrow application role keep all operations in the workspace. No contact exports, device requests, host settings, layout controls, catalogs or MCP changes. Tests cover replays and destructive edges. Uninstall after disabling reminders and exporting dates. No root dependencies.

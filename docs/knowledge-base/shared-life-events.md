# Shared Life Events on People

Tags · d874-twenty-add-share

The [Life Event service](../../packages/twenty-server/src/engine/core-modules/life-event/life-event.service.ts) stores a single workspace-scoped event. A GIN index supports participant lookup. A date-only occurrence keeps a logged day stable across time zones. Sort by that day and then by event ID for consistent ties.

The summary can identify someone whose record is hidden. Resolve every participant through the authenticated workspace ORM and withhold the entire event if any participant is inaccessible. When membership changes, validate both lists. Check the logger and revision before validating the saved list and include both in the write condition to catch concurrent changes.

Person IDs and creation dates can be supplied by clients. Bind each ID to the internal generation that the picker read with the name. Permanent deletion followed by ID reuse creates a different generation. Check this on draft submission as well as history reads. The workspace upgrade uses a constant for existing rows and sets a random default for subsequent inserts in the same statement. Keep the new-workspace table definition in sync.

Direct contact totals are personal. Count a visible event only if the current member logged it and took part. Physical presence is independent. See the [operator guide](../../packages/twenty-server/docs/LIFE_EVENTS.md) for verification and rollback.

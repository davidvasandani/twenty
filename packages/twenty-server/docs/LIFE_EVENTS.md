# Life events

Open a Person and choose **Life events** → **Log event**. The current Person is already selected. Search for additional People by name. Choose the occurrence day, supply a summary and select the type. A summary can contain up to 2,000 characters and an event can link 1–100 distinct People.

Check **I took part** for a call you joined. Check **In person** separately for a visit or dinner held face to face. Leave participation unchecked for a graduation you heard about. Your direct contact total counts only entries you logged and participated in, once per event on each linked page. It does not include mail, calendar activity, tasks or notes.

## Visibility and changes

Standard signed-in workspace members who can read every linked Person can read the event. Only its original logger can change or delete it. A missing or inaccessible Person hides the entire entry, including its summary, until access returns. Destroying a Person permanently invalidates their links, even if a replacement record reuses their ID. Remove a participant before permanently deleting their record if the remaining People should retain the shared history.

Changes apply to one shared event. Removing someone from the list removes the event from their page. Deleting the event removes it for everyone. The newest occurrence appears first. Reopen history to refresh after another session edits an event. A stale revision cannot replace or delete a newer version.

## Upgrade and verification

Run the normal [instance upgrade](UPGRADE_COMMANDS.md) before serving this version. The 2.73 fast command creates the workspace-owned core.lifeEvent table. The workspace command adds an internal identity column to Person. Existing rows get a constant without a table rewrite. Every new Person gets a random identity, so reusing an ID cannot restore old links or accept stale drafts. To roll back, revert the application first and retain the table. Running the down command drops all recorded events.

Verify with two People and a second restricted member. Record a shared dinner, correct the date from the second page, then reopen the first. Check that a secondhand milestone leaves the direct count unchanged. Deny the second member access to one Person and check that neither page exposes the shared dinner. Confirm deletion from the other page as the logger. Check that existing activities are unchanged.

# Shared Life Events · d874-twenty-add-share

## Contract
A workspace member opens a Person, starts an entry with that Person selected, chooses one or more accessible People, supplies a type, local occurrence day and nonblank summary, and records personal participation and physical presence separately. Calls, visits, dinners, graduations and other milestones are supported. Participation determines direct contact. A secondhand milestone must remain visible and contribute zero direct contacts.

## Consistency and access
Persist a single event with stable identity and unique participant references. Order by occurrence descending with deterministic ties. Every linked Person resolves the same current event. Editing participants changes membership and deleting removes the event everywhere. Validate before writing, prevent partial updates, scope reads and changes to the active workspace and enforce event and participant access including previously linked People. Never synthesize mail or calendar activity or overwrite user notes and tasks.

## Verification
Exercise creation, editing from another participant, deletion, sorting, invalid dates and empty participants, hidden and cross-workspace references, and remote versus secondhand classification. Check regression boundaries and document deployment and rollback.

# People on household devices

## User scenarios

1. P1 — A member adds an account in Contacts using an independently revocable device password. Discovery finds one People book. Inaccessible people and private CRM fields never appear.
2. P1 — An editor adds a contact, changes its name, multiple labeled emails, phones and postal addresses, then refreshes another device. One matching person retains the same UID. Deleting the contact removes it on refresh.
3. P1 — A read-only member can retrieve authorized cards. Editing fails. After a credential is revoked even reads fail.

## Requirements and success criteria

- FR1. Discover a book from the public HTTPS host without a Google account. Document reverse proxy and fetch settings.
- FR2. Exchange only supported contact data. Keep notes, preferences and gift ideas private in both directions.
- FR3. Repeated sync and retried writes must not duplicate contacts. Refuse stale client changes and expose modifications and removals.
- FR4. Authenticate each device, prevent cross-workspace access and enforce member permissions.
- FR5. Verify the lifecycle by automated protocol requests and separately on iPhone and Mac.

## Resolved behavior

Ignore unsupported input properties and preserve unmapped CRM fields on edits. Clients refetch on a conflict. Deletion uses Twenty’s reversible delete. Refresh is client-initiated. No open questions.

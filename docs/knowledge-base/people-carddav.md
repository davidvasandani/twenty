# People sync identity and vCard storage

Tags · VAS-1366 · 7ba1-twenty-serve-peo

Track the Person ID, card UID and client filename separately. Existing People derive identity from their record ID. A client may choose an unrelated UID and filename. Unique custom text fields guard concurrent creates. The native primary email index also enforces uniqueness, so missing addresses must be SQL null. An empty string collides on the second contact.

An edit locks the selected visible record before testing the ETag. Compute validators from the canonical vCard so hidden CRM fields never participate. Regenerate the collection tag from ordered visible resources so deletion and membership changes are observable without a separate journal.

Normalize phones before matching labels. Consume metadata once per occurrence because different labeled numbers can normalize to the same digits. Test the normalized representation against the same limits as input. One grouped Apple label can expand into many properties. See the [operator guide](../../packages/twenty-server/docs/CARDDAV.md) for setup and the Apple verification checklist.

Use the [CardDAV test client](../../packages/twenty-server/scripts/carddav-e2e.ts) to exercise discovery through a real proxy. Keep the first discovery error because tsdav can retry at the site root and obscure a rejected credential. For writes, verify the generated UID and resource URL before deleting with the latest ETag. The [run instructions](../../packages/twenty-server/docs/CARDDAV.md#run-the-carddav-test-client) cover both modes.

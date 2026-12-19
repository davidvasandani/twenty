# Person gifts and preferences

Tags · 144a-twenty-add-gift

[PersonGiftsService](../../packages/twenty-server/src/engine/core-modules/person-gifts/person-gifts.service.ts) checks the workspace in the route against the current user session. It reads the Person through a permission-aware query and checks update access on a fresh query. The ORM tracks whether it already applied a row predicate per alias, so reusing the read query can skip the write predicate. Match both results to the same [Person generation](shared-life-events.md).

Preferences and gifts share a revision. A missing list starts at zero. A unique workspace, Person and generation index rejects competing first inserts. Later writes match the revision and increment it. Keep the draft's original revision during focus refreshes. On a transient failure retain the draft. Clear it when access is denied or the Person changes.

Keep household data outside contact fields and DAV metadata. The [CardDAV test](../../packages/twenty-server/src/engine/api/dav/__tests__/carddav.spec.ts) compares the entire exported body and ETag using the reader's own collection URL. This catches accidental exposure and needless resyncs. See [operator notes](../../packages/twenty-server/docs/PERSON_GIFTS.md) for rollout and deletion behavior.

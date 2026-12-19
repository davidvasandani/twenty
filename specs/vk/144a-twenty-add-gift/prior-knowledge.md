# Prior knowledge · 144a-twenty-add-gift

Searched Twenty's docs/knowledge-base index and pages for Person, gift, preferences and CardDAV.

- [Shared Life Events](../../../docs/knowledge-base/shared-life-events.md) establishes a Person panel backed by workspace-scoped storage. Use the same internal Person generation on reads and writes because IDs and creation dates can be reused. Reject stale edits using a revision.
- [People sync](../../../docs/knowledge-base/people-carddav.md) derives validators from canonical vCards. Keep household data outside that projection and out of contact updates so ETags and collection changes stay independent.
- [DAV hosting](../../../docs/knowledge-base/dav-hosting.md) scopes devices to services. Require an authenticated workspace user for gift endpoints and leave device service access unchanged.

No gift-specific page exists yet.

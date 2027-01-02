# Prior knowledge

Searched the Twenty knowledge index for People, relations and permissions.

- [Shared Life Events](../../../docs/knowledge-base/shared-life-events.md) binds picker IDs to Person generations so deletion and ID reuse cannot silently reassign private history.
- [Gifts](../../../docs/knowledge-base/person-gifts.md) uses fresh permission queries per action. Keep versions on drafts and private data out of contact exports.
- [Important Dates](../../../docs/knowledge-base/important-dates.md) uses native relation pairs. Guard uniqueness at the database boundary and account for soft deletion.
- [CardDAV](../../../docs/knowledge-base/people-carddav.md) separates Person identity from user-selected external identifiers. Relationships belong to internal People only.

# Relationships between People

Tags · 4c65-twenty-add-typed

The [role mapping](../../packages/twenty-server/src/engine/core-modules/person-relationships/relationship.ts) describes the other Person relative to the open page. Store the parent or godparent first. Sort UUIDs for symmetric roles. Both entry directions then hit one unique key, even for concurrent submissions. Keep the database constraints and the role mapping in sync when adding types.

The [workspace table](../../packages/twenty-server/src/engine/core-modules/person-relationships/create-relationship-table.ts) uses Twenty's foreign key manager. Custom objects occupy the underscore-prefixed namespace. Keep private tables outside that namespace. A private table also needs explicit [merge handling](../../packages/twenty-server/src/engine/core-modules/person-relationships/merge-person-relationships.ts) because the generic merge discovers relations through field metadata. Move authorized links before deleting source records. Drop self-links and keep existing survivor links on conflict.

[Check read and update permissions separately](../../packages/twenty-server/src/engine/core-modules/person-relationships/resolve-relationship-people.ts) for both endpoints and any replacement. During a focus refresh, hide cached names and disable stale search results until the picker checks access again. Compare Person generations before retaining a draft. See the [operator guide](../../packages/twenty-server/docs/PERSON_RELATIONSHIPS.md) for rollout checks.

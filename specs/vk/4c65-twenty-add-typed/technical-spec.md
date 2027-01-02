# Typed Person relationships

Represent a connection once in Twenty using a Relationship with two Person relations and a constrained type. Normalize parent and godparent to the first endpoint, child and godchild to the second, and sort endpoints for symmetric types. Enforce distinct endpoints and uniqueness of the normalized triple under concurrent creation and edits. Removing a link must allow later recreation.

Provide a list and editor in the Person record context. Query both directions and describe the other person relative to the open record. Resolve both people under the caller's workspace permissions on reads and writes. Exclude inaccessible people from results, selection, and diagnostics. Never grant additional Person access.

Verify both perspectives, reversed duplicates, self-links, update collisions, deletion, and restricted access. Document installation and the permission boundary.

# Implementation sequence

1. Define a workspace-owned event with an author, revision, occurrence day, checked type and summary, two flags and a unique set of Person IDs. Register reversible storage using the current upgrade path.
2. Add authenticated operations. Check access to every existing and proposed Person through Twenty ORM, scope queries to the active workspace, require ownership for mutations and reject conflicting writes.
3. Mount a Life Events view on Person pages with quick entry, People search, direct contact classification, shared edit, deletion confirmation and refresh. Keep other activity sources independent.
4. Verify contract, permission failures, sorting and Person navigation. Document upgrade and rollback, review the diff, record knowledge and merge through VK after CI.

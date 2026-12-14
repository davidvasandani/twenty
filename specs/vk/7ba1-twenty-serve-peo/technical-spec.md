# Direct People sync (VAS-1366)

Serve one People address book through the Twenty HTTP server. Redirect /.well-known/carddav to a DAV root, then resolve the principal and home from per-device Basic credentials over HTTPS. Bind each secret to a workspace and member, revalidate on each request, and share resolution and discovery helpers with CalDAV (VAS-1368).

Read and mutate only through the permission-aware workspace ORM. Use the native name, emails and phones and workspace-owned extension data for client identity, labels, structured names and postal addresses. Never serialize arbitrary fields or persist raw incoming cards. Preserve client UIDs and paths across edits. Derive defaults from person IDs. Serialize conditional writes against current state and reject duplicate identities.

Support OPTIONS, PROPFIND, addressbook-query, addressbook-multiget, GET/HEAD, PUT and DELETE. Use content-derived ETags and collection change indicators. Resync must detect removals and visibility changes. Bound and validate XML and vCard input. Exercise discovery through deletion over HTTP, isolation, revocation and stale edits. Document setup, polling, proxy routing and separate physical Apple client checks.

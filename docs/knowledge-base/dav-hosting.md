# DAV hosting and workspace isolation

Tags · VAS-1366 · 7ba1-twenty-serve-peo · VAS-1368

The HTTP server mounts DAV before credentialed CORS middleware so OPTIONS reaches the DAV handler. The public discovery redirect preserves the method. The root, principal and home paths must agree with the host and scheme seen by clients. Configure trusted proxy handling before permitting absolute multiget URLs.

Reuse [authenticateDavDevice](../../packages/twenty-server/src/engine/api/dav/dav-auth.ts) with the caller's explicit service. The file is reloaded per request. A device secret grants access only to its listed services. The login determines workspace and member. Never infer either from a client href. Resolve a live user context on each request and reject inactive workspaces. [PeopleBook](../../packages/twenty-server/src/engine/api/dav/people-book.ts) shows how to carry that context through a permission-aware transaction.

For a calendar server, route before the CardDAV catch-all or move dispatch to the shared root. Reuse [principalPath and DAV XML helpers](../../packages/twenty-server/src/engine/api/dav/dav-xml.ts). Only advertise a home set for an authorized service. The existing calendar import drivers are outbound clients.

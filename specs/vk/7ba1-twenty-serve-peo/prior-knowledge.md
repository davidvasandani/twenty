# Prior knowledge

The Twenty checkout has no existing WikiLLM topic pages. Searched the Homelab project's docs/knowledge-base, docs/knowledge and knowledge-base for DAV, Twenty, revocation and idempotence. No existing DAV host contract surfaced.

- family-os-two-way-calendar-sync separates provider identity from feed UID and fails closed on ambiguous matches. Keep Person ID, resource path and UID distinct.
- cross-service-import-acknowledgement recommends idempotent retries against durable identity. Check preconditions and persist metadata with the same contact mutation.
- VAS-1368 needs the same credential and principal discovery boundary. The existing CalDAV drivers in Twenty are clients. Reserve a separate server namespace and document how the sibling can share the authentication and DAV discovery code.

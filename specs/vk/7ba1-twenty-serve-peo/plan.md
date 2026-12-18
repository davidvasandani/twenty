# People CardDAV plan

Implement in packages/twenty-server/src/engine/api/dav. Mount an Express router in src/main.ts before CORS consumes OPTIONS. Resolve UserWorkspaceAuthContextService and WorkspaceOrmManager through Nest. Share protocol-neutral principal and secret resolution across DAV services. Keep client paths relative to the authenticated account.

Read visible People through WorkspaceOrmManager with an explicit projection. Store additional supported values on the same Person using opt-in custom fields. Use row locking for writes and unique constraints for concurrent inserts. Use a visible-set hash plus a depth-one ETag listing for change detection. Target household-size lists.

Exercise the router in Jest with a real HTTP listener and a controlled workspace adapter. Check types, formatting, live device availability and client instructions. No system principal or competing provider. These choices satisfy the constitution's privacy and contract requirements.

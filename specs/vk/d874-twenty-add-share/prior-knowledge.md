# Prior knowledge

Searched the Twenty knowledge index and homelab topics for People, workspace access, contact sync and Life Events. No existing Life Event model surfaced.

- [DAV hosting](../../../docs/knowledge-base/dav-hosting.md) binds workspace and member to credentials. Use the authenticated context and permission-aware People repository for every participant lookup. Never accept a workspace from an event body.
- [People identity](../../../docs/knowledge-base/people-carddav.md) separates CRM IDs from sync IDs. Link by Person record ID and check for conflicting edits before overwriting shared data.
- Homelab's twenty-crm-phone-sync page distinguishes a fork merge from a deployment. Keep changes in Twenty and document any setup. No sync driver or live infrastructure edits are needed.

# Implementation sequence

1. Define a shared DAV credential resolver and principal discovery contract for VAS-1368. Scope each device independently and resolve live membership.
2. Implement an allowlisted vCard codec and durable identity, structured names, labels and address storage. Parse XML with namespace awareness.
3. Integrate with Twenty's workspace repository using member context. Check access for each read and mutation and make stale or conflicting writes fail atomically.
4. Expose discovery, a People collection, listing, reports, validators and resource handlers. Compare visible hrefs and ETags on resync.
5. Test over HTTP with realistic DAV requests, including failure paths. Document provisioning, proxy configuration and Apple client verification. Review the diff independently before delivery.

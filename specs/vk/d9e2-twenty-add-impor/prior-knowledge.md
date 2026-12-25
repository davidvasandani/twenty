# Prior knowledge

Searched the Twenty knowledge index and Homelab contact notes for People, dates, reminders, access and sync.

- [Shared Life Events](../../../docs/knowledge-base/shared-life-events.md) uses calendar days and warns about replacement Person IDs. Use native relations with deletion behavior. Avoid detached Person snapshots.
- [Gifts](../../../docs/knowledge-base/person-gifts.md) separates household data from contact exports and treats write permissions independently from read permissions. Test simultaneous first writes and preserve unrelated records.
- [DAV](../../../docs/knowledge-base/dav-hosting.md) and [People sync](../../../docs/knowledge-base/people-carddav.md) require workspace isolation and explicit exported fields. Homelab's personal-twenty-contact-fields confirms the importance of unchanged vCard output.
- No existing reminder scheduler is documented. Check Twenty app examples and SDK contracts for native triggers, roles and views.

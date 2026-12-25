# Research

- internal/real-estate declares relation pairs and table filters. This avoids replacing the Person layout and keeps default Notes functionality.
- public/last-contact uses cronTriggerSettings and paginated queries with CoreApiClient. public/meet checks soft-deleted rows and retries competing inserts. A workflow that only creates tasks cannot reconcile removal or partial target writes.
- Standard Task uses TODO, IN_PROGRESS and DONE. TaskTarget links taskId and targetPersonId. Use app-local SDK packages, Node's built-in test runner and the uuid package for stable v5 IDs across retries. No external scheduler, keys or backing store.

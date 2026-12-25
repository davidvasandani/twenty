# Records

ImportantDate belongs to one Person and optionally one WorkspaceMember. A label, text calendar day, annual flag and nullable lead are inputs. Next occurrence and validation feedback are projections. Unlinking suppresses the projection. Task has a managed occurrence key, dueAt, assignee and status. A TaskTarget joins it to the Person. The key contains the source ID and ISO occurrence day. The two table IDs use different namespaces. Completed tasks are historical.

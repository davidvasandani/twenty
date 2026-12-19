# Implementation plan · 144a-twenty-add-gift

1. Inspect Person row permissions and generation, Life Events integration and the CardDAV projection. Specify request and persistence contracts including concurrent edits.
2. Introduce workspace-scoped persistence and a reversible instance upgrade. Keep contact schema and sync paths unchanged.
3. Register a user-only service and controller. Check workspace, row visibility, edit permissions, generation and revision on changes. Cover invalid inputs and isolation.
4. Add a Person-only editor and related list with status grouping and history. Keep drafts bound to the active workspace and Person. Test user workflows.
5. Check contact serialization and existing sync tests, update endpoint declarations, document rollout and verify focused builds and static checks.
6. Independently review and resolve findings. Record reusable knowledge, submit through VK, monitor checks and merge.

# Important Dates and reminder tasks

Tags · VAS-1364 · d9e2-twenty-add-impor

The [internal app](../../packages/twenty-apps/internal/important-dates/README.md) adds a native relation pair. When a customized Person page hides the relation, check the Fields widget and member permissions before changing the data model. Tasks have their own visibility rules. Keep the private occasion and original year out of the task title.

[Calendar projection](../../packages/twenty-apps/internal/important-dates/src/calendar.ts) keeps MM-DD as entered and maps leap day to February 28 only for the selected common year. Upcoming sorts on the resulting UTC calendar date. A blank lead disables the task. Zero schedules it on the day.

[Reconciliation](../../packages/twenty-apps/internal/important-dates/src/reconcile.ts) derives stable IDs for each occurrence and its Person target. Compare the marker and the derived ID before changing a task. Check source eligibility again after writes because a change trigger can run alongside the hourly scan. Guard link updates with the parent status and defer assignment until the Person link is ready.

Twenty checks soft-delete permission for restoration. The [Task hook](../../packages/twenty-server/src/modules/task/query-hooks/task-post-query-hook.service.ts) restores every target with the parent. If someone replaced a deleted link manually, restoring both can violate the active Task and Person unique index. Clear the retired managed association before restoring the parent. Preserve the manual link. See the [regression tests](../../packages/twenty-apps/internal/important-dates/tests/reconcile.test.ts).

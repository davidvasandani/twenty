# Tasks

Paths relative to packages/twenty-apps/internal/important-dates. Complete layers in order.

## Setup
- [x] T001 Create .nvmrc, package.json, yarn.lock, .yarnrc.yml, .gitignore, .oxlintrc.json, tsconfig.json and src/application.config.ts.

## Records and days
- [x] T002 [P] Stories 1 and 4. Define src/objects/important-date.object.ts, src/fields/{person,important-dates,owner,owned-dates,occurrence-key}.field.ts and src/default-role.ts.
- [x] T003 [P] Story 2. Implement src/calendar.ts with tests in tests/calendar.test.ts.

## Views and tasks
- [x] T004 [P] Story 2. Add src/views/{all,upcoming}.view.ts and src/navigation-menu-items/important-dates.navigation-menu-item.ts.
- [x] T005 [P] Stories 3 and 4. Implement src/reconcile.ts and tests/reconcile.test.ts for paging, task ownership, assignment, recovery and cleanup.

## Integration
- [x] T006 Stories 2 and 3. Register src/logic-functions/{schedule,change}.ts and verify roles and views in tests/metadata.test.ts.
- [x] T007 All stories. Document install, smoke checks, access and rollback in README.md. Run app checks and inspect the built manifest.

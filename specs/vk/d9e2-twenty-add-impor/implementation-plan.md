# Implementation plan

1. Package an internal Twenty app alongside real-estate. Declare Important Date, Person and owner relations, Upcoming and full list views. Review role permissions separately for people using the app and the scheduled function.
2. Implement a pure UTC recurrence calculator and validate Gregorian dates, lead bounds and owner requirements. Cover leap day and December boundaries.
3. Project valid dates into Upcoming. Reconcile tasks by event and occurrence with stable identities. Check ownership before changing any pending record. Recover missing Person links and respect completion.
4. Connect the logic to paginated workspace queries, a schedule and change triggers where supported. Check retries, opt-out, reassignment, deletion, failures and isolation with fixtures.
5. Build and validate the app manifest, lint, typecheck, run tests and document installation, permissions, manual checks and rollback. Review the diff, capture reusable knowledge and open the Twenty PR through VK. Check CI before merging.

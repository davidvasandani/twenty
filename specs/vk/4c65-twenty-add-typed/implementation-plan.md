# Implementation plan

1. Define normalized relationship roles and tests for both perspectives.
2. Provision a workspace Relationship join table for existing and new People tables with two native foreign keys, type checks and a unique key.
3. Reuse the Person access patterns from Life Events and Gifts to authorize both endpoints, check revisions and scope mutations to the current Person.
4. Add a related list, picker and role editor to Person pages with refresh, conflict and removal handling.
5. Test server HTTP behavior and UI actions, document rollout, review changes independently and check CI before merging.

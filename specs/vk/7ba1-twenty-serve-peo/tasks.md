# Tasks

Paths relative to packages/twenty-server unless marked repository root. Complete each layer before the next.

## Foundation

- [x] T001 [P] FR4 Implement member-bound device authentication in src/engine/api/dav/dav-auth.ts.
- [x] T002 [P] FR2 Implement the projection and codec in src/engine/api/dav/vcard.ts.
- [x] T003 [P] FR1 Implement namespace parsing and discovery in src/engine/api/dav/dav-xml.ts, package.json and yarn.lock (repository root).

## Integration

- [x] T004 FR3/FR4 Implement permission-aware People transactions in src/engine/api/dav/people-book.ts.
- [x] T005 FR1/FR3 Add src/engine/api/dav/carddav-router.ts to src/main.ts.

## Verification

- [x] T006 [P] FR1–5 Exercise HTTP and codec behavior in src/engine/api/dav/__tests__/carddav.spec.ts.
- [x] T007 [P] FR1/FR5 Document configuration and resync in docs/CARDDAV.md.
- [ ] T008 FR5 Verify with Apple Contacts on iPhone and Mac and record results in docs/CARDDAV.md.
- [x] T009 FR5 Provide a standalone client in scripts/carddav-e2e.ts and test discovery, writes, cleanup and resync over HTTP.

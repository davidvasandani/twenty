# Important dates for People

Ship a workspace-installable Twenty app in davidvasandani/twenty. Use native related records to manage multiple dates per Person and a sorted Upcoming table. Keep People and Notes intact. Let workspace roles govern interactive reads and writes. Give automation a dedicated role and avoid copying private labels or birthday years into other objects.

Store a label, calendar date (YYYY-MM-DD or annual MM-DD), repeat choice, optional whole-day lead and responsible workspace member. A reminder requires both lead and owner. Recompute the date-only next occurrence against UTC today, including today. Never infer a birth year. Use February 28 for February 29 in common years and return to February 29 in leap years. Exclude incomplete, invalid and expired one-offs from Upcoming.

Schedule reconciliation through Twenty. Maintain one Task and Person task target per opted-in event and occurrence within the lead window. Use stable identity across retries and overlapping runs. Repair partial writes and retire obsolete pending work after edits, unlinking, deletion or opt-out. Preserve completed tasks and unrelated records. Validate calendar edges, assignment, replay, pending cleanup, permissions, metadata and installation. Document activation, limits, failure recovery and a workspace smoke test.

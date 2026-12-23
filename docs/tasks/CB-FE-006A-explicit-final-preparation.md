# CB-FE-006A — Explicit final preparation and readiness CI repair

## Assignment and scope

On 23 December 2026 Nepal time the Product Owner authorized this standard backend correction with independent QA, security, architecture and code review. The Technical Lead coordinates. The Backend Engineer audited the calculation, consumers and date-sensitive tests. No competing writer was identified. Coordinator `/root` acquired the sole implementation, tests and documentation slot at 19:32:34 UTC on 22 December. The baseline is `main` at `b55e5cc61bfbb9639b5b59ae6fc2a1d697265247`.

The exact CB-FE-006A-R1 manifest covers three regular files.

- `backend/apps/festivals/models.py` changes the final completion condition.
- `backend/apps/festivals/tests.py` controls the clock and adds two regressions.
- `docs/tasks/CB-FE-006A-explicit-final-preparation.md` is new and included in the capture.

The ten unrelated CB-INT-002C and qualification paths retain their recorded identities and status. The task thread and private evidence hold the slot release, CB-SNAPSHOT-v1 digest, verified evidence identities, live review dispositions and final checklist outside this hash. No task evidence files are excluded inside the repository. The authorized stopping point is readiness for acceptance. Staging, publication, deployment and a hosted rerun are outside scope.

## Failure and reproduction

The Product Owner supplied logs for [run 51137308859](https://github.com/pramez2004/SYP/actions/runs/51137308859). [SQLite job 157923453071](https://github.com/pramez2004/SYP/actions/runs/51137308859/job/157923453071) ran 319 tests with 89 skips and [PostgreSQL job 157923453241](https://github.com/pramez2004/SYP/actions/runs/51137308859/job/157923453241) ran 319. Each exited 1 with one failure in `apps.festivals.tests.TrackedCelebrationAPITests.test_toggling_priest_arranged_and_final_check_done_reaches_100_readiness`. At baseline line 1219 of `backend/apps/festivals/tests.py`, the package PATCH returned `AssertionError: 100 != 75`.

The previous passing revision `d43cd0f034851466fe0ca4fb4e2be1cb49b1fb0b` had identical backend and CI sources. The supplied passing SQLite time was about 13:32 UTC on 22 December. The failures were at about 18:33 and 18:35 UTC. Kathmandu had crossed midnight. The fixed festival was 24 December 2026. With timezone support enabled, `days_remaining` subtracts Django's local date from the AD target. The old condition inferred completion whenever a package was ordered and at most one day remained, including negative values.

A private diagnostic used the repository CI harness with pinned baseline model and tests, a controlled UTC clock and synthetic data. Both databases gave the same results below with planned items, priest and package complete. The stored `final_check_done` stayed false throughout. The corrected API and model agree on an incomplete final check in every row.

| UTC instant | Kathmandu date | Days left | Original final status and readiness | Corrected final status and readiness |
| --- | --- | ---: | --- | --- |
| 2026-12-17T12:00:00Z | Dec 17 | 7 | upcoming 75% | upcoming 75% |
| 2026-12-22T18:14:59Z | Dec 22 | 2 | upcoming 75% | upcoming 75% |
| 2026-12-22T18:15:00Z | Dec 23 | 1 | completed 100% | due_now 75% |
| 2026-12-24T12:00:00Z | Dec 24 | 0 | completed 100% | due_now 75% |
| 2026-12-25T12:00:00Z | Dec 25 | −1 | completed 100% | overdue 75% |
| 2027-12-24T12:00:00Z | Dec 24, 2027 | −365 | completed 100% | overdue 75% |

## Decision and data impact

The approved rule is `final_fresh_done = bool(self.final_check_done)`. The existing deadline still determines urgency. Four milestones remain worth 25 points each. On the next read, ordered celebrations with a false final flag and at most one day remaining lose exactly 25 points, including historical celebrations. Explicit confirmations and all other combinations retain their scores. No rows are rewritten or backfilled. Rolling back the expression alone would restore the misleading completion and CI defect without requiring data recovery.

Authenticated, owner-filtered list, detail, upsert and PATCH paths and serializer fields are unchanged. The serializer caches the computed tuple on its in-memory instance. Tests use fresh requests and database reads. Home renders the API score and Celebration Planner already toggles the explicit flag and renders deadline states. No mobile contract or source change is needed. Package planning, cart imports that mark an order, delivery, booking policy and real-world readiness remain separate CB-FE-006 concerns.

The original progression now runs at the exact midnight boundary and retains 25 → 50 → 75 → 100. New cases compare list, detail and model results across the six instants and check fresh persisted values. Overdue PATCH retries, reversal and package toggles exercise both boolean states. Captured ORM statements check for writes on reads and for PATCH writes outside the tracked celebration table, including festivals, bookings, orders and carts.

The related audit found no other fixed-date readiness assertions requiring repair. Existing tracked ordering and countdown assertions already control time. Separate low-priority risks in `FestivalAPITests` include crossing midnight between relative fixture creation and a request, and assuming 2099 always has no fixtures. Fixed validation and formatting examples do not depend on today's date.

## Verification at READY_FOR_QA

The private logs include exact arguments, dependencies, test names and timings. Wall times below include setup. Local backend commands ran from `backend/` using the existing virtual environment. The CI commands ran at repository root using the local Docker socket, the repository wheel lock and Python 3.12.16. A separate preparation container fetched locked wheels. Test containers had networking disabled. The disposable PostgreSQL 16.15 cluster used a private socket. Both PostgreSQL runs confirmed stock databases and zero remaining test sessions. All four harness runs cleaned their task resources. No development database or provider was used.

| Command or diagnostic | Exit | Result | Wall time |
| --- | ---: | --- | ---: |
| Original method alone on isolated SQLite before edits | 1 | 1 failure in 1 | 6.715 s |
| Private `bash baseline.sh sqlite` and `bash baseline.sh postgres` | 1 each | Each ran 2, original failed, clock probe passed | 24.314 / 25.096 s |
| New tracked class against old model on SQLite | 1 | 6 tests, original and 7 subtest failures | 3.075 s |
| `./venv/bin/python -E -B manage.py test --settings=config.settings_test --noinput apps.festivals.tests.TrackedCelebrationAPITests.test_toggling_priest_arranged_and_final_check_done_reaches_100_readiness` | 0 | 1 passed | 2.681 s |
| `./venv/bin/python -E -B manage.py test --settings=config.settings_test --noinput apps.festivals` | 0 | 24 passed | 5.004 s |
| `bash scripts/ci/backend.sh sqlite` | 0 | 321 tests in 23.351 s, 232 passed, 81 row-lock and 8 migration skips | 52.533 s |
| `bash scripts/ci/backend.sh postgres` | 0 | 321 passed in 84.676 s, including concurrency, zero skips | 113.639 s |
| `./venv/bin/python -E -B manage.py check --settings=config.settings_test` | 0 | No issues | 1.098 s |
| `./venv/bin/python -E -B manage.py makemigrations --check --dry-run --settings=config.settings_test` | 0 | No drift | 0.836 s |
| `node --test --test-reporter=tap mobile/tests/*.test.cjs` | 0 | 117 passed, no skips or todos, TAP validation passed | 4.634 s |
| `node --test --test-reporter=tap mobile/tests/calendar.test.cjs` | 0 | 12 passed, included above | 0.906 s |
| `./node_modules/.bin/tsc --noEmit` from `mobile/` | 0 | TypeScript 6.0.3 | 5.481 s |
| `node scripts/ci/verify-mobile.cjs locales mobile` | 0 | 1,023 leaves per language and matching placeholders | 0.294 s |
| `node scripts/ci/verify-mobile.cjs lock mobile` | 0 | Manifest and lock agree, AsyncStorage 2.2.0 | 0.077 s |

CI copied tracked Python source from the working tree into read-only test mounts. The two backend file digests recorded before execution must match the capture. The remaining backend, CI and mobile sources match the baseline. Mobile used Node 24.14.0 and existing local dependencies. The private comparison includes the new document against an absent baseline path.

## Definition of done at capture

| Check | Status and evidence |
| --- | --- |
| Requirements and scope | Pass. Explicit confirmation, preserved weights, three paths and protected unrelated work. |
| Contracts, architecture and compatibility | Pass on implementation inspection. Independent architecture disposition follows in the task thread. |
| New and existing regressions | Pass. Old-model failures and both corrected profiles above. |
| Django, migration history, application and drift | Pass. Fresh test databases, migration cases, system checks and dry run. |
| TypeScript, EN/NE, theme, icons and device fallbacks | Pass. Static checks above and no mobile changes. |
| Physical device | Not applicable. Backend-only behavioral correction with unchanged client interaction. |
| Documentation, dependencies, sensitive files and local artifacts | Pass. No lock, schema, workflow, secret or local evidence additions. |
| QA, security and code review | Unverified at capture. Independent reviewers must verify this same capture and evidence after slot release. |
| Snapshot and evidence binding for Product Owner approval | Unverified at capture. The Technical Lead rechecks the private manifest and working tree after review. Acceptance is reserved to the Product Owner. |

# CB-CAL-003 — Festival coverage for visible Calendar dates

## Assignment and handoff

On 23 December 2026 the Product Owner authorized a standard backend change, automated tests and this record. Acceptance requires complete inclusive coverage, bounded work, existing public summary and permission contracts, unchanged legacy behavior and independent QA, security, architecture, mobile and code review. The accepted C+2 design uses Architecture A and the [CB-CAL-002 adapter](CB-CAL-002-calendar-date-foundation.md). Cultural reconciliation, the new client, schema changes, publication and deployment remain outside this assignment.

The Technical Lead verified `main`, HEAD, local `origin/main` and the published ref at `69c0bc586c94671916eccb6e92cc6a3c91e87490`. No competing slot holder was identified. The Backend Engineer `/root/backend` held the sole source and test slot from 09:54 to 09:58:30 UTC. The Technical Lead `/root` verified that handoff and acquired the documentation slot at 09:58 UTC. The exact implementation manifest follows.

| Path | Change |
| --- | --- |
| `backend/apps/festivals/views.py` | Range action, query validation, capacity and data errors, OpenAPI description |
| `backend/apps/festivals/serializers.py` | Optional request-wide countdown date and method types so the schema represents the bilingual date object and signed integer correctly |
| `backend/apps/festivals/tests.py` | Fourteen new regressions including independent overlap enumeration |
| `docs/tasks/CB-CAL-003-festival-calendar-range.md` | New engineering record |

The combined CB-SNAPSHOT-v1 uses this baseline and all four paths, including this untracked file. The task thread and owner-only CB-CAL-003 evidence hold the capture, digest, release time, R1 review dispositions, evidence identities and subsequent acceptance state. They are outside the implementation hash. The ten unrelated qualification and CB-INT-002C files are excluded and checked separately by status and SHA-256.

## Reproduction and compatibility

`GET /api/festivals/calendar/` selects starts by Gregorian year and optional month. A private in-memory SQLite test on the pinned baseline queried every Gregorian month touched by each example. All eight synthetic events intersect their respective windows.

| Stored AD span | Window | Legacy result |
| --- | --- | --- |
| 2027-04-21 to 05-02 | May 2027 | Missed May 1–2 |
| 2026-12-30 to 2027-01-02 | January 2027 | Missed January 1–2 |
| 2026-11-30 to 12-18 | Poush grid, 2026-12-13 to 2027-01-16 | Missed across the December 16 BS boundary |
| 2027-04-13 to 04-15 | April 14, first day of BS 2084 in the adapter | Found within April |
| 2026-11-01 to 2027-02-01 | Poush grid | Missed entire grid |
| 2026-11-30 to 12-13 | Poush grid | Missed first-day ending |
| 2027-01-16 to 01-18 | Poush grid | Found last-day start |
| 2026-12-24 with null end | Poush grid | Found point |

The existing Calendar keeps its start filter. The new two-segment collection action resolves ahead of detail. The slug `calendar-range` still resolves to detail with a slash or JSON suffix. Tracking paths retain explicit precedence. List, search, filters, today, upcoming, detail, rituals, checklist, tracked operations and [explicit final preparation](CB-FE-006A-explicit-final-preparation.md) remain intact.

## Request and response

```http
GET /api/festivals/calendar/range/?from=2026-12-13&through=2027-01-16
GET /api/festivals/calendar/range/?from=2026-12-13&through=2027-01-16&tradition=kirat
```

Supply exactly one of each boundary, using ten ASCII characters in YYYY-MM-DD form, valid Gregorian dates in 1900–2100, ascending or equal and covering 1–42 dates inclusive. No trimming, unpadded dates, timestamps, compact dates or ISO weeks. Omit tradition for all or give one value of at most 20 characters before trim and lowercase, matching the stored field limit. Supported keys are hinduism, buddhism, islam, kirat, christianity, prakriti, bon, jainism, sikhism and bahai. Blank values and unknown business parameters including page, search, ordering and flags fail. DRF negotiates format first, including `.json` and `format=json`. Unsupported formats can return 404. Repeated parameters reaching the action fail.

HTTP 400 uses stable field, code and detail. Codes are `missing`, `repeated`, `invalid_date`, `unsupported_year`, `reversed_range`, `range_too_long`, `invalid_tradition` and `unknown_parameter`. Unknown keys use field `query`. For example, extending the first request through 2027-01-24 gives 43 dates.

```json
{"field":"through","code":"range_too_long","detail":"Choose at most 42 days."}
```

For valid stored dates, include starts on or before the last day whose end reaches the first day. A null end means just the start. The query selects starts inside the window plus earlier starts with an explicit end reaching it. This also surfaces reversed records starting in view. A selected reversed interval or invalid BS month fails the entire read with generic HTTP 500 `calendar_data_unavailable`. Diagnostics log the exception class. This is a read-time guard, with no global audit or repair. No joins, duplication per day, conversion-based inference of lunar dates, classification changes or holiday expansion occur.

Successful JSON is HTTP 200 with a bare array of all 21 existing FestivalSummary fields in ascending start and primary-key order, or `[]` for no matches. Original dates, bilingual names and labels, structured BS data, nullable image, holiday and featured flags and signed start countdown retain their meanings. A synthetic filtered response at Kathmandu December 24 follows.

```json
[{"id":10001,"slug":"f-first","name_en":"Synthetic","name_ne":"परीक्षण",
  "tradition":"kirat","tradition_label_en":"Kirat","tradition_label_ne":"किरात",
  "date_start":"2026-12-24","date_end":null,"bs_year":2083,"bs_month":9,"bs_day":9,
  "bs_end_year":null,"bs_end_month":null,"bs_end_day":null,"date_ad":"2026-12-24",
  "date_bs":{"en":"2083 Poush 9","ne":"२०८३ पुष ९"},"image":null,
  "is_national_holiday":false,"is_featured":false,"days_until":0}]
```

The research specified explicit overflow without a numeric ceiling. This implementation allows 256 rows, over seven times the 36-record seed inventory and at most 10,752 day associations per grid. The database limit is 257. Overflow takes precedence over serialization and row inspection and returns HTTP 422 with no partial results. Narrow dates or filter by tradition. A dense single day may still exceed capacity. Monitor real cardinality before rollout and review a versioned paging contract separately if needed.

```json
{"code":"result_limit_exceeded","detail":"More than 256 festivals match. Narrow the dates or select a tradition."}
```

Public reads retain account revision authentication and anonymous, user and scoped throttles. Invalid bearer credentials can yield 401. Throttle denial yields 429. GET, HEAD and OPTIONS are available. POST, PUT, PATCH and DELETE give 405 even for administrators. Existing administrative writes remain role-gated at their original routes. Public output contains no plans, progress, orders or detail relationships.

## Mobile handoff and rollback

Use the adapter's first and last real AD cells. The 192 grids include 152 five-week and 40 six-week layouts. BS 2083-09 uses the 35-day example above. BS 2083-02 uses 2026-05-10 through 2026-06-20 (42 days). Skip six leading and two trailing unsupported slots at the outer edges. The first request covers 2018-04-14 through 2018-05-19 and the last covers 2034-03-12 through 2034-04-13. Skip empty intersections. BS 2084 onward retains provisional status.

Clip each span to real visible dates, preserving adjacent days. Deduplicate by ID per date, preserve start then ID on merges and use distinct IDs for month totals. Month and Agenda can share this map. A private replay of the current mobile bucketing code with duplicate batches verified all 35 days and three IDs on December 18. Compare Kathmandu today to stored AD dates. Before start is upcoming, equal start is starting today, strictly between is ongoing, equal effective end is ending today, and after end is completed. A point starts and ends today on its date. An ongoing event can have negative days_until. The action samples today once per response.

For CB-CAL-004, retain request generation guards, cancel obsolete requests and key by endpoint version, adapter revision, both dates and normalized tradition. Omit the UI all option. Recompute relative labels at Kathmandu midnight and resume. Show only matching stale data on failure and distinguish incomplete results from an empty day. The existing client still requests start months. Ship server support first under separate approval. Roll back the reader first, invalidate derived caches and keep the route while consumers depend on it. The isolated code change can then be withdrawn without a database rollback. Defer cultural attribution and historical reconciliation to CB-CAL-003B.

## Verification at READY_FOR_QA

The coverage test partitions synthetic events by tradition and uses 27 HTTP reads. It compares 6,480 combinations against intersections of independently enumerated day sets. Both databases matched exactly, including 2,466 hits and 1,062 earlier starts. Controlled clocks verify signed countdowns at Kathmandu midnight. Token checks cover customers, sellers, delivery partners, pandits and administrators. Tests exercise throttle denial, writes, malformed data, ordering, summary fields, capacity and route precedence.

| Command or private diagnostic | Exit | Observed result |
| --- | ---: | --- |
| Baseline SQLite `manage.py test --settings=config.settings_test --noinput legacy` | 0 | 1 passed, 8 scenarios above |
| From backend, `./venv/bin/python -E -B manage.py test --settings=config.settings_test --noinput --verbosity=2 apps.festivals` | 0 | 38 passed |
| `bash scripts/ci/backend.sh sqlite` | 0 | 335 in 34.941 s, 246 passed, 81 row-lock and 8 PostgreSQL migration skips |
| `bash scripts/ci/backend.sh postgres` | 0 | 335 in 106.551 s, all passed including concurrency and migration history |
| SQLite CI `manage.py check --settings=config.settings_test` and `manage.py makemigrations --check --dry-run --settings=config.settings_test` | 0 each | No issues or drift |
| Private `bash plan.sh sqlite` and `bash plan.sh postgres` | 0 each | One synthetic performance case per engine |
| Isolated festival schema generation using `manage.py shell --settings=config.settings_test` | 0 | Range parameters, array and types verified. Existing authentication and related serializer diagnostics, including unresolved tracked views, remain unchanged in scope |
| `node --test --test-reporter=tap mobile/tests/*.test.cjs` | 0 | 117 passed, TAP validation passed |
| `node --test --test-reporter=tap mobile/tests/calendar.test.cjs` | 0 | 12 passed, included above |
| From mobile, `./node_modules/.bin/tsc --noEmit` and private `node - < grid.js` | 0 each | TypeScript 6.0.3 and grid replay passed |
| `node scripts/ci/verify-mobile.cjs locales mobile` and `node scripts/ci/verify-mobile.cjs lock mobile` | 0 each | 1,023 matching leaves and placeholders per language, AsyncStorage 2.2.0 |
| `git diff --check` and `git diff --cached --check` | 0 each | Clean. Untracked document checked separately |

No failures or other skips. The CI scripts used staged copies of tracked working files in read-only mounts, locked wheels, Python 3.12.16 and network-disabled test containers. The PostgreSQL 16.15 harness verified its dedicated socket, fresh inventory, role and zero residual test sessions. All four Docker runs cleaned their labeled resources. No live database or provider access. Before and after digests bind the full profiles to all three backend paths. The private plan harness ran only its own test with identical runtime sources before the new test class was complete. Mobile used unchanged sources and Node 24.14.0. The private manifest includes exact commands, source hashes, logs and plans.

### Query cost

With 10,000 historical point records plus synthetic matches, each anonymous request issued one SELECT for 0, 1, 27 filtered, 256 and 257 matches. A valid token added one account query in regression tests. Detail text and banner columns are deferred. The 256-row response was 126,198 bytes, observed at 15.201 ms on SQLite and 21.349 ms on PostgreSQL using the test client. PostgreSQL EXPLAIN ANALYZE measured 2.252 ms for scan and sort and 0.135 ms using the tradition index for 27 Kirat results. SQLite scanned the table or used the tradition index, sorting via a temporary B-tree. These are individual synthetic observations. The result limit bounds materialization, not rows scanned. Existing indexing suffices at this scale. Reassess with representative production distributions under separate authorization before any index proposal.

### Definition of done at capture

| Check | Status and evidence |
| --- | --- |
| Requirements and scope | Pass. Inclusive, bounded public read and protected unrelated work |
| Architecture, API and compatibility | Pass on self-check. Additive route and unchanged public summary |
| New and existing regression tests | Pass on both engines including explicit final preparation |
| Django system, drift, migrations and PostgreSQL | Pass in isolated CI |
| TypeScript, EN/NE, themes, icons and device fallbacks | Pass. Checks above and unchanged mobile tree |
| Physical devices | Not applicable. No client interaction changes |
| Documentation, dependencies, secrets and local artifacts | Pass. Four paths only, no locks, secrets or private logs added |
| Independent QA, security and code review | Unverified at capture. R1 evidence and dispositions follow release in the private manifest and task thread |
| Architecture and mobile final reviews | Unverified at capture. Both review the same four files |
| Snapshot and evidence binding for Product Owner acceptance | Unverified at capture. Technical Lead rechecks after review. Acceptance, staging, commit, push and release remain separate decisions |

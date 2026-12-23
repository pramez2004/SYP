# CB-CAL-003C — Festival publication safeguards

## Authority and scope

23 December 2026 • Technical Lead coordinating high-risk backend work. The Product Owner accepted CB-CAL-003B with limitations, private manifest `9760af125d1c8470e54abd0e307b77b623634f40879ff7017eabf38dcaff79c1`. All 27 entries verified. Option B retains dated Festival rows, stable historical references and reviewed annual metadata. A separate identity table is deferred. The [calendar adapter](CB-CAL-002-calendar-date-foundation.md), [range contract](CB-CAL-003-festival-calendar-range.md) and C+2 design remain approved.

Baseline `main` at `73087edcfa8d88990f829c4b1624ed0a018564fb`, tree `5c0baf73161e2f6bf026607a1f2b55155fbd43f7`. No competing writer identified. The coordinator acquired the shared slot at 12:46:43 UTC for exactly the paths below. The ten unrelated CB-INT-002C and qualification changes are excluded by status and SHA-256. The task thread and separate owner-only evidence record the slot release, CB-SNAPSHOT-v1 identities, gate results and final handoff outside this implementation hash.

|Path|Purpose|
|---|---|
|`backend/apps/festivals/management/commands/seed_data.py`|Controlled append, validation and two exact text corrections|
|`backend/apps/festivals/tests.py`|Ten regression tests with disposable data|
|`scripts/validate-festival-publication.cjs`|Repository check against the existing TypeScript adapter|
|`docs/tasks/CB-CAL-003C-festival-publication-safeguards.md`|Scope, publication rules and acceptance evidence|

No schema, dependency, mobile, API, workflow or conversion table changes. No existing installation was seeded or corrected. No staging, commit, push, deployment or CB-CAL-004 work authorized.

## Failure modes and guarantees

The previous command removed `udhauli-yomari-punhi`, upserted by slug, replaced steps by order and merged items by name. This could erase children, detach saved celebrations and bookings, or make an existing target appear to belong to another year. On the original command, isolated regressions reproduced historical loss and acceptance of a conflicting date. A late failure injected at the model save path left earlier rows present. All three regressions now pass.

- Both modes validate the full maintained proposal and its reviewed digest before database work. Duplicate slugs, duplicate bilingual names on the same start, missing explicit filters, unknown fields, malformed children and inconsistent endpoints are rejected. Different festivals can share a day. A date constructor rejects impossible Gregorian literals at import. Structural checks cover component types, basic bounds, presence and chronology. Calendar-specific month lengths and cross-calendar agreement use the repository gate below.
- PostgreSQL takes a transaction-scoped advisory lock before database inspection, including on an empty catalogue. A second cooperating publisher fails with a retry instruction. Existing parents are locked in slug order and a corrected ritual is locked by parent and order. SQLite tests establish rollback, without a PostgreSQL lock guarantee. A conflicting independent insert against a unique slug fails the transaction. The advisory lock does not govern admin, marketplace, API or manual writers. Coordinate an exclusive maintenance window. PostgreSQL sequence gaps after rollback are expected.
- Routine `seed_data` compares both names, primary tradition, AD endpoints and all BS components including missing ends for every proposed existing slug before the first write. A mismatch rejects the batch. It creates only missing parents with their own new children. Installed descriptions, flags, extra or missing children, product links and custom copy are left alone. It does not repair drift. The legacy combined row and separate successors can coexist and require editorial review before any consolidation. Existing rows absent from the proposal are never deleted.
- An identical repeat performs no inserts, updates or deletes. One outer transaction includes all writes. Any failure rolls back earlier writes. The command never writes customer plans, bookings, orders or product links. Tests cover custom targets, historical BS text, completed bookings, saved item data, final checks, IDs, images and local checklist edits. A new annual row has separate checklist IDs. Do not carry device ticks across years.
- Django admin and administrator DRF writes still permit broader manual maintenance. Model defaults and the legacy API acceptance of AD-only spans remain unchanged. The stricter rules here apply only to maintained publication. The separate marketplace command can assign products by slug and item name. Do not chain it as part of an editorial update. No claim of database-wide immutability or automatic protection of unrelated writers.

## Annual procedure and adapter gate

1. Keep existing slugs and PKs indefinitely. Record a stable lowercase family key, using the present slug as the initial key except for the existing year-qualified `buddha-jayanti-2027` whose family is `buddha-jayanti`. Never derive families by stripping arbitrary digits. A future slug is `<family>-ad-<four-digit Gregorian start year>`, followed by a reviewed stable lowercase locality or variant suffix if needed. Stay within 50 characters, avoid reserved actions and numeric-only keys. Use a distinct approved title for a same-family regional variant on the same date. Never redirect an old slug to a new edition.
2. Append an independently reviewed row, retaining prior editions. Record family, slug, variant, local authority, URL or document, issue date, geographic scope, annual date status, primary filter, community associations and reviewer in the edition task record. Distinguish aliases, separate celebrations, civil leave and ritual days. No automatic lunar projection or anniversary arithmetic. Verify links separately per edition. This assignment adds no new edition.
3. From the repository root with the existing backend virtual environment and mobile development dependencies run `node scripts/validate-festival-publication.cjs`. It imports the catalogue with isolated SQLite test settings, makes no application database queries and runs the actual `mobile/src/utils/bsCalendar.ts` in memory. It rejects unsupported endpoints, impossible or inconsistent pairs and revision mismatches. Counts distinguish bounded, qualified and provisional mappings. No BS table is copied.
4. A changed proposal prints its candidate SHA-256 only after those date checks, then fails on a different pin. The digest binds the entire ordered catalogue including children and the adapter revision. This checkpoint depends on independent review and approval. Inspect the full change including removals, aliases and both correction targets against the prior approved publication. Resolve every conflict and review year-specific evidence before changing `REVIEWED_CATALOGUE` in the same candidate. Repeat the command and isolated suites, require independent diff review and owner approval. Never refresh the pin automatically. Adapter changes require renewed review. The separate backend and mobile CI stages do not run this cross-tree check. It is a required repository publication step.
5. Before any separately authorized installation operation, verify the target and backup, inventory local drift and references, rehearse with disposable fixtures and agree recovery and monitoring. Stop on a conflict. Preserve disputed labels rather than deriving a replacement. Verify IDs, saved targets, child and product links and counts after application. On failure inspect the rollback and retry only after conflict resolution. Never roll back by running the old destructive command or deleting newly referenced editions.

## Reviewed corrections and sources

Rechecked 23 December 2026. The [US Naval Observatory seasonal calculation](https://aa.usno.navy.mil/calculated/seasons?dst=false&submit=Get+Data&tz=0&tz_label=false&tz_sign=-1&year=2026) places the December solstice at 20:50 UTC on 21 December 2026, 22 December in Kathmandu. The [Nepal Tourism Board](https://ntb.gov.np/en/maghe-sankranti) supports Magh 1 and the traditional Makar transition. Its shortest-day language is unsuitable for astronomical dating. Only the English Maghe description changed. The Nepali text already described the transition and beginning of Magh.

The [Bahá’í fasting guidance](https://www.bahai.org/beliefs/life-spirit/devotion/fasting) describes daylight fasting for nineteen days preceding the new year. The first Naw-Rúz ritual now describes daily sunrise-to-sunset observance and gratitude in both languages. It does not direct a sunrise completion. No other ritual content changed. This is an engineering content review without community endorsement.

Fresh installations receive the reviewed copy. On an existing installation routine publication preserves installed text. Only after separate target-specific authorization use `seed_data --corrections-only` in the approved environment. This mode never creates editions or children. It examines only the two installed target identities. An absent parent is reported and skipped. A missing first step or any targeted local wording outside the old or desired exact values rejects the batch. The previous strings in the command are comparison inputs only. The operation updates only the English Maghe description and its update timestamp, or the four text fields of the first Naw-Rúz step, as needed. Current text is a no-op. Preserve a before-image for a separately reviewed field-level reversal if required. Verify no other values changed.

## CB-CAL-004 handoff

The 36 maintained rows cover parts of ten BS months. The 5,844 supported conversion dates do not certify content coverage. Show listed or matching results only. Empty responses do not prove a festival-free day. Distinguish unavailable information, pending annual confirmation, provisional BS conversion from 2084, failed requests, integrity failures and 422 overflow. Never truncate or hide a failed range. Retain the 21-field summary, inclusive 1–42-day overlap, stable start/ID order and equal prominence for independent IDs. A combined title stays one entry. Primary tradition is a filter and cannot establish exclusive ownership. Preserve context, history and original plan targets.

Retain पात्रो, महिना, मिति सूची, आज, २ दिनपछि and Poush / पौष. पुष and पुस remain proposed search aliases. No label or search behavior changed. Keep C+2, native Architecture A and accessible Agenda. A separate browse-only assignment needs owner approval and guards on indirect Explore → Detail → Plan paths. Integrated planning and public release still require resolution of plan ambiguity, coverage and local guidance risks. Chhath duration, Sikh, Jain, Islamic and regional disputes, combined titles, classification changes and annual expansion remain separate.

## Verification at capture

|Command or check|Exit|Observed result|
|---|---|---|
|`bash scripts/ci/backend.sh sqlite`|0|345 run, 256 passed and 89 existing documented skips. System check clean. No migration drift.|
|`bash scripts/ci/backend.sh postgres`|0|345 passed, zero skipped on disposable PostgreSQL 16.15. Contender rejected, rollback and retry passed. Stock inventory restored.|
|`./venv/bin/python -EB manage.py test apps.festivals --noinput --verbosity=2` from backend|0|48 passed including range regressions|
|`node scripts/validate-festival-publication.cjs`|0|40 endpoint pairs, 27 bounded, five qualified and eight provisional. Five additional private negative probes rejected.|
|`node --test --test-reporter=tap mobile/tests/*.test.cjs` and the same command for `mobile/tests/calendar.test.cjs`|0 each|117 passed, 12 Calendar tests also passed separately. No skips.|
|`node scripts/ci/verify-mobile.cjs` with test-report, locales and lock checks|0 each|1,023 leaves per language, placeholders and AsyncStorage 2.2.0 verified|
|`./node_modules/.bin/tsc --noEmit` from mobile|0|TypeScript 6.0.3|
|`python3 -IB scripts/ci/verify-config.py --paths-only`, Git whitespace checks and seed literal comparison|0|Only the two approved content differences across 36 rows. Untracked paths included in capture.|

Both CI profiles used the existing repository harness with its pinned images and isolated dependencies. The PostgreSQL client emitted existing password-file warnings for the disabled file. The profile checked disposable server identity, isolation and cleanup. The evidence records exact hashes and commands. No tests or skip rules were weakened.

### Definition of done

|Check|Status at capture|
|---|---|
|Approved scope, data safety and focused regressions|Pass on isolated checks listed above|
|API, EN/NE, themes, icons, dependency pins and demo preservation|Pass for unchanged contract and client. No new dependency.|
|Automated profiles, system check, migration drift, PostgreSQL, TypeScript|See recorded results above. No application migration.|
|Diff, untracked inventory, whitespace, secrets and documentation|Scoped checks in private evidence. No live records or credentials in the change.|
|Native physical devices|Not applicable to seed and repository validation work|
|QA, security, architecture, mobile, content and code review|Pending at capture. Final dispositions bind the separate immutable evidence.|
|Product Owner acceptance and publication|Pending acceptance. Publication and release require separate authorization.|

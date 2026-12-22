# CB-CAL-002 — Calendar date foundation and conversion integrity

## Authority and scope

On 22 December 2026 the Product Owner accepted CB-CAL-001 with its evidence limits and authorized the twelve corrections, Architecture A, targeted mobile compatibility work, isolated tests and this record. C+2 remains the chosen future interface. This assignment stops at acceptance review. No UI redesign, backend, data mutation, new dependency, CI, publication or signing work.

Technical Lead coordinates standard mobile work with mandatory independent QA, security, architecture, accessibility and code review. The risk is silently changing calendar or commitment dates. Acceptance requires exact independent conversion deltas, strict failures, inert boundaries, deterministic Kathmandu rollover, protected history, regression checks and review of one capture.

Baseline is `main` at `d43cd0f034851466fe0ca4fb4e2be1cb49b1fb0b`. No competing writer was identified, including CB-FE-005. The coordinator `/root` acquired the sole mobile, tests and documentation slot at 17:27:28 UTC on 22 December. Calendar research, mobile consumer review and backend impact analysis were read-only. The task thread records slot release, review transitions and acceptance. The CB-CAL-002 private evidence manifest binds the capture, review findings and final checklist outside this implementation hash. This record represents READY_FOR_QA at the R2 capture.

### Exact implementation manifest

- `docs/tasks/CB-CAL-002-calendar-date-foundation.md` (new)
- `mobile/src/components/festivals/PlanTrackActionCard.tsx`
- `mobile/src/hooks/useKathmanduToday.ts` (new)
- `mobile/src/screens/CalendarScreen.tsx`
- `mobile/src/screens/CelebrationPlannerScreen.tsx`
- `mobile/src/screens/FestivalDetailScreen.tsx`
- `mobile/src/screens/HomeScreen.tsx`
- `mobile/src/screens/MyProductsScreen.tsx`
- `mobile/src/utils/bsCalendar.ts`
- `mobile/src/utils/dateUtils.ts`
- `mobile/src/utils/plannerUtils.ts`
- `mobile/tests/calendar.test.cjs` (new)

The ten unrelated paths are excluded. These are `scripts/qualification/{monitor.py,test_monitor.py,capacity_probe.py}` and seven `docs/tasks/CB-INT-002C-*.md` records covering development migration, O, O6, O6A, O7, O7A and O7B. Their original SHA-256 values are held separately. There are no excluded in-repository task artifacts.

## Evidence and revision

Before activation, all 32 CB-CAL-001 manifest checks and the seven reproduced outputs matched. The baseline module matched byte for byte. The sources, reconciliation matrix, discrepancies, independent fixtures, adapter proposal and clock assessment were reviewed. Independent reconstruction and source impact review preceded edits.

The unversioned baseline is called r1 here. Only tests retain its rows. The frozen runtime table is `bs-2075-2090-r2`. Both revisions anchor 2075-01-01 to 2018-04-14 and end on 2090-12-30, 2034-04-13. Both cover 16 years, 192 months and 5,844 days. Five/six-week grids change from 153/39 to 152/40. Kartik 2082 now spans six rows. Annual totals stay at 366 days for 2081 and 365 for 2082.

| Year | Length changes in days | Corrected BS month starts in AD |
| --- | --- | --- |
| 2081 | Jestha 31→32, Ashadh 32→31, Falgun 30→29, Chaitra 30→31 | Ashadh 2024-06-15, Chaitra 2025-03-14 |
| 2082 | Baisakh 30→31, Jestha 32→31, Ashadh 31→32, Shrawan 32→31, Ashwin 30→31, Mangsir 30→29, Poush 29→30, Magh 30→29 | Jestha 2025-05-15, Shrawan 2025-07-17, Kartik 2025-10-18, Mangsir 2025-11-17, Magh 2026-01-15 |

The six inclusive changed intervals are 2024-06-14 through 07-15, 2025-03-14 through 04-13, 2025-05-14 through 06-14, 2025-07-16 through 08-16, 2025-10-17 through 12-15 and 2026-01-14 through 02-12. Exactly 217 AD labels change and 5,627 remain unchanged. Six r1 labels retire (2081-03-32, 2081-11-30, 2082-02-32, 2082-04-32, 2082-08-30, 2082-10-30). Six become available (2081-02-32, 2081-12-31, 2082-01-31, 2082-03-32, 2082-06-31, 2082-09-30).

### Sources and limits as reviewed on 22 December 2026

- Annual Nepal Gazette Part 5 public holiday notices for BS 2075–83 supply first Saturdays and the Poush date for 25 December. See [2075](https://caanepal.gov.np/storage/app/media/uploaded-files/Rajpatra-Suchana-2075-Public-Holiday_1.pdf), [2081 issue 73/54](https://daoshyanja.moha.gov.np/assets/2/२०८१_सालको_सरकारी_तथा_सार्वजनिक_विदा_%28५४_१०_२९%29%281%29.pdf/file) and [2082 issue 74/59](https://moha.gov.np/upload/e66443e81e8cc9c4fa5c099a1fb1bb87/files/२०८२_सालको_सार्वजनिक_बिदा_सम्बन्धी.pdf). The offline test derives lengths from consecutive Saturday positions and checks each annual December anchor. It assumes 29–32 days per month.
- [Rastriya Banijya Bank effective headings](https://www.rbb.com.np/content/history-rate-of-interest) corroborate the seven corrected starts. Only those dates carry the adapter's optional direct source tag. Other evidence includes [NTA report periods](https://nta.gov.np/mispdf). The comparison matched 146 published pairs and 108 supported starts with independent evidence, including five inferred starts. Contradictory observations were excluded from the direct evidence set. No publication archive or third-party conversion code is shipped.
- The 107 intervals through Falgun 2083 are bounded by reconciled starts. This includes retained 2075–80 and corrected 2081–82. Chaitra 2083 is qualified by the [New Delhi annual holiday heading](https://in.nepalembassy.gov.np/content/236/embassy-holidays-2083/) ending 2027-04-13. The last length depends on that annual endpoint. All 2084–90 conversions are provisional inherited values. Their tests establish continuity and compatibility only. Outside the bounds conversion is unsupported.
- For updates, obtain fresh official calendar facts and independent institutional corroboration. Reconcile competing pairs by effective day, bound both ends, audit stored intent and legacy labels separately, version the table, provenance and fixtures, repeat exhaustive comparisons and obtain fresh reviews and owner approval. A new anchor or extension needs a separate decision.

## Design and historical safety

`CalendarAdapter` separates validation, conversion, month lengths, weekday, navigation, range and provenance from grid rendering. The grid and selection helpers accept a replacement engine. Existing named utilities remain available. Prefix offsets and a binary year search use no per-date offsets. The seven explicit citations affect only metadata. Unsupported spillover produces six leading and two trailing blank slots. Out-of-range Today disables the jump and displays the closest supported boundary without a Today mark. Browsing never writes a commitment.

Canonical AD is a real four-digit-year YYYY-MM-DD civil date. UTC ordinals avoid implicit normalization, including leap years. Conversion additionally checks bounds. BS fields require integers and an existing day. CalendarError distinguishes format, invalidDate, unsupported and invalidClock. The legacy Date overload treats a valid instant as Kathmandu time. Inputs from APIs and editors are checked before arithmetic. Calendar drops malformed spans, and other countdowns can fall back to server values. Unrelated API and transaction parsing remain intact.

One shared foreground timeout and AppState listener refresh the business date at midnight (18:15 UTC for modern Nepal, fixed UTC+05:45). Reconciliation reads the actual instant after delays and foreground restoration. The last subscriber removes both. A null selection follows Today. An explicit AD choice remains selected while the memoized grid refreshes. A silent manual clock jump with no render, timer or lifecycle event can wait for the next such signal. No background polling. A future offset policy change requires review.

| Consumer | Authority, compatibility and residual risk |
| --- | --- |
| Calendar, Home, upcoming, Detail, search and filters | Festival ID, AD start and inclusive end come from the API. Day cells derive BS. Existing BS strings and structured fields remain supplied data. Backend validation is broader than the converter and disagreements remain possible. Calendar deduplicates by ID, guards cache writes and recalculates labels from spans. Home refreshes and retains matching data on offline day changes. A span can be active after its start. The start-month endpoint still misses carry-in events. Search and tradition filters retain server semantics. |
| Saved plans, planner, tracking cards, checklist and reminders | Saved AD targets govern countdowns and server milestones. A valid package day or exact display range supplies an unsaved festival preview only. A hydrated or edited custom target survives recalculation. Festival saves omit AD as before. Completion, milestones, readiness and cart logic remain server or existing client responsibilities. A server default can attach unrelated BS text to a custom AD target and owner/festival upsert can reuse a plan. Reconcile separately before new date-based saves. |
| Booking, appointments, delivery, orders, payment and histories | Pandit scheduling retains preferred AD plus local HH:mm and persisted intervals. Operational timestamps, GPS, expiry and transaction history retain their existing instant semantics. No conversion result feeds a booking or scheduling write. Seller festival countdowns use the start date. No restriction or expiry policy changes. |
| Caches, storage and fixtures | Month/tradition data and selection are in memory. No authoritative BS selection in AsyncStorage was found. Existing recovery timestamps and other storage are unchanged. Of 36 seed festivals, no start or end among 40 endpoints intersects the change. This establishes fixture impact only. |

No database or live records were accessed. Preserve AD, original BS, source revision if known, timestamps and identities. Reject retired labels for new conversion. Keep historical BS text opaque, including still-valid labels with shifted meaning. Never derive a replacement AD from ambiguous text. Inventory affected records, preview conflicts and obtain owner and user confirmation before any separate reconciliation. Rollback uses the previous reviewed mobile bundle with disputed conversions isolated. Preserve all raw data and rebuild derived caches. No reverse migration.

## Review corrections

R1 was returned for two medium findings. QA identified an expired duplicate Home hero after a failed overnight refresh. The client now retains all unfiltered candidates, skips expired entries, and avoids reporting definitive emptiness from a prior day. The accessibility reviewer found that a seller alert with only a start date could incorrectly report an ongoing span as ended. The pill is now omitted once its start passes. R2 includes regressions for both, including EN and NE seller labels. The private handoff records both snapshots and fresh dispositions.

## Verification and handoff

All commands below exited 0 on the development Mac with existing packages, Node 24.14.0 and synthetic data. No separate mobile lint script is configured.

| Check | Result |
| --- | --- |
| `node --test --test-reporter=tap mobile/tests/*.test.cjs` | 117 passed, zero failed or skipped. Original suite passed 105. |
| `node --test mobile/tests/calendar.test.cjs` | 12 passed. Full bidirectional enumeration, continuity and unique labels, all leap days, all grids, every changed interval and neighbours, 45 earlier probes plus malformed inputs, historical fixtures and memoized screen behavior. |
| Clock tests within that suite | 60 original and 20 additional instants in Kathmandu, UTC, Los Angeles and Kiritimati. Gregorian and BS new years, month and leap transitions, offline delayed timer, foreground, clock jumps and cleanup. JS doubles simulate lifecycle and React hooks. |
| `mobile/node_modules/.bin/tsc --noEmit -p mobile` | TypeScript passed. |
| `node scripts/ci/verify-mobile.cjs locales mobile` and `node scripts/ci/verify-mobile.cjs lock mobile` | 1,023 EN/NE leaves each with matching placeholders, lock integrity and AsyncStorage 2.2.0. |
| `git diff --check` and all manifest file whitespace scan | Clean, including new files in the scan. |

Private CB-CAL-002 evidence includes r2-comparison.log, r2-mobile.tap, ios.log, simulator PNGs and the CB-SNAPSHOT-v1 capture. The comparison checked all 217 original and replacement labels plus weekdays against the reconciled CSV. Reproduce public checks from the repository root with installed mobile dependencies. The offline suite needs no private inputs.

Expo Go on iPhone 17 Pro Simulator, iOS 26.5, ran an isolated app copy with synthetic auth, in-memory preferences, empty festival responses and a temporary navigation probe. The R1 initial Home launch and subsequent Calendar runs exercised actual screen handlers. Today was 2083 Poush 7 on 2026-12-22. Kartik and Mangsir starts, six rows, both boundaries, EN/NE, tab return with 2025-11-20 selected and Today return succeeded. The English header wraps, the Expo overlay partially obscures the left column and offline Metro warned about manifest assets. This was handler-driven verification. Calendar rendering, conversion and selection code are unchanged in R2. The two R2 offline scenarios use isolated automated tests. Touch gestures, live event delivery, physical devices and assistive technologies remain unverified.

Keep C+2 visual work, accessibility refinements, overlap API, content and plan reconciliation, provisional warnings, booking integration, CB-FE-005 and CB-FE-006 separate. Recommend the bounded backend overlap read next, subject to authorization. No staging, commit, push or release is authorized.

## Definition of done at capture

Live entries in the task thread and separate review evidence supersede pending gates without changing the reviewed bytes.

| Check | Status and evidence |
| --- | --- |
| Approved requirements and acceptance criteria satisfied | Pass for implementation criteria in this record. Acceptance pending. |
| Diff stays in scope and preserves unrelated work | Pass. Scope below and pre-existing hashes checked. |
| Architecture, API contracts, and compatibility maintained or changed with approval | Pass. Architecture A, API unchanged. |
| Relevant regression tests added where needed | Pass. Twelve calendar tests. |
| Existing relevant automated tests pass | Pass. 117 total. |
| Django system check passes where applicable | Not applicable. No Django change. |
| Migration drift, history, application, and PostgreSQL behavior verified as applicable | Not applicable. No persistence or backend change. |
| TypeScript compilation passes where applicable | Pass. Local compiler exit 0. |
| EN/NE parity, theme tokens, vector icons, and device fallbacks preserved where applicable | Pass. Parity and lock checks, existing styles and icons. |
| Independent QA recorded `Pass` on the verified capture with identified evidence where required | Unverified at capture. See live QA entry. |
| Independent security review recorded `Clear` on the verified capture with identified evidence where required and no open Critical or High release risks | Unverified at capture. See live security entry. |
| Independent Code Reviewer recorded `Approve` on the verified capture with identified evidence and findings are resolved | Unverified at capture. See live code review entry. |
| Physical-device verification recorded where necessary | Not applicable for this foundation. Simulator only. |
| Documentation and evidence reflect actual behavior | Pass. Scope and evidence limits below. |
| No unauthorized dependency, lockfile, or unrelated changes | Pass. Lock check and path inventory. |
| No tracked secrets, private data, or local artifacts in the diff | Pass. Scoped diff and new files inspected. |
| Working-tree snapshot and required evidence identities re-verified before final Product Owner approval, with approval binding both | Unverified at capture. Product Owner acceptance pending. |

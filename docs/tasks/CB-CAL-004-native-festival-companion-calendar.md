# CB-CAL-004 · Native Festival Companion

23 December 2026 · Standard mobile implementation with mandatory independent QA, security, compatibility, architecture, UX, accessibility and code review. The Product Owner authorized C+2 and Architecture A, local native checks and read-only exploration on main at `63d9fd3a99abdbbd91e7dcd915592a60b28aaa7f`. No planning, checkout, publication, dependency, data, backend or signing changes. The ten pre-existing qualification and CB-INT-002C changes are separately hash checked.

The Technical Lead assigned /root/mobile the available data and tests slot at 13:25:35 UTC. Released at 13:28:22 UTC. Verified five-file CB-SNAPSHOT-v1 `f66f13fa3486af6e7c6d34fb3066ed3c241f9ca8ef2492da76ff9fe41f38c630`. At 13:28:53 UTC /root acquired the implementation slot for Calendar presentation, local artwork, translations, integration tests and this record. The task thread and private CB-CAL-004 evidence hold release events, candidate identities, dispositions and final checklist outside the implementation digest.

Acceptance requires accurate supported months and rollover, inclusive overlap retrieval, truthful coverage and failures, independent disclosures, EN/NE parity, five themes, accessible Agenda, native comparison and a protected browse-only boundary. Regression cases include stale responses, multiple IDs, clipped windows, filter recovery, enlarged text and tab return.

## Design and implementation handoff

The approved R2 manifest `6e69a157737c8b16f46d0252d8c105a65b21d2dfd5a55293bfa59e5a609612e8` and all 25 files matched. The designer inspected the approved boards and native renders. CB-CAL-001/002 govern civil time and the adapter. CB-CAL-003/003B/003C govern listed dates and coverage. CB-UX-003 and CB-FE-006A inform the exclusion of readiness, tracking and transactions.

CalendarTab keeps an AD selection or follows Kathmandu Today. The toolbar, date grid, Agenda and disclosures share one bounded range response. Each GET uses the existing API client. Cancellation and per-read identity prevent stale display. There is no persistent cache. Upcoming rows include future starts from the visible interval. A primary tradition label identifies the catalogue filter only. Independent entries retain start and ID order. The local search covers the loaded interval and opens the same disclosure. Profile offers identity and language/theme preferences. These scoped alternatives avoid indirect links to planning and shopping. Other routes are unchanged.

The original local landscape sits under live text and controls. Compared with the boards, the native app uses its own tab bar, actual safe areas and content, an expansion chevron and no planning CTA. The selected date can differ from Today. Where seven usable targets cannot fit, explicit Month scrolls horizontally and Agenda is the default. The enhanced grid uses secondary Gregorian digits in both languages. Default banner height is 96 logical points. The Agenda toolbar scrolls with content on narrow or enlarged screens.

### Exact implementation manifest

- `docs/tasks/CB-CAL-004-native-festival-companion-calendar.md`
- `mobile/assets/calendar-himalaya.png`
- `mobile/src/components/calendar/Agenda.tsx`
- `mobile/src/components/calendar/CalendarSheet.tsx`
- `mobile/src/components/calendar/CalendarToolbar.tsx`
- `mobile/src/components/calendar/Controls.tsx`
- `mobile/src/components/calendar/Festivals.tsx`
- `mobile/src/components/calendar/MonthGrid.tsx`
- `mobile/src/components/calendar/format.ts`
- `mobile/src/hooks/useCalendarDetail.ts`
- `mobile/src/hooks/useFestivalRange.ts`
- `mobile/src/i18n/en.ts`
- `mobile/src/i18n/ne.ts`
- `mobile/src/screens/CalendarScreen.tsx`
- `mobile/src/services/calendarService.ts`
- `mobile/src/utils/calendarRange.ts`
- `mobile/tests/calendar.test.cjs`
- `mobile/tests/calendarRange.test.cjs`

## Verification and next gate

The slot holder ran the local TypeScript compiler and the 20 focused Calendar cases successfully. The private evidence records the isolated full run, exact commands, exits, inventory, candidate bytes and independent gates. Mobile tests cover the 192 windows, adapter corrections, boundaries, day rollover, mode and filter changes, overlap, identity conflicts, cancellation, detail failures and scoped actions. Native captures use Expo Go on the iPhone 17 Pro simulator, programmatic control activation, catalogue serializer fixtures and injected failures. The 320-point case uses a constrained native viewport. Native refinement corrected missing artwork and Agenda scroll alignment. Android had no installed compatible client. Physical devices, screen readers, direct gestures and live service behavior remain unverified.

The task thread and private CB-CAL-004 review manifest are the live handoff for this READY_FOR_QA record. Each subsequent capture supersedes earlier versions. No repository evidence files are excluded. Approval, staging, commit, push and release remain outside the assignment.

## Definition of done at capture

| Check | Status and evidence |
| --- | --- |
| Approved requirements and acceptance criteria satisfied | Unverified pending independent comparison |
| Diff stays in scope and preserves unrelated work | Pass · path and preservation checks |
| Architecture, API contracts, and compatibility maintained or changed with approval | Pass · existing adapter and GET contracts |
| Relevant regression tests added where needed | Pass · Calendar regressions |
| Existing relevant automated tests pass | Unverified pending isolated rerun |
| Django system check passes where applicable | Not applicable · client only |
| Migration drift, history, application, and PostgreSQL behavior verified as applicable | Not applicable · no database change |
| TypeScript compilation passes where applicable | Pass · local compiler |
| EN/NE parity, theme tokens, vector icons, and device fallbacks preserved where applicable | Pass · parity, five palettes and Expo simulation |
| Independent QA recorded `Pass` on the verified capture with identified evidence where required | Unverified pending review |
| Independent security review recorded `Clear` on the verified capture with identified evidence where required and no open Critical or High release risks | Unverified pending review |
| Independent Code Reviewer recorded `Approve` on the verified capture with identified evidence and findings are resolved | Unverified pending review |
| Physical-device verification recorded where necessary | Unverified · simulator only |
| Documentation and evidence reflect actual behavior | Pass · private evidence and task record |
| No unauthorized dependency, lockfile, or unrelated changes | Pass · unchanged packages and lock |
| No tracked secrets, private data, or local artifacts in the diff | Pass · scoped inspection |
| Working-tree snapshot and required evidence identities re-verified before final Product Owner approval, with approval binding both | Unverified · approval outside scope |

## R2 security correction

On 23 December at 18:05:34 UTC the coordinator reacquired the slot on R1 `a81bf1e7aa479b385e56523a2938042a424fb0ca97746b2882299002b8da834e` for this record, calendarRange.ts and calendarRange.test.cjs. Security identified a Low issue with reserved slugs. A malformed tracked slug could request the customer's private list and then reject its shape. No private response was shown or modified. R2 rejects reserved and all-numeric slugs during range validation and before any detail transport. A new regression checks both paths and zero requests. R1 evidence remains historical. R2 requires refreshed gates and the same 18 paths. No rendered component or supported catalogue entry changed.

## R3 · Native refinements and read-only integration

The Product Owner approved the C+2 direction and authorized targeted refinements and read-only iOS checks on 24 December. Implementation acceptance remains pending. On main at `63d9fd3a99abdbbd91e7dcd915592a60b28aaa7f`, the Technical Lead acting as Mobile Engineer (/root) acquired the available shared slot at 05:19:49 UTC. The baseline is R2 `efc0161d371609868e908f99db2b77e085fcf919ea71320a38a2a0343c790e73`. The separate R2 evidence manifest `d762a8e23503f7b9b9fcbe98f193f1b552b7d7c25a34fc8b78f29de3bc00f2c4` and its entries verified. Preserve the ten exclusions recorded above. R3 covers the same 18 paths plus original local assets `mobile/assets/calendar-christmas.png`, `mobile/assets/calendar-harvest.png` and `mobile/assets/calendar-yomari.png`. No repository evidence exclusions.

- Upcoming uses the validated, filtered interval in start and ID order. Only starts after Kathmandu today qualify. Subtract all IDs on the selected day, including spans. A day can still have several distinct celebrations. Keep the interval caveat even when Upcoming disappears.
- Single disclosures lead straight into the text. Shared panels identify their active festival. Three exact slugs have decorative illustrations. Other festivals use the same text layout at full width. No remote artwork or business actions.
- Inset highlight surfaces by two points inside the existing touch targets. Keep dual dates, outlines, checkmarks and badges. Nearby labels run from fourteen days ago through fourteen days ahead, inclusive. Outside that interval the localized absolute dates stand alone. Separate no listing, filtered absence, incomplete information and failure messages.
- R2 interaction confirmed that automatic enlarged Agenda began on day one. R3 measures the selection after rows settle, honors explicit navigation and cancels pending movement on drag or row interaction. Repeated Today can locate the same date. Inline exploration does not request a new scroll or force focus. Tests exercise cancellation, occurrence identity and both language boundaries.

### R3 evidence and limitations

The running development service on port 8000 returned HTTP 404 for the range GET on the simulator, including retry and Kirat. Separate public December 2026 month and Christmas detail probes returned 200. Successful range behavior against that deployment remains blocked. No existing service restart, seed, migration, data correction, client fallback or contract change was authorized or performed.

Supplemental native checks used the repository DRF handler in isolation over a read-only in-memory view of the existing public catalogue. The actual mobile request and validation path was used, with the range origin redirected only in the private test harness. Detail reads used port 8000. Keep these checks distinct from the existing service, serializer fixtures and injected transport failures. The observed Kathmandu date was 24 December 2026. R2 images show the preceding day. Native XCUITest taps and swipes are identified separately from programmatic captures. VoiceOver, Android and physical devices remain unverified.

The task thread and separate private R3 manifest bind the slot release, exact 21-file capture, automated exits, native evidence and independent dispositions after capture. The earlier checklist describes the original capture. The live endpoint gap remains open for integration acceptance. No staging, publication or deployment.

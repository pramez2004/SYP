# CB-FE-006 B2B · Native Celebration Planner

## Scope and decision

On 27 December 2026 the Product Owner's B2B brief accepted the compact A/C hybrid in B2A R2 and authorized mobile implementation, targeted tests, documentation and isolated verification. The Technical Lead assigned one Mobile Engineer integration writer on main at `00a4e92e8958b64dce52ccbaa06e12d6784effbc`. High-risk review applies because the client handles private bookings and changes a shared cart. The write slot, dated capture and release events, exact manifest, independent dispositions and evidence hashes are maintained in the task thread and private handoff. The ten pre-existing changes are excluded and fingerprinted. No publication, shared database change or deployment is authorized.

The acceptance scenarios cover a preview without credit, explicit exclusions and reversals, the B1 readiness projection, exact plan navigation, linked and independent ceremony evidence, package customization, separate versioned cart top-up, stale recovery and intentional resubmission. Copy, controls and dates must work across both languages and five themes.

## Implementation and compatibility

- The existing Planner route owns an in-memory session and exact plan. A pushed plan has its own draft. Home shows one shortcut and a tracked list. Festival and ritual entry wait for an owned lookup. The three small illustrations are original assets from the approved packet.
- The [B1 handoff](CB-FE-006-celebration-planner-readiness.md) governs progress and evidence. Needed and undecided save as applicable and pending. Only explicit exclusions remove a step. A create sends both preferences without a version so B1 rejects a racing festival upsert. PATCH sends sparse edits and the saved version. The ceremony picker uses the paginated booking endpoint and checks owner, date, interval and references. The server decides eligibility and completion even when the version stays unchanged.
- The existing recommendation service ranks city matches. Product detail provides current stock. Estimates use known item prices. Import sends only the saved version and displays B1 coverage and shortages. A changed cart revision requires a fresh action. An uncertain result requires a cart read. Checkout, payment and Calendar code remain unchanged.
- Refresh on focus, foreground and Kathmandu date change. A failed read locks writes. Conflicts compare the latest plan with the retained draft and preserve untouched remote fields. The server reopens confirmations. Deleting a plan checks its current version immediately before the existing unversioned DELETE. B1 cannot atomically reject a change between those requests. A conditional DELETE would close that window. B1 also has no idempotent create key for custom or ritual plans, or cart revision precondition on import. A concurrent cart edit is governed by the server's locked top-up and returned lines.

## Corrective review

R1 reviewers reproduced a stale post-save read, a duplicate product merge, incorrect quantities after reverting calculator inputs, stale cart display on return, an oversized decrement and an incompatible city length. R2 guards the newest accepted version, merges only unique identical product sets, preserves summed quantities for matching inputs and refreshes the cart on return. For a profile city longer than the plan field, the customer explicitly chooses All Cities before saving. Six focused regressions cover these findings. Live dispositions are bound separately to the new snapshot.

R3 closes the booking picker when the saved version changes and blocks replacement of linked, redacted or historical booking references until removal. Two controller tests exercise refresh, conflict and exclusion. Cart results announce the actual outcome, additions and shortfall in the selected language while the screen is focused. This removes the delayed focus change to an empty header.

## R4 targeted acceptance corrections

The Product Owner accepted the R3 foundation and requested targeted changes before acceptance. R3 and its private evidence remain separately preserved. R4 keeps the same screens and routes. Home and tracked plans share a leading-aligned, accessible row. The secondary Home action opens festival information. Target dates are labelled separately from festival dates. Artwork yields to long names and scaled text. Home actions move below the heading at enlarged sizes. The guest field and stepper use the same draft. The native header owns Back, including the transition from a saved quantity breakdown to supplies.

The R3 harness supplied a shop name that differed from the products in its disposable database. Production recommendations use the product's actual shop. The corrected fixture derives shop fields from the same products as the cart. R3 also started Planner at the root of a reduced stack and omitted the booking title. R4 exercises the existing application navigator and localizes the booking title through its existing key. The blue gear belongs to Expo Go's developer menu.

Before import, compare saved shop names and cities with the refreshed cart or the public product listing, with at most four listing requests at once. Known city names use the shared translation helper in the review and receipt. The confirmation also checks the original city value. A detected difference needs review and a fresh action. If reviewed details revert or disappear, invalidate the earlier confirmation and require another tap. Missing listings still go to B1 for shortage reporting. Other lookup failures stop the import. The receipt distinguishes the import result from the latest cart. B1 identifies lines by product and does not bind an immutable shop ID to a recommendation. Identical display fields or a change during import cannot be ruled out by this client. An atomic merchant precondition would require a separately approved B1 extension.

## Verification and definition of done

| Check | Writer evidence |
| --- | --- |
| Approved requirements and acceptance criteria | Unverified pending independent gates and owner acceptance |
| Scope and preservation | Pass for the mobile, test and task record manifest. Unrelated fingerprints and index checked separately |
| Architecture, API and compatibility | Pass for writer checks against B1. Independent findings belong to the snapshot handoff |
| Regression coverage added | Pass for 42 Planner checks covering input, lifecycle, contract, cart, conflicts, identity and contrast |
| Existing tests | Pass for the full mobile suite, 182 total including 23 Calendar and 27 checkout recovery tests. R3 baseline 173, published baseline 140 |
| Django checks | Pass for system check and all 26 tracked celebration API tests under isolated test settings |
| Migration drift and PostgreSQL | Carried forward from R3 for the unchanged B1 backend. Pass for dry-run drift, in-memory SQLite (277 passes, 91 documented skips) and isolated PostgreSQL (368 passes, no skips). No schema changes |
| TypeScript | Pass for production entry and captured source |
| Language, theme, icons and fallbacks | Pass for 1,225 keys per locale, named placeholders, 70 token contrast pairs, vector controls and retained fallbacks. Native-speaker review unverified |
| Independent QA | Unverified here. See the separately bound disposition |
| Independent security and risk | Unverified here. See the separately bound disposition |
| Independent code review and resolutions | Unverified here. See the separately bound disposition |
| Physical devices | Unverified. iOS simulator captures and synthetic interactions are recorded separately. Android bundle export passed. Android runtime, VoiceOver and TalkBack need direct testing |
| Documentation and evidence | Pass for scope and limitations. Private captures and QA adapters excluded from Git |
| Dependencies, lockfiles and unrelated changes | Pass for the unchanged lock, exact AsyncStorage 2.2.0 and scoped diff |
| Secrets, customer data and local artifacts | Pass for scoped writer inspection. Only synthetic examples in regression tests |
| Snapshot and evidence binding at final approval | Unverified pending the separate Product Owner gate |

Commands and exit codes are in the private verification record. The regression suite uses the production entry. Native QA uses the same Planner code with a test-only entry, synthetic token storage and an isolated in-memory Django test client. The Board B adapter supplies deterministic recommendation lines. B1 performs actual plan and cart mutations on disposable rows. No live providers are exercised.

## Rollout

Rollout is separate. Verify backups and recovery, apply festivals migration 0007 under explicit authorization, remove incompatible writers and verify the B1 projection and locking before enabling B2B. Roll back mobile controls while retaining the schema and legacy evidence protections. Do not reverse the migration after new evidence has been recorded. Final publication and deployment each require separate authorization.

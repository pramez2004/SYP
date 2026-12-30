# CB-FE-006 B3B · Planner transaction integrity and recovery

## Assignment and boundary

The Product Owner accepted the B3A assessment and authorized decisions A–G, coordinated writer retirement, regression work, isolated native verification and independent reviews. High-risk workflow. Technical Lead /root owns integration on main at `a7fd4f4dbd4f5e4e8f9e70a8e8761ec6b928a7c9`, tree `0ab8b32f9288aaeb999a63435c6cae231b0a3c60`. Accepted R4c is `ea4923353f1f9e8600a0a7562a9e1ba7e6673a3a221fe775d5eb2870563e1f2e`. B1 readiness, B2B navigation and CB-FE-005 purchase recovery remain in force.

The sole shared writer integrates backend, mobile, tests and this record. Backend and Mobile Engineering prepared isolated contributions. DevOps prepared disposable verification. The ten unrelated qualification and CB-INT changes are excluded. See the thread and owner-only `~/Library/Application Support/ChaadBaad/CB-FE-006-B3B/` for `slot.log`, `before`, `paths.txt`, `capture/`, CB-SNAPSHOT-v1 `digest` and live dispositions. All changed files including this record belong to the snapshot. Only external evidence is outside it. No authority for staging, publication, shared migrations, development services, provider calls or rollout.

## Decisions and acceptance

| Decision | Behavior and acceptance test |
| --- | --- |
| A · Merchant | Rebuild every saved target from authoritative records. A shop transfer or owner change invalidates the whole review, even at identical labels, with no shortage or in a mixed package. Show a public seller code to distinguish namesakes. Readiness stays customer-controlled. |
| B · Cart | Compare the complete locked revision. Reject a stale quantity, removal, clear or consumed Cart. Top up only and rotate generation exactly once on a positive delta. |
| C · Recovery | Read the existing per-user checkout journal before review and again before dispatch. Pending or unreadable state blocks adding and offers Cart for status. Leave preparation and the original checkout, wallet and retry logic intact. |
| D · Stop tracking | Require the confirmed version under the owned row lock. A newer save wins. Refresh and inspect it, retain local edits through conflict handling and ask again. A missing plan is unavailable. Preserve independent records. |
| E · Restocking | Authorize per-line coverage ceilings. Lower stock permits a smaller positive import. A positive review collapsing to no addition requires a new review. Replaying a completed zero after replenishment cannot add units. |
| F · Creation | Serialize taps in the current screen. Retain the draft and reconcile the owned list after an ambiguous save. Open an existing match or explicitly choose a separate custom or ritual plan after rechecking matches. Preserve festival association behavior. Durable receipts deferred. |
| G · Eligibility | Require an available product, active verified shop and active seller account with seller role, different from the buyer. Hide nonpublic names and administrative reasons. No shared eligibility change. |

## Contract and transaction

Let D denote `/api/festivals/tracked/{id}/`. Existing private reads, creation and versioned PATCH remain. Historical recommendations are desired items, never proof of an earlier seller. Previously `POST D/add-package-to-cart/` accepted a version or legacy overrides and `DELETE D` was unconditional. Both now fail closed with 428 for owners, even with extra fields. The slash after D in the descriptions below denotes joining path segments.

1. GET `/api/orders/cart/` initializes an absent CartState, including historical Carts. POST `D/package-review/` with exactly `readiness_version` (positive integer or bounded decimal string) and the complete `cart_revision`. A 200 response contains `tracked_celebration_id`, both preconditions, `expires_at`, `review_proof` and aggregate `lines`. Each line contains product ID, requested, previous, covered and maximum added quantities and eligibility. Eligible products also show names, shop ID, name, city and a seller reference. An eligible item may have no stock.
2. After explicit confirmation POST `D/import-reviewed-package/` with those two preconditions and `review_proof`. Never accept item or seller overrides. A 200 receipt includes plan ID, counts, requested, added and shortfall totals, lines with reasons, skipped items and Cart. Outcomes are `full`, `partial`, `none_added` or `already_sufficient`. Coverage is the lesser of target and eligible stock. Addition is the positive difference above the current quantity. Estimates use saved prices. Review reserves neither stock nor price.
3. DELETE `D/stop-tracking/?readiness_version=N` with no body or other query fields. Return 204 only after matching the locked version. Repetition returns 404.

Use authenticated active owners and buyer permission for both package operations. Preserve authentication failures, 403 for forbidden users, identical foreign and absent 404, private no-store responses, 400 `invalid_request` for malformed fields, 428 `review_required` or `readiness_version_required` for missing preconditions and 409 `readiness_version_changed`, `cart_changed`, `merchant_changed`, `offer_changed`, `quantity_changed`, `review_expired` or `review_invalid`. Refresh on conflict. Never retry a mutation on timeout. Discard the old review, reconcile Cart and plan and obtain a new action. A failed read offers Retry. A missing write route alone cannot prove deletion.

Under one atomic block, read the owned plan to mask foreign plans and identify provisional targets, parse, lock existing CartState, lock the sorted union of Cart and target products, then their ordered shops and relevant active seller rows (no-key update). Lock the owned plan last and recheck the version and ordered normalized targets. This lets a seller who also shops edit their plan while another import waits on products. Re-read Cart rows and recompute the complete CB-FE-005 revision. Authorize before the first line write. Keep serialization inside the transaction for rollback. Ordinary Cart and checkout follow the same Cart-first product and shop order. No second product pass after locking shops. Catalog operations without a Cart serialize on the affected rows. Conditional deletion needs only the plan. Cart before plan also avoids the B3A account cascade inversion. This is not an exhaustive proof against every administrative interleaving.

Django signs keyed commitments to customer, plan, version, revision, targets, authoritative shop and owner, public offer details and ordered coverage for five minutes. Check expiry after lock waits. The short display code is informational. Full identities govern acceptance. Neither the signing key nor owner IDs belong in the app. Never record proofs. No durable single-use guarantee. A rejected or unobserved request might still succeed inside its original bounds if the conditions return before expiry. A committed positive import retires the revision. A completed zero cannot authorize a higher ceiling.

## Compatibility and remaining work

Require the existing published schema including festivals 0007 and the CB-FE-005 Cart and checkout migrations. No schema or historical migration change. Before a separately approved activation, verify schema history and common server signing configuration and clocks. Fence legacy writers across all instances, drain old backends, verify new routes and rejections, then enable only clients supporting all three protected routes and the new review fields. Earlier clients lose import and deletion. New clients on old servers fail closed. No feature activation here. During rollback keep both affected operations disabled until compatible writers are restored. An old backend alone would reopen the defects.

The journal is device-local. A missing checkout status is ambiguous, while a committed checkout consumes the original revision. A pending wallet may belong to an existing committed purchase. There is no general server reservation for an in-flight local intent. Keep existing Check, confirmed Discard and wallet recovery. Ordinary catalog, Cart and checkout eligibility can still allow active shops of suspended sellers. Review them together under separate authorization, preserving prior orders, payments, refunds and recovery.

For durable creation or import replay protection, separately approve owner-scoped request IDs, unique per operation, canonical request fingerprint, atomic result or tombstone storage, retention and a status lookup. Same key and terms return the original result including zero. Conflicting terms fail. Persist the key through response loss. Distinct keys permit separate celebrations. Independent devices can still create distinct plans without shared intent. No title or date uniqueness, historical merging or automatic replay.

## Verification and handoff

For the exact inventory, commands, source correspondence, status and counts see the external verification manifest, native gallery and review ledger. The definition of done below binds each row to that evidence. Review and approval rows live there so a disposition does not change its own snapshot.

| Check | Evidence |
| --- | --- |
| Scope, accepted behavior, API and regression changes | Decisions above, B3A case ledger, capture and independent architecture, backend, database and mobile reviews |
| Existing tests, Django checks, migrations and PostgreSQL | Isolated `run.sh sqlite` and `run.sh postgres` with published migrations on disposable data only. Old success cases now traverse protected routes. Separate cases assert rejection of legacy writers. |
| TypeScript, locales, themes, dependency pin and Android | `mobile-gates.sh`, production export, UI, accessibility and localization reviews. Preserve device fallbacks. |
| Native verification | Synthetic iOS simulator with real screens, isolated API bridge and controlled faults. Physical hardware, Android runtime and screen-reader speech remain outside this verification. |
| Documentation, secrets, unrelated changes and review identity | Preservation hashes, source and snapshot checks, manifest, independent QA Pass, Security Clear and Code Review Approve required before acceptance |
| Approval | Technical Lead hands the verified candidate to Product Owner for a separate acceptance decision. Reverify snapshot and evidence before approval. Commit, push and release each require separate authority. |

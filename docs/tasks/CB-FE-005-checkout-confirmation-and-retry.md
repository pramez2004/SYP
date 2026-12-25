# CB-FE-005 · Checkout confirmation and retry consistency

High-risk Cart correction authorized on 24 December 2026. The assignment covers mobile checkout, recovery, EN/NE copy and tests. The Technical Lead coordinated specialists and held the sole Mobile Engineer write slot. The baseline is `main` at `c1989c09a690570769d61aeea336212798019b26` with ten unrelated working-tree paths. The private handoff records their byte identities and the slot acquisition and release. No prior implementation was present. [Audit finding 01 and section 17](CB-UX-003-comprehensive-ui-ux-audit.md)

## Design and contract

The architecture, backend, QA and security specialists assessed the journal and server contract before coding. The designer and accessibility reviewer guided the reading order, controls and announcements. Mocked baseline confirmation replayed the prior pickup and COD payload after the customer changed fulfillment, contact, note and payment. After remount, checkout instead accepted newly inferred form values under the persisted identity.

Cart opens a scrollable review of normalized contact, fulfillment, address or pickup shops, payment, note when present, and total. One session-scoped snapshot backs both review and submission. The pending view shows those original terms when it holds the matching snapshot. In-session retry uses its original key, revision and payload while the cart revision matches. A restored journal supplies identity and supports Check and confirmed Discard. Draft details do not supply missing original terms.

The app serializes checkout, Check and Discard. Server results distinguish an order from payment setup, pending payment, verified settlement and uncertainty. A status miss or ambiguous response leaves the attempt open. Discard may discover an existing order and preserves it. Journal persistence precedes the purchase request. Journal resolution must complete before editing can resume, and completed writes reconcile with the current account even after focus changes. Checkout recovery continues to persist only intent identity and wallet checkout keys.

Previous wallet purchases retain their status checks and payment controls while the current attempt is pending. Checking an earlier purchase leaves the current intent open. Independent review identified this compatibility gap in R2 and verified its correction in R3. R4 separately shows a current order confirmed by the server when local journal resolution fails, so the customer can view the order while checkout and wallet continuation for that order remain held. Regression coverage includes a committed order under an alternate winning key and access to an earlier wallet while the journal is unresolved.

No backend contract change was required. The server locks the cart when resolving competing checkout and abandonment requests. A successful abandonment tombstone fences the intent. An authoritative same-key or alternate winning order reconciles the intent and preserves wallet recovery. Checkout requests use the established account and session guards.

## Candidate inventory

- `mobile/src/screens/CartScreen.tsx`
- `mobile/src/utils/checkoutRecovery.ts`
- `mobile/src/i18n/en.ts`
- `mobile/src/i18n/ne.ts`
- `mobile/tests/checkoutRecovery.test.cjs`
- This task record

The private handoff binds the capture, exact inventory, baseline and candidate verification, offline gallery, review dispositions and evidence identities. All tests and visual fixtures use synthetic values and mocked requests. The accepted Calendar files and data are outside this inventory. Publication and release require separate authorization.

## Acceptance checks

| Check | Evidence required |
| --- | --- |
| Scoped requirements, unrelated work and Calendar preserved | Verified path inventory and byte comparison |
| Architecture, API contracts and compatibility | Pre-code analysis and candidate review |
| Added and existing mobile regressions | Baseline failures and passing candidate TAP |
| Django, migrations and PostgreSQL | Backend production scope absent. Contract inspected against pinned source |
| TypeScript, EN/NE parity, themes, vector icons and dependency pin | Isolated verification and native gallery limits |
| Independent QA, security and code review | Dispositions tied to the same captured candidate |
| Device verification | Simulator runtime, interactions and limits recorded in private handoff |
| Documentation, secrets and local artifacts | Scoped diff and private evidence review |
| Owner acceptance | Pending owner review of the candidate and evidence manifest |

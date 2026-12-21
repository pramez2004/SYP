# CB-FE-003 — Delivery Workflow Improvements

Product Owner assigned development on `main` at `64d724626350ad672fb5b62dfc0a3418e599426a`. The Technical Lead routed this as high-risk because it touches rider identity and location eligibility, PIN entry, and COD handoff. The Mobile Engineer owns implementation. Independent QA, Security, and Code Review precede Product Owner acceptance. This assignment covers development with synthetic data and isolated tests. Commit, push, live integrations, historical recovery, and infrastructure qualification are outside the assignment.

## Design and regression plan

- An available rider on the Deliveries tab sees a new assignment, including when the queue was empty. Returning to the tab or foreground reloads the rider's profile and list. Poll the existing list every 30 seconds while available or assigned active work, or every 120 seconds when unavailable and idle so another session's assignment can still appear. Temporary failures back off up to 120 seconds. Initial and manual load failures retry the profile and list after 30, 60, and then 120 seconds for temporary errors. Pause in background, on blur, or on account exit. GPS eligibility checks take priority over idle requests. PIN handoff also cancels and pauses idle refresh. Manual and post-action reloads supersede stale results.
- Normalize ASCII and Devanagari digits at input, preserve leading zeroes, and require four ASCII digits at submission. Exercise partial, mixed and Nepali PIN input, cooldown, duplicate sends, and COD collection.
- Use the same progress component for Orders and Tracking. Placed, confirmed, and packed describe seller preparation. The saved assignment and pickup timestamps provide evidence for rider milestones. Rider pickup atomically writes the timestamp and transitions to out for delivery. Shop handoff uses ready-for-pickup and pickup-completed labels, including legacy shop pickup records that had an out-for-delivery status. Historical records may lack rider timestamps and display only supported milestones. Status filters continue to use server states.
- Use wrapping localized progress labels, theme text colors with readable contrast, and a spoken status per milestone. Native verification covers actual paste, VoiceOver and TalkBack, long Nepali text in all five themes, and app background and focus behavior.

## Architecture and defensive check

The scoped design reuses existing APIs, fields, request cancellation, focus and foreground guards, and GPS eligibility checks. The rider list enforces an active delivery role and assignment ownership and omits the PIN. Customer tracking exposes the PIN and location only under the existing server scope. A successful list replaces stale assignments, transient idle failures back off, and an access error clears the list and stops polling. PIN normalization stays local to the handoff field. The server still validates the proof, enforces attempt limits and assignment ownership, and settles COD in the existing completion transaction. Tracking progress consumes existing responses and creates no event. The design needs no migration, dependency, or contract change.

## Write slot and snapshot

The Technical Lead assigned the available slot to Mobile Engineer `/root` in this task thread before editing. Permitted writes were the rider and customer delivery screens, their shared order cards, related EN/NE labels, focused mobile tests, and this task record. The implementation manifest is listed below. Existing qualification-script edits, the capacity probe, and the CB-INT-002C task records remain outside the manifest. The captured digest, slot release to independent QA, and subsequent review evidence are recorded in the task thread and isolated evidence, outside this record's hash.

- `docs/tasks/CB-FE-003-delivery-workflow.md`
- `mobile/src/components/orders/OrderCards.tsx`
- `mobile/src/i18n/en.ts`
- `mobile/src/i18n/ne.ts`
- `mobile/src/screens/OrderTrackingScreen.tsx`
- `mobile/src/screens/OrdersScreen.tsx`
- `mobile/src/screens/RiderDashboardScreen.tsx`
- `mobile/tests/fulfillment.test.cjs`
- `mobile/tests/riderTracking.test.cjs`

## Review rounds

R1 found temporary full-load failures could halt active refresh, four themes needed higher-contrast completed text, a stale unavailable profile could miss a cross-session assignment, and legacy pickup records could show an out-for-delivery badge. Security cleared R1 and identified a feedback race between idle polling and PIN handoff. The Mobile Engineer reacquired the write slot after the R1 reviewers completed verification and corrected those findings for R2. R2 confirmed those corrections but reproduced a temporary profile failure masking a concurrent assignment denial. The R3 full load evaluates both outcomes and prioritizes the denial. Both completion orders have a regression check. R1 and R2 dispositions and evidence identify their superseded snapshots only.

## Definition of done

This is the writer's record at capture. Command results, native verification, review dispositions, and evidence identities update the checklist through the handoff in the task thread.

| Check | Status and evidence at capture |
| --- | --- |
| Approved requirements and acceptance criteria satisfied | Unverified pending independent and native verification. |
| Diff stays in scope and preserves unrelated work | Pass by baseline and path inspection. |
| Architecture, API contracts, and compatibility maintained or changed with approval | Pass by design and diff inspection. |
| Relevant regression tests added where needed | Pass. Lifecycle, reassignment, backoff, request contention, PIN, and progress checks are included. |
| Existing relevant automated tests pass | Unverified until isolated snapshot execution. |
| Django system check passes where applicable | Unverified until isolated snapshot execution. |
| Migration drift, history, application, and PostgreSQL behavior verified as applicable | Not applicable. Mobile-only source changes reuse the existing backend contract. |
| TypeScript compilation passes where applicable | Unverified until isolated snapshot execution. |
| EN/NE parity, theme tokens, vector icons, and device fallbacks preserved where applicable | Unverified pending snapshot checks and native rendering. |
| Independent QA recorded Pass on the verified capture with identified evidence where required | Unverified pending QA. |
| Independent security review recorded Clear on the verified capture with identified evidence where required and no open Critical or High release risks | Unverified pending Security. |
| Independent Code Reviewer recorded Approve on the verified capture with identified evidence and findings are resolved | Unverified pending Code Review. |
| Physical-device verification recorded where necessary | Unverified pending an isolated native runtime. |
| Documentation and evidence reflect actual behavior | Pass for the captured implementation. Test and review outcomes are recorded separately. |
| No unauthorized dependency, lockfile, or unrelated changes | Pass by manifest inspection. |
| No tracked secrets, private data, or local artifacts in the diff | Pass by diff inspection and ignore checks. |
| Working-tree snapshot and required evidence identities re-verified before final Product Owner approval, with approval binding both | Unverified pending independent evidence and acceptance. |

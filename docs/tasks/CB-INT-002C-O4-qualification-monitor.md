# CB-INT-002C-O4 — Qualification monitor correction

2026-12-13 · High risk · R1 · Technical Lead and DevOps writer `/root`. The owner assigned offline correction, regressions, quarantine disposition and independent review. **Operational qualification remains blocked.** No Docker calls, historical access, cleanup, runtime retry, publication or cutover. No changes to the accepted [O3 recovery implementation](CB-INT-002C-O3-linux-recovery.md). Reuse its architecture, bounded capacity evidence and six offline checks within their original limits. Hosted run 49115623712 passed four gates per supplied Technical Lead verification.

Main `64f42ebefaca603295466c7a497de73257b85eb5`. Available slot acquired at 13:34:24 UTC for this record, [monitor.py](../../scripts/qualification/monitor.py), [test_monitor.py](../../scripts/qualification/test_monitor.py) and excluded private evidence E at `.vscode/evidence/CB-INT-002C-O4-R1/`. Three new 100644 files. Preserved untracked O record SHA-256 `4e60e80c15cf25fdc7b25135e6ce55fdc0fa18c5ca04b853fde46acbcd26e860`. Thread and E hold CB-SNAPSHOT-v1, slot release, dispositions and evidence binding. Before implementation, identified threats from substituted actors, partial batches, forced exits, interrupted collection and residual resources. Planned positive and negative checks for each.

## What failed

Verified the retained O3-R2 acceptance, evidence manifest and safeguard hashes. Replayed the sealed nine-field stream (custody.jsonl SHA-256 `e62cb570c0a64e28983c2656a271d51cdba0cc9620174e1f382e12573e9fe45a`) against all recorded plans. Each operation's observed rows exactly matched the next contiguous events. Five disposable runs, one create, one start, fifteen execs, one volume creation and one stop account for 102 events across 24 operations. All 14 recorded comparisons agreed. Replay checks recorded plans and their observations. It cannot establish independent intent or continuous custody.

Events 97–102 show kill with signal 2, none disconnect, data and socket unmounts, stop, then die with code 0. R2 validated only die before stop and waited for stop plus a fixed delay. Its failed validation left six events unconsumed, explaining the later idle refusal. The separate subscriber closure guard required pre-close health, no fault and return code −15. Its closed row proves 102 received and persisted and that the wait returned. Neither that row nor linux.jsonl identifies which predicate failed. The subscriber status cannot be inferred from the fixture's zero exit. Keep this cause unresolved and the run failed.

## Reuse contract

- Create one Monitor per newly admitted interval with the attested null network ID and **all** protected full IDs, names and volume names. Keep R2 admission, inventory comparisons, private redacted collector, subscriber checks, sampling and intent recording. Call idle before commands and checkpoints, then finish with the trusted plan, append-only events, liveness check and synchronized flush-and-fsync writer. Require independent command exit and identity checks. Never resume after a refusal.
- For a commanded stop require one observed leading kill (2 or 15), exactly the corresponding detachments before both terminal events, and a single stop and die in either order with exit string 0. This tightens R2's optional kill to detect a lost signal event. Wait for both within the bounded collection window. Require independent stopped inspection, no OOM or restart and clean control proof before proceeding.
- Always call close in a finally block with the subscriber, reader, sampler, flags, events, durable acknowledgments and explicit final inventory result. Default that result to false in the caller until all original and protected fields match. Keep the primary error alongside any closure error. Only the subscriber receives the termination request. The writer must persist the before/after liveness, fault and intent flags, actual wait and return status, errors, joins, counts, cursor, outstanding identities and predicate results before any verdict. A failed write, missing record, timeout, late event, incomplete cleanup or unproven inventory blocks success. The module neither launches a runner nor authorizes removals.

## Quarantine decision

Retain all four, excluded from reuse, attachment, start, modification and deletion. These are last recorded observations only. E/replay.log binds the full ID and exact names to the sealed events. Project `cbhist-24535726f65efb970d4d9ec5` supplies the prefix below.

| Item | Evidence and disposition |
| --- | --- |
| Container `-restore-db-1` | Full ID in event 10 and 97–102. Exited 0, no recorded OOM or restart per R2 follow-up. Preserve stopped for investigation. |
| Volume `_historical-data` | Unmounted at 99. Preserve synthetic cluster. No post-stop clean-control proof or recovery authority. |
| Volume `_historical-socket` | Unmounted at 100. Isolate with fixture. No socket reuse. |
| Volume `_historical-media-85f37c13` | Created at 57, last unmounted at 85. Preserve paired media without mounting or copying. |

Before another exercise obtain separate owner authority and independent review of the integrated runner. Reconcile current daemon, supervisors, storage, both originals and seven volumes plus all quarantined identities and metadata under a fresh monitored boundary. Resolve any discrepancy or use a separately approved isolated boundary. Never silently extend the old allowlist. Any future disposal requires separate itemized approval, evidence retention, fresh identity, ownership and attachment checks, and verified final inventory. Use new synthetic identities, maintain capacity telemetry and all O3 custody guards, prove subscriber closure and exact cleanup of authorized successful resources only. Preserve failed work. Linux branches, iOS, witness, backups, callbacks and operational timing remain open.

## Verification and handoff

| Definition of done | Result at capture |
| --- | --- |
| Scoped requirements, unchanged architecture, contracts and unrelated work | Pass for offline correction and evidence only. No change to the private R2 runner. |
| New and relevant automated checks | Pass on Python 3.14.3 standard library. `python3 -I -B scripts/qualification/test_monitor.py` exit 0, 23 tests. `python3 -I -B "$E/replay.py" .` exit 0, 102 events. No repeat capacity or unchanged recovery execution. |
| Django checks, migrations, PostgreSQL, TypeScript, localization, themes, icons, device fallbacks and physical device | Not applicable to this offline monitor. No live subscriber or runtime qualification claimed. |
| Documentation, confidentiality, dependencies and scope | Pass. Synthetic identifiers only. No application, dependency or lock changes. |
| Independent QA, Security and Code Review | Unverified at capture. Require Pass, Clear and Approve in sequence after release. |
| Final snapshot and evidence verification and owner approval | Unverified at capture. Technical Lead to recheck and return to owner. No release authority. |

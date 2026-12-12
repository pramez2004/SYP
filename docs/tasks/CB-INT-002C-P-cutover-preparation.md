# CB-INT-002C-P — Cutover preparation

2026-12-12 · High risk · Technical Lead and sole DevOps/documentation writer `/root`. Clean `main` at `78035fbc5cba4a412c0c78da82a1743eb07998a3`. No unrelated changes. The owner assigned preparation and synthetic verification only. No original access or mutation, shutdown of existing services, historical backup, provider contact, hold resolution, retirement, commit or push.

## Specification and decisions

Prepare a separate UTF8 Linux libc en_US.UTF-8 PostgreSQL 19 restore path with no automatic migration or startup. Preserve the default C install. Define the writer fence, coordinated backup, verification, rollback and hold responsibilities in the [runbook](../engineering/historical-data-cutover.md). The native Architect and Security Engineer each approved preparation before implementation. Require independent socket custody and deny runtime access from bootstrap. The shared UID remains a critical cutover blocker. The conditional offline design requires proof and owner approval. No operational authority carries forward from the rehearsal.

Proposed → designing → approved for development under the assignment → in development → ready for independent QA. Planned regressions covered isolated fresh storage, locale, restore failure, credentials, early and repeated migration, collision refusal, runtime denial and ledger grants. No application or schema changes.

## Write slot and handoff

The coordinator acquired the available slot at 10:38:14 Nepal time. Deliverables are this record, the runbook and the following four files under `deploy/historical/`.

- [Standalone Compose](../../deploy/historical/restore.compose.yml) and [one-use initializer](../../deploy/historical/init.sh)
- [Restore and ACL bootstrap](../../deploy/historical/restore.sh) and [forward gate](../../deploy/historical/migrate.py)

Excluded local evidence is `.vscode/evidence/CB-INT-002C-P/`. Its slot, capture, release and review records plus the task thread identify exact times, CB-SNAPSHOT-v1 digest, evidence hashes, findings, gate status and approvals outside the deliverable hash. Release before QA. Require QA Pass, Security Clear, Code Review Approve and final Product Owner approval in order.

## Verification and completion checklist

| Check | Status and evidence |
| --- | --- |
| Requirements, scope and preserved work | Pass for preparation. Git preflight and diff checks. No live readiness claim. |
| Architecture, API contracts and compatibility | Pass for preparation. Separate DB-only service. Development Compose byte-identical to baseline. |
| Regressions and existing checks | Pass for scoped synthetic checks below. Unchanged application suites covered by predecessor evidence. |
| Django system check and migration drift | Pass on unchanged backend via CB-INT-002C-R. No new models or migrations. |
| Migration history, application and PostgreSQL | Pass for synthetic 47 → 56, no pending nodes. Final identity precheck tested offline separately as described below. |
| TypeScript, EN/NE UI, themes, icons and device fallbacks | Not applicable to infrastructure. Mobile unchanged. |
| Independent QA, Security and Code Review | Unverified at capture. See external dispositions for the reviewed version. No release while operational risks remain. |
| Physical device | Not applicable to preparation. Matched client verification before reopening. |
| Documentation, evidence and confidentiality | Pass for scoped review. No real records or secrets in the delta. |
| Dependencies, lockfiles and unrelated changes | Pass. No changes. |
| Snapshot and evidence recheck for owner acceptance | Unverified at capture. Coordinator must recheck after reviews and before owner approval. |

- Verified CB-INT-002C-R resume snapshot `92412fa0c1ca5dad1e51660e780c2bdfce1e1bfa4ff737f0addd2ce5d914c2a1`, eight captured records and 17 supporting hashes against the pinned baseline. Reuse historical semantics, bilingual functionality, grants and holds only within that rehearsal.
- `python3 -I -B -u .vscode/evidence/CB-INT-002C-P/synthetic.py` using cached ARM64 PostgreSQL 19.0 and Python 3.12.16, Django 5.2.19. First attempt exited 1 before startup on Compose's explicit no-new-privileges spelling. Exact scratch cleanup verified. Corrected assertion accepted both equivalent enabled forms. Exit 0 on two fresh network-disabled projects. Verified 139 image files and 20 lock versions. See `docker.log` and reconstructed runner `tested-synthetic.py`. Matched all staged digests before and after. Confirmed UTF8, both 2.41 versions, Nepali round trip, failed archive, overwrite, repeated initialization, wrong credential, premature migration, wrong cluster, four individual collision refusals at 47 and repeated apply denial. Clean plan applied nine. Ledger ACLs and runtime denial passed. Zero labeled resources left.
- Then added a read-only system-ID check ahead of the tested restore body. Docker rerun declined. `python3 -I -B .vscode/evidence/CB-INT-002C-P/offline.py` exited 0 on 13 synthetic shell cases including identity failures, no mutating call on refusal, exact binary stream delivery and SHA-256 correspondence of the remaining body. That initial evidence gap was closed before owner acceptance. The authorized synthetic follow-up `python3 -I -B -u .vscode/evidence/CB-INT-002C-P/closure/identity.py` exited 0. The wrong ID was refused before database or role creation. Matching identity with the same inputs restored the row and protected ledger. Zero project resources remained. Supplemental QA Pass and Security Clear apply to the unchanged preparation snapshot. Closure manifest SHA-256 `062b4717468f19176ed00f545da8608ce7a489615f414bbfe1eeeb898d3037cf`. CB-INT-002C-Q reconciled this note against that accepted evidence.
- `sh -n` on both shell files, Compose configuration rendering, Python parse, relative links, whitespace, Git ignore and diff checks are recorded separately. Final coordinated recovery, persistent attachment, both hold appointments, secure legacy fallback and authority for any privileged or authentication work remain owner gates.

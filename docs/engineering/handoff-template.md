# Specialist handoff template

Copy the sections below into the [task record](../tasks/README.md) or link the handoff from it. Use repository-relative paths and redact sensitive data from evidence.

| Field | Entry |
| --- | --- |
| Task ID and title | |
| Review-round label and superseded evidence, if any | |
| Assigned role and workflow level | |
| Scope, permitted writes, and exclusions | |
| Branch and baseline commit | |
| Working-tree state and exact in-scope path manifest, including untracked paths | |
| Snapshot version and digest, capture reference or reproduction details, and evidence exclusions | |
| Verified capture and before/after working-tree checks, including observed drift | |
| Requirements and acceptance criteria | |
| Architecture decisions and ADR references | |
| Files inspected or modified | |
| Implementation or review summary | |
| Unverified assumptions | |
| Remaining risks | |
| Acceptance status and recommended next role | |
| Outstanding approval requirements and recorded decisions | |

## Write slot

Use this record in the task record or task thread. The primary Codex coordinator maintains it for native delegated sessions. The Technical Lead and Product Owner coordinate ownership across manually opened sessions. Record acquisition before writing and release before a review or writer handoff. [Shared write slot](development-workflow.md#shared-write-slot)

| Field | Entry |
| --- | --- |
| Task ID and assigned role | |
| Owning session or agent identifier | |
| Authorized write paths | |
| Baseline commit and snapshot reference | |
| Slot status (`Available` or `Held`) | |
| Acquisition and release events, with times | |
| Handoff recipient | |

## Verification

| Check and environment | Exact command or manual scenario | Exit code and count | Status and observed result |
| --- | --- | --- | --- |
| | | | |

For executable checks, record how test source correspondence to the capture was verified and the dependencies and generated artifacts used. For each required disposition, use one row per supporting artifact in the evidence manifest below. Record its SHA-256 digest or independently verifiable immutable revision and the verification result. [Review evidence rules](development-workflow.md#identify-and-verify-review-evidence)

| Reviewer and role | Disposition | Implementation snapshot version and digest | Evidence location | Evidence digest or immutable revision | Verification result |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

Bind final Product Owner approval to the snapshot and these verified entries or the verified identity of the exact manifest revision. Record the evidence verification results before final approval, authorized commit, and authorized push. Keep the evidence manifest and live approval records outside the implementation hash. Record any sensitive-operation authorization with the action, environment, permitted scope, and applicable rollback or recovery plan. [Authorization rules](security-standards.md#sensitive-operation-authorization)

## Review findings

| Severity | Evidence location | Impact | Resolution or recommended action | Reviewer disposition |
| --- | --- | --- | --- | --- |
| | | | | |

Attach the [definition of done](definition-of-done.md) entries and the next valid task state. Use [testing standards](testing-standards.md) for check status labels and the [workflow](development-workflow.md#task-states-and-ownership) for review dispositions.

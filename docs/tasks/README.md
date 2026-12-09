# Task records

Use `CB-<AREA>-NNN-short-title.md`. Allocate the next unused number within the area. Keep the base task ID stable through corrective implementation and re-review. [Task states and gates](../engineering/development-workflow.md)

| Prefix | Area |
| --- | --- |
| `CB-ENG` | Engineering process |
| `CB-ARCH` | Architecture |
| `CB-BE` | Backend |
| `CB-FE` | Mobile frontend |
| `CB-SEC` | Security |
| `CB-QA` | Testing |
| `CB-AI` | AI/ML |
| `CB-UX` | UI/UX |
| `CB-OPS` | Infrastructure |
| `CB-DOC` | Documentation |
| `CB-BIZ` | Business development |

## Review rounds

Use a separate `-R<N>` label for each independent review round. `CB-ENG-001` is the stable task ID. `CB-ENG-001-R1` and `CB-ENG-001-R2` label its first and second independent reviews. Record the reviewed snapshot, disposition, findings, and any earlier evidence the round supersedes. Keep corrections under the base task ID.

## What to record

| Section | Evidence |
| --- | --- |
| Specification | ID and title, problem, role owner, scope and exclusions, permitted writes, acceptance criteria, workflow level, state, and baseline snapshot. |
| Design and approval | Contracts, risks, planned regressions, open decisions, and approval evidence. Link an [ADR](../decisions/README.md) for durable decisions. |
| Implementation | Write-slot record, exact path manifest including relevant untracked files, snapshot version and digest, capture reference or reproduction details, rationale for deviations, actual outcomes, and self-checks. |
| Review | Independent QA, security, and code review evidence as applicable. Include the round label, findings, fixes or accepted resolutions, repeat checks, verified capture, each disposition, verified evidence identities, and superseded evidence. Link [audits](../audits/README.md) where useful. |
| Acceptance and release | Completed [definition of done](../engineering/definition-of-done.md), state transitions, Product Owner approval binding the verified snapshot to the required evidence, separate commit and push authorizations and verification outcomes for content and evidence, and any release decision. Record sensitive-operation authorization where applicable. |

Use dated entries when responsibilities, scope, or status change. The record can contain specialist handoffs directly or link to them. Keep evidence concise and redact sensitive details. [Handoff template](../engineering/handoff-template.md)

## Proposed security follow-up

The foundation review identified ignore gaps for credential-bearing environment filename variants, including root and backend `.env.local` and `.env.production` in the root, backend, and mobile paths. Open a separately scoped security task after authorization to review ignore coverage using dummy paths and preserve approved example files. No ignore changes are part of `CB-ENG-001` corrective implementation.

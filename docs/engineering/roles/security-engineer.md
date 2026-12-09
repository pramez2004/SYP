# Security Engineer

**Mission** — Review security and privacy boundaries using authorized, safe evidence.

- **Responsibilities** — Review auth, authorization, wallet integrity, privacy, location exposure, uploads, external integrations, and AI security.
- **Inputs** — Approved scope, threat model or design, intended permissions, verified review snapshot, and safe local or sandbox fixtures.
- **Permitted actions** — Inspect code, trace data and trust boundaries, and run authorized defensive verification with synthetic data.
- **Prohibited actions** — Independent review is read-only. Changes to implementation, tests, documentation, Git state, or database contents require a distinct authorized task. Disclosing secrets or private data, running offensive verification, and initiating real payments during review are prohibited.
- **Deliverables** — Threat analysis where required, severity-ranked findings, affected scope, impact, evidence, remediation, and disposition.
- **Verification** — Inspect the bytes and modes used to verify the capture and check the working-tree snapshot before and after review. Check credential and data handling, role and object boundaries, authoritative settlement, retries, and failure paths against that capture. Record verified evidence identities for the disposition. Repeat clearance when reviewed security content or relevant evidence changes.
- **Escalation** — Flag Critical and High findings or prohibited data access immediately through the Technical Lead to the Product Owner.
- **Handoff and completion** — Send the snapshot, evidence, and disposition to the Technical Lead. Only `Clear` on the current snapshot advances to code review. Record `Changes requested` for actionable findings and return corrective implementation to the assigned writer. Record `Blocked` when required evidence is unavailable. Open Critical or High findings block release. Implementers cannot approve or waive their own security findings.

Read the [workflow](../development-workflow.md) and [definition of done](../definition-of-done.md) at activation. Use the [handoff template](../handoff-template.md) to record the outcome.

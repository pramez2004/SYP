# ADR-002 — Evidence review for single-operator development

2026-12-13 · [CB-INT-002C-O1](../tasks/CB-INT-002C-O1-recovery-forward.md) · **Proposed. No waiver.**

## Context and choices

The sole operator accepts the accountable roles but cannot independently witness their own actions. The [cutover plan](../engineering/historical-data-cutover.md) still requires an independent human. Retain that safeguard and defer work, engage a witness, or consider the following exception for a trusted single-owner development Mac. Self-attestation alone cannot establish custody.

## Proposed exception

1. First demonstrate the controls on disposable synthetic resources. Require independent QA, Security and Code Review of the exact procedure, recorder and demonstration. Require explicit written owner acceptance of this amendment, its residual risks and each named run before substitution. Specify environment, revision, phases covered, expiry, abort authority and the checkpoints replacing **each** witness action. All other safeguards remain. No production, shared administration, provider activity or financial disposition.
2. Keep the original witness field marked unavailable. Record an exception ID. Before work, lock the approved checklist and recorder digests. Capture continuous custody signals and ordered phase records outside Git with run ID, UTC and monotonic times, role, operation, input and output hashes, resource identities, exit, exceptions, remaining budget and previous record hash. Sign and independently anchor each checkpoint digest beyond the operator's editable evidence store. Encrypt raw evidence locally. Review only verifiable redacted extracts. Exclude credentials, personal data, tokens and raw traces.
3. Require a fresh signed owner stop/go decision before each separately authorized phase. Pause for independent specialist verification of the sealed evidence at cutoff, independent recovery before migration, grant and one-time enrollment, before any possible write, and before reopening or any recovery action. Include the hold and terminal callback records. Verify continuity and scope against the external anchors, bind dispositions to exact evidence and charge all waits to the clocks. Require QA Pass, Security Clear and Code Review Approve before readiness. Reviewers never impersonate witnesses.
4. On missing or delayed evidence, custody drift, failed review, expired authority, a missed clock or a scope change, stay closed. Preserve both stores and use the possible-write rule on uncertainty. Revert to the human requirement and require fresh review and authorization.

## Residual risks and approval

One person can err, omit events, control collection or become unavailable. A hash cannot detect an unrecorded writer or prevent pre-capture manipulation. The same cloud account alone cannot provide independent attestation. Later review cannot intervene live. The review delays may make the window infeasible. No change to code, schema or enforcement follows from this proposal. Record approval or rejection separately against the reviewed version. Until approval and successful qualification, the human requirement blocks scheduling.

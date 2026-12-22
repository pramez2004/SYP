# Development workflow

## Intake and shared working tree

Open a [task record](../tasks/README.md) with an ID, scope, owner, acceptance criteria, risk, and baseline. The Technical Lead recommends the level and sequences independent reviews. Follow [repository preflight](../../AGENTS.md#authority-and-preflight) for every assignment.

| Level | Applies to | Required gates |
| --- | --- | --- |
| Lightweight | Small documentation, translation, or low-risk visual changes | Confirm scope, complete scoped work and relevant verification, then obtain a focused independent diff review and Product Owner approval. QA may be marked not applicable with a reason. |
| Standard | Ordinary feature or bug fix | Agree on the design, implement, run independent QA, obtain independent code review, and record Product Owner approval. |
| High-risk | Payments, auth, authorization, sensitive data, database integrity, delivery privacy, production infrastructure, and comparable critical workflows | Review architecture, complete defensive threat analysis, define regression cases before implementation, then require independent QA, security review, code review, and Product Owner approval. |

Record explicit Product Owner approval before application implementation involving significant architecture, financial policy, or schema decisions. An authorized task assignment can establish development approval for other work within its recorded scope. Changes to that scope return to design and approval as needed.

Before any permitted destructive operation, production access or data mutation, production deployment, financial operation involving real funds, or sensitive infrastructure or credential modification, obtain explicit Product Owner authorization. Record the action, environment, permitted scope, and applicable rollback or recovery plan. Delegation carries only the assigned permissions. [Security authorization rules](security-standards.md#sensitive-operation-authorization)

## Shared write slot

One session at a time may modify the shared `main` tree. This includes implementation, test authoring, documentation, repository evidence writes, and authorized staging and commit. Other sessions are read-only. Maintain a shared [ownership record](handoff-template.md#write-slot) with the task ID, assigned role, session or agent identifier, authorized write paths, baseline snapshot, status (`Available` or `Held`), acquisition and release events, and handoff recipient.

The primary Codex coordinator maintains the record for native delegated sessions. The Technical Lead and Product Owner explicitly coordinate ownership across manually opened sessions. Keep the record visible to participants in the task record or task thread. Confirm an available slot and record acquisition before writing. The writer captures the handoff snapshot and records release before independent review or transfer to another writer. Pause affected writes on overlap or unclear ownership until it is resolved. This coordination convention provides no operating-system lock or sandbox enforcement.

## Review snapshots

Each snapshot covers the exact proposed implementation against a full baseline commit. Record the baseline HEAD, the in-scope path manifest, and the snapshot version and digest. The manifest lists all in-scope changes against the baseline, including relevant untracked files and both paths of any rename. Record unrelated changes separately. Include deliverable documentation and tests. Keep live review and approval entries in the task thread or a separate evidence location so they can reference the snapshot digest. Record any specific excluded repository evidence path and keep it out of the staged and committed change. A task record or handoff delivered as part of the implementation belongs in the manifest.

Compute `CB-SNAPSHOT-v1` as SHA-256 over this byte stream.

1. Write the ASCII bytes `CB-SNAPSHOT-v1`, one NUL byte, and one field containing the full lowercase ASCII baseline commit ID. A field is its byte length in ASCII decimal with no leading zeros (zero is `0`), one ASCII colon, and the field's exact bytes.
2. Write one record per manifest path, sorted ascending by unsigned path bytes. Write the path field first, then the mode field and payload field. Paths are repository-relative Git path bytes with `/` separators, with no display quoting, case folding, or Unicode normalization. Read paths losslessly, such as from NUL-delimited Git output. Concatenate records directly until end of stream.
3. Use ASCII mode `100644` for a regular file, `100755` for an executable regular file, `120000` for a symlink, and `000000` for a deletion. For working-tree regular files, use the owner's executable bit. The payload is the exact file bytes, including binary content, or the link-target bytes for a symlink without dereferencing it. A deletion has an empty payload. A rename is a deletion and an addition. Git's baseline tree supplies the prior state for additions, modifications, deletions, and mode changes.

### Capture and inspect review content

Use Git status and the baseline diff to confirm the complete manifest, including untracked files. Capture each path, mode, and payload together, and compute the digest from those captured records. Keep the capture in memory or in an isolated local location outside the shared tree. In the handoff, identify the baseline, manifest, digest, and capture, or give the reviewer enough information to reproduce it independently. Block on unresolved index entries, unsupported entry types, or any inability to verify exact path bytes, content, or modes.

With the write slot released, each independent reviewer verifies the same handed-off baseline, manifest, and digest using the captured records they will inspect. Compare those exact bytes and modes with the pinned baseline tree. If loading a stored capture, hash and inspect the same loaded records. Use the live working tree only for drift checks during review. If the capture is unavailable or unverifiable, block the review. The integrity of a temporary copy depends on verifying the records actually inspected.

Check the working-tree baseline, manifest, and digest against the capture before and after each independent review, after all reviews finish, and immediately before final approval. A change to the reviewed baseline, manifest, or digest invalidates approvals on that snapshot. Invalidate affected work and dispositions on any observed drift during capture or review, even if the digest later returns to the expected value. Stop, resolve any ownership conflict, capture afresh, and repeat the affected gates. A required reviewer may carry evidence forward only by verifying that it still applies and recording a disposition on the new snapshot. Repeat security verification when the reviewed security content or relevant evidence changes. Obtain fresh Product Owner approval before proceeding.

When an application task requires executable checks, run them in a controlled, isolated test environment whose source matches the captured change against the pinned baseline. Record how source correspondence was verified and account for the dependency versions and generated artifacts used in the checks. Mark results `Unverified` if that correspondence cannot be established. [Testing standards](testing-standards.md)

### Identify and verify review evidence

Each required QA, security, and code review disposition records its reviewer, disposition, verified implementation snapshot, and supporting evidence in the [handoff evidence manifest](handoff-template.md#verification). Identify each required artifact by a SHA-256 digest of its exact bytes or by an independently verifiable immutable revision that identifies the exact artifact. Record its location, identifier and verification result. Compute a digest or verify the revision from the evidence actually used for the disposition.

Record final Product Owner approval with the implementation snapshot and the required evidence manifest entries. A separately referenced manifest must be identified by its exact content digest or an independently verifiable immutable revision. Keep the manifest and live approval records outside the implementation hash. Approval records refer to existing supporting evidence and exclude their own contents from the evidence they bind. Apply the snapshot manifest rules to all deliverable files.

Before final Product Owner approval, authorized commit, and authorized push, verify the required dispositions and the evidence identities bound to the snapshot. Recompute the artifact digests or verify the immutable revisions against the recorded entries. Verify any separately referenced manifest by its recorded identity first. Record the result at each gate. A matching location alone cannot verify an artifact. Changed, missing, or unverifiable required evidence invalidates the affected dispositions and any approval that relies on them, even when the implementation digest matches. Stop progression, reopen the affected review gates, and obtain fresh Product Owner approval. Record `Blocked` while required evidence is unavailable or unverifiable. If this occurs after commit, hold the push until the affected reviewers and Product Owner renew approval for the committed snapshot.

### Verify staged and committed content

For staging and commit verification, use the index or commit tree modes and raw Git blob bytes with the same baseline and serialization. Block on unresolved index entries, unsupported entry types, or any inability to verify exact path bytes, content, or modes. If Git filters or line endings produce different staged bytes, reconcile the difference and obtain fresh review and approval for the bytes to be committed.

Before an authorized commit, verify that HEAD still equals the approved baseline, the complete staged path delta matches the manifest, and the staged digest matches approval. Before an authorized push, confirm that the resulting commit is on `main`, its sole parent is the approved baseline, and its complete tree delta and digest match the approved change. Confirm the approved remote and outgoing commit range. Verify the bound evidence at both gates. Stop on a mismatch and preserve history.

### Verify Git identity at publication

For newly created Chaad Baad project commits, the approved author and committer identity is `Pramesh Bhandari <213094910+pramez2004@users.noreply.github.com>`, associated with GitHub account `pramez2004`.

1. Before creating each commit, run both commands in the same repository and execution environment that will create the commit.

   ```sh
   git var GIT_AUTHOR_IDENT
   git var GIT_COMMITTER_IDENT
   ```

   Compare both names and emails exactly with the approved identity, ignoring the trailing timestamp and timezone. Inspect the scopes and origins of the applicable identity configuration, including repository and worktree settings and config includes. Check for unexpected overrides such as `author.*`, `committer.*`, `GIT_AUTHOR_*`, `GIT_COMMITTER_*`, `EMAIL` and Git configuration injected through the environment or command line. Apply the check to the actual commit invocation, including any author override. Stop before committing if either identity is incorrect, missing or automatically inferred, or if an unexpected override is unresolved.

2. Before pushing, confirm `origin/main` represents the verified remote tip and inspect the raw author and committer metadata for every commit in the outgoing range.

   ```sh
   git log origin/main..HEAD \
     --format='%H%nAuthor: %an <%ae>%nCommitter: %cn <%ce>%n'
   ```

   Require both stored identities to match for each newly created project commit. On mismatch, stop publication, preserve the commit and report its SHA and the discrepancy. Preserve genuine third-party authorship and committer metadata. If a future authorized change introduces a third-party contribution, verify its provenance and carry its original attribution forward. Never automatically replace another contributor's identity.

3. After a successful push, look up each newly published project commit by SHA on GitHub where access is available and verify its association with `pramez2004`. Report missing or unexpected attribution and record the check as unverified if access is unavailable.

Include the effective identity and override checks, the raw metadata check for outgoing SHAs, and the GitHub attribution result in the publication handoff alongside snapshot verification, credential hygiene, Git synchronization and CI results. The existing scope, history preservation and separate commit and push approval requirements apply at each gate.

## Task states and ownership

The forward dispositions are `Pass` for QA, `Clear` for security, and `Approve` for code review. All required checks and evidence must support the disposition on the current snapshot. In any review, use `Changes requested` for actionable findings and `Blocked` when required evidence or another prerequisite is unavailable. The assigned writer handles corrections. Implementers cannot approve their own work or waive security findings.

| From | To | Who moves it and on what evidence |
| --- | --- | --- |
| New | `PROPOSED` | Task sponsor or Business Analyst records the problem, intended outcome, and acceptance criteria. |
| `PROPOSED` | `DESIGNING` | Technical Lead routes design and risk work to the appropriate specialists. |
| `DESIGNING` | `APPROVED_FOR_DEVELOPMENT` | Technical Lead records the accepted design, scope and regression plan as applicable, and the Product Owner's explicit approval where required. |
| `PROPOSED` | `APPROVED_FOR_DEVELOPMENT` | Technical Lead records authorized lightweight scope where separate design adds no value. |
| `APPROVED_FOR_DEVELOPMENT` | `IN_DEVELOPMENT` | Assigned writer acquires the slot and records the baseline. |
| `IN_DEVELOPMENT` | `READY_FOR_QA` | Writer records self-checks and limitations, captures the review snapshot, releases the slot, and hands off. |
| `READY_FOR_QA` | `QA_REVIEW` | QA Engineer verifies the captured snapshot and starts independent verification. |
| `QA_REVIEW` | `SECURITY_REVIEW` | QA Engineer records `Pass` on the current snapshot for high-risk work or where security review was assigned. |
| `QA_REVIEW` | `CODE_REVIEW` | QA Engineer records `Pass` on the current snapshot when security review does not apply. |
| `READY_FOR_QA` | `SECURITY_REVIEW` or `CODE_REVIEW` | For lightweight work, the Technical Lead records why independent QA is inapplicable and supplies verified evidence on the current snapshot. Route to security first if assigned. |
| `SECURITY_REVIEW` | `CODE_REVIEW` | Independent Security Engineer records `Clear` on the current verified snapshot. |
| `QA_REVIEW`, `SECURITY_REVIEW`, `CODE_REVIEW` | `CHANGES_REQUESTED` | Responsible reviewer records `Changes requested`, actionable findings, evidence, and checks to repeat. |
| `READY_FOR_QA`, any review state, or `APPROVED` | `CHANGES_REQUESTED` | Technical Lead invalidates stale dispositions and approvals after observed snapshot drift or changed evidence and identifies the gates to repeat. |
| `CHANGES_REQUESTED` | `DESIGNING`, `IN_DEVELOPMENT`, or `READY_FOR_QA` | Technical Lead routes contract or scope changes to design. The assigned writer acquires the slot for fixes in scope. If refreshed evidence alone is required, return to `READY_FOR_QA` with the verified snapshot. Repeat the applicable gates. |
| Any state from `PROPOSED` through `APPROVED`, except `BLOCKED` | `BLOCKED` | Responsible assignee records the blocker, prior state, and needed evidence, owner decision, or dependency. Reviewers record `Blocked` when required evidence is unavailable. |
| `BLOCKED` | Recorded prior state, `CHANGES_REQUESTED`, or `DESIGNING` | Technical Lead records the resolution. Resume at the prior gate if the scope and evidence still hold. Route stale evidence through `CHANGES_REQUESTED` or reopen design if the approved scope changed. |
| `CODE_REVIEW` | `APPROVED` | Code Reviewer records `Approve` on the current snapshot. Technical Lead re-verifies the snapshot, required dispositions and evidence identities, checks the definition of done, and records final Product Owner approval binding the snapshot to that evidence. |
| `APPROVED` | `COMMITTED` | Authorized executor verifies the complete staged change and bound evidence against the approval, commits on `main` after explicit commit authorization, and records the commit ID. |
| `COMMITTED` | `PUSHED` | Authorized executor verifies the commit and bound evidence against the approval and pushes to the approved remote after explicit push authorization. Record the outcome. Handle post-commit implementation corrections through a new task and preserve history. |

Review findings require a documented resolution accepted by the responsible reviewer before approval. Open Critical or High risks block release. An implementing agent has no authority to waive them. Push approval and production release authorization are separate decisions. Verify the [definition of done](definition-of-done.md) before seeking either.

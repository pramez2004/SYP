# CB-INT-002C-Q — Persistent runtime and cutover qualification

2026-12-12 · High risk · Technical Lead and sole DevOps/documentation writer `/root`. Clean `main` at `2ac3b0549c5c1e1de05a7a4a97fd5a1fe98c4af9`. No unrelated changes. Proposed → designing → approved for development → in development.

## Decisions and scope

The owner approved trusted-owner development quiescence, persistent runtime preparation and disposable synthetic verification. The owner also confirmed synthetic retries and cleanup confined to the newly created resources. No historical data, existing service intervention, privilege elevation on the source, authentication change on the source, existing resource deletion, real cutover, commit or push. The owner retains decisions on final storage, same-disk risk, operational assignments, maintenance authorization and final acceptance.

Before implementation `/root/architecture` and `/root/security` approved the separate private runtime, external storage, independent enrollment identity, clean shutdown and private ledger checks, application-only SCRAM, source quiescence and rollback design for this scope. Planned regressions included missing, swapped, empty, stale and unclean storage, wrong system ID and credentials, an altered ledger of equal size, privilege denial, isolation, restart persistence, cold recovery, pre-write fallback and both historical holds. A copied cluster retains its system ID. Label checks, attachment custody, continuous monitoring and independent seal comparison remain operator controls. See the [runbook](../engineering/historical-data-cutover.md) for residual risks and abort conditions.

## Write slot and handoff

The coordinator acquired the available slot at 11:27:29 Nepal time. The initial seven-file deliverable manifest consists of this record, the runbook, the [preparation record correction](CB-INT-002C-P-cutover-preparation.md) and four additions under `deploy/historical/`.

- [Standalone Compose](../../deploy/historical/runtime.compose.yml) and [database guard](../../deploy/historical/runtime.sh)
- [Verification query](../../deploy/historical/verify.sql) and [Django entry point](../../deploy/historical/runtime.py)

Excluded evidence lives in `.vscode/evidence/CB-INT-002C-Q/`. The task thread and local capture, slot, release and disposition records identify the snapshot, exact evidence hashes and gate results outside the deliverable hash. Recompute CB-SNAPSHOT-v1 over every deliverable against the baseline. Require release before independent QA, Security, Code Review and final owner approval in order.

## R1 and R2 evidence and limits

- Verified all 24 hashes of the accepted preparation closure manifest `062b4717468f19176ed00f545da8608ce7a489615f414bbfe1eeeb898d3037cf` and six captured files against this baseline. Reuse its system-ID closure and earlier rehearsal findings within their original scope only.
- From the repository root run `python3 -I -B .vscode/evidence/CB-INT-002C-Q/offline.py`. Exit 0 for the rendered Compose contract, four absent inputs and 12 shell cases using redirected paths and stub commands. Includes dirty shutdown and failed verification before shared socket startup.
- `python3 -I -B -u .vscode/evidence/CB-INT-002C-Q/drill.py` exited 1 on four launches. Logs 1 and 2 document historical Django fixture instance mismatch and sequence composite conversion. Corrected to foreign keys by ID and explicit sequence values with `is_called`. Log 3 stopped on mount inspection. The next completed launch (log 5) checked declared sources, nocopy, media subpath and allowed Docker Desktop path prefixes for the exact stage. Verified missing external volume refusal, mounts, private configuration and pinned images. Docker requests without execution supply no results. The owner stopped Docker execution after the latest declined request.
- In both timed runs the pinned backend matched 139 baseline files and 20 locked versions. Python 3.12.16, Django 5.2.19, PostgreSQL 19.0 Linux ARM64, Docker Compose v5.5.1. The fresh development Compose digest matched. The isolated synthetic source included two users, two orders, a product, a referenced file and an orphan file. Compared reread cold archives and restored bytes, row sets and sequence positions through recovery. The one-use stage refused reuse. Verified 47 applied, nine pending, four clean checks, then nine applied and 56 total. Both the placed order with unchanged stock and the initiated eSewa allocation remained held with no reservation inferred and no receipt created.
- Logs preserve sanitized command output. The two timed runners were reconstructed from the edit sequence. The pre-correction shell matches its logged digest. The current runner includes unexecuted diagnostics and abort handling. Source hashes at launch are available. The reconstructed runners check source correspondence in cleanup. No drift assertion failure appears in either traceback. Both lack the final success banner. Both attempts reported zero remaining runtime containers and source and candidate project resources. Earlier launches also verified cleanup. No subsequent Docker inventory was requested after the stop instruction.

| Synthetic elapsed seconds | Log 3 | Log 5 |
| --- | ---: | ---: |
| Quiescence | 0.839 | 0.724 |
| Cold backup and reread | 3.876 | 2.935 |
| Physical recovery including media | 5.444 | 5.949 |
| Cumulative recovery through verified pre-migration logical restore | 11.688 | 13.805 |
| Forward migration and hold checks | 3.289 | 4.092 |

The physical interval is included in cumulative recovery. Both observed recoveries were under 60 minutes on small synthetic inputs. No end-to-end outage, decision point or rollback duration is available. The proposed 90-minute forward budget plus 30-minute rollback reserve remains unqualified. Require zero committed loss and minimum 30-day retention. Synthetic archives were ephemeral. Real storage, encryption, human gates, Darwin recovery and client routing remain outside this exercise.

## R2 blocker and proposed verification

The database exited 1 before readiness. The runner failed at `wait` with `RuntimeError: database running`. Attached stderr was empty. No actual socket mode was recorded. The former exact comparison against `999:999:770` would reject `999:999:2770` if setgid survived directory chmod. This remains a hypothesis. The revised check accepts only those two modes with unchanged UID/GID and an empty directory. Phase diagnostics identify refusals. `python3 -I -B .vscode/evidence/CB-INT-002C-Q/socket.py` exited 0 on 14 isolated old/new shell checks with mocked stat, including wrong user, group, unsafe permissions and stale contents. A separate local PostgreSQL syntax probe failed at scratch initialization due to shared-memory restrictions and supplies no SQL verification.

The R2 proposal was to inspect the exact socket ownership, mode and emptiness after clean stop of a new disposable restore. Test the corrected guard and a nonempty socket refusal with the pinned image. Capture phase diagnostics, private SQL result and readiness. Use a fresh synthetic 56-entry candidate and media pair for runtime-only checks. Reuse prior cold evidence within scope. Verify SCRAM, privilege denials, ledger drift and storage refusals, API 409, both holds and committed database and media writes across clean restarts. Time pre-write rollback separately before the write test. A full maintenance claim still requires a coherent timed boundary.

## Definition of done at R2 suspension

| Check | Status and evidence |
| --- | --- |
| Approved requirements and acceptance | Fail. Runtime startup stopped before readiness. |
| Scope and preservation | Pass. Seven scoped files. Fresh development and one-use stage unchanged. |
| Architecture and compatibility | Pass for approved design. No application or schema changes. |
| Added and existing regressions | Unverified overall. Offline checks passed. Runtime negatives and persistence remain open. |
| Django checks and drift | Unverified on runtime. Predecessor coverage applies only to unchanged backend. |
| PostgreSQL migration history and application | Pass through synthetic 47 → 56. Runtime SQL guard unverified. |
| TypeScript, EN/NE, themes, icons and device checks | Not applicable to this infrastructure change. Client verification remains a reopening gate. |
| Independent QA, Security and Code Review | Unverified at capture. No forward disposition claimed. |
| Documentation and evidence | Pass for partial findings, failures and limits recorded here. |
| Dependencies, unrelated changes and secrets | Pass. No dependency changes, private data or local artifacts in the deliverable. |
| Final snapshot and evidence check for owner approval | Unverified. Blocked in development pending focused evidence and independent gates. |

R1 independent QA recorded Blocked. R2 corrects the description of the cleanup assertion on QA advice and retains the same runtime and test evidence. The coordinator released the slot with status BLOCKED. No approval for acceptance, maintenance, commit or push.

## R3 investigation and R4 socket correction

R3 and R4 resumed from R2 snapshot `b3b228c115502255688d3e46c40d51c73acc9aee990368d06cdae18f7771e2ff`. R3 used one authorized focused run. The diagnostic mount observed an empty 999:999 directory with mode 3777. Both guards refused it and cleanup passed. No retry. R3 manifest SHA-256 `7bfbd94fe87ecfe13ec2b4f96711c1901becbddd33dd52fcf3bb5ae09ddd1553`.

On December 12 the owner authorized the correction and one new focused synthetic execution after static checks. The coordinator acquired the available slot at 11:58:37 Nepal time. The R4 manifest adds [socket.sh](../../deploy/historical/socket.sh) to the original seven paths. Only the helper, this record and the runbook changed relative to R2. The approved threat model and startup guard are unchanged. The excluded evidence subdirectory is `.vscode/evidence/CB-INT-002C-Q/r4/`. R4 supersedes the blocked runtime result and carries forward the original cold recovery measurements. No authorization for real data or maintenance.

**Cause and correction.** The diagnostic helper used Docker's default volume population. On a separate inert control volume the image supplied mode 3777. After tightening it to 0770, a no-copy mount preserved 0770 and a default reattachment restored 3777. The fresh candidate retained 2770 from the running restore through shutdown. R4 used no-copy socket mounts, verified exclusive custody and directory identity, and explicitly prepared the offline candidate as 999:999 mode 0770. Read-only checks confirmed empty contents and the same device and inode before all three starts and after all three database stops. No service automatically changes permissions on restart.

### Commands and measurements

- `python3 -I -B .vscode/evidence/CB-INT-002C-Q/r4/static.py` exited 0 before Docker. Fourteen stub cases plus shell and Python syntax checks, no-copy checks and baseline startup guard hash.
- `python3 -I -B -u .vscode/evidence/CB-INT-002C-Q/r4/run.py` exited 0 once. Pinned Linux ARM64 PostgreSQL 19.0 and backend images, Compose v5.5.1, Python 3.12.16, Django 5.2.19. Compared the original inputs to R2 and Git, the helper to its pinned hash, 139 backend files to the baseline and 20 installed versions to the lock. Staged inputs matched at exit. Zero remaining labeled resources. See `execution.log` for exact identities.
- Provisioned a fresh candidate from synthetic rows and files. No replay of the completed physical recovery drill. Seven startup refusals covered stale and world-writable sockets, pairing mismatch, swapped and empty storage, a changed 56-entry ledger and incorrect system ID despite matching markers. Three starts verified identity, local-only SCRAM, HBA, absence of TCP, correct and rejected logins, denied DDL, role escalation, ledger mutation, sequence and temporary access.
- Authenticated order and payment cancellation each returned 409 `review_required`. The eSewa bridge returned 409 without a form. Verified all three again after restart. Both holds remained unchanged, with no inferred reservation or receipt. Compared all public rows, sequence positions and media before fallback. Verified the sealed synthetic source again on private restart. Only after ending rollback and stopping that source did the separate persistence test commit an application update and media file. Both survived restart.

| Focused phase | Seconds |
| --- | ---: |
| Quiescence, logical fixture and cutoff | 1.312 |
| Candidate provision and stop | 7.160 |
| Attachment, refusal checks and acceptance | 27.946 |
| Elapsed to rollback decision | 36.419 |
| Pre-write rollback through verified private fallback | 22.301 |
| Elapsed through rollback | 58.720 |
| Separate persistence scenario | 57.306 |

The observed decision and rollback fit the proposed 90 and 30 minute budgets. The earlier cumulative cold recovery observations of 11.688 and 13.805 seconds fit 60 minutes. These are separate synthetic measurements. The 120-minute window remains a proposal pending representative storage, recovery, approvals, routing and client timing. Zero committed loss and at least 30 days of backup retention remain required.

**Shutdown limitation.** The three PostgreSQL stops exited 0. All three development backend containers exited 137 under a 20-second stop. The runner's clean shutdown labels refer to PostgreSQL only. This demonstrates persistence through forced backend termination with drained synthetic requests. Graceful HTTP shutdown, in-flight uploads, callbacks and a secure legacy route remain unverified. Require separate verification and reconciliation before real maintenance.

### R4 completion checklist and handoff

| Check | Result |
| --- | --- |
| Approved synthetic scope and criteria | Pass for the focused checks above. No operational acceptance. |
| Scope and unrelated work | Pass. Eight paths, no index changes. |
| Architecture, contracts and compatibility | Pass. Prior design preserved. No schema or API changes. |
| Added regression checks and existing checks | Pass. Static cases, runtime refusals, persistence and earlier scoped cold evidence. |
| Django system check and migration drift | Pass twice. Zero issues and no changes detected. |
| Migration history, application and PostgreSQL | Pass. 47 to 56, runtime SQL and application graph checks. |
| TypeScript, bilingual UI, themes, icons, device checks | Not applicable to infrastructure. No mobile changes. |
| Independent QA, Security and Code Review | Unverified at capture. Record each disposition externally against this exact snapshot. |
| Documentation and evidence | Pass with shutdown and timing boundaries recorded. |
| Dependencies, lockfiles, secrets, private data and artifacts | Pass. No dependency or lockfile changes. Local evidence excluded. |
| Final snapshot and evidence verification for owner approval | Unverified at capture. Recheck before approval. |

Ready for independent QA on release, followed by Security and Code Review. Final owner acceptance remains separate from any maintenance, commit or push decision.

## R5 graceful shutdown closure

On December 12 the owner authorized one focused synthetic Docker run after static verification. The coordinator acquired the available slot at 12:12:15 Nepal time on the original baseline and R4 snapshot `f4add4fabddb8a5f8d5053da719ec29f032bbe7eba88b7758688b8b451b6cbd0`. Verified the prior dispositions manifest `81783357010aa9617c888e6e17006e9180b54abac0fdd40ffa21250147b7fe19` and all 32 evidence entries. The same eight deliverable paths apply. Only the historical Python entry point, this record and the runbook changed since R4. The slot, capture, hashes, commands and independent dispositions are recorded separately under the excluded `.vscode/evidence/CB-INT-002C-Q/r5/` and in the task thread.

### Diagnosis before implementation

R4 ran Python directly as PID 1 without an init process or reloader. The Django development command used daemon request threads and had no SIGTERM drain. The three R4 stops returned 137. The removed containers' individual OOM flags were unavailable. [Docker's PID 1 behavior](https://docs.docker.com/reference/cli/docker/container/run/) and [stop escalation](https://docs.docker.com/reference/cli/docker/container/stop/) indicated a timeout as the likely mechanism.

The single R5 execution first ran the exact R4 entry point. PID 1 had no caught, ignored or blocked SIGTERM bit. It remained running after one second. The 20-second stop took 20.097 seconds. Docker events showed signal 15 followed by 9 and exit 137. OOMKilled was false and the restart count was zero. This reproduced stop escalation and ruled out OOM for the control.

Only after that diagnostic gate and clean database shutdown did the runner apply the statically checked proposal to stopped scratch storage. After successful execution the writer installed those same tested bytes, SHA-256 `3ded34df4e58828009fde6c51d4539e25d072fb96521dda19fc19ffd3fcde3c9`. No supervisor, dependency or timeout extension was added. Django retains its system checks, storage and migration guards, WSGI application and private listener. SIGTERM and SIGINT stop admission. The server closes its listener and [waits for non-daemon request threads](https://docs.python.org/3.12/library/socketserver.html). An existing HTTP connection cannot admit subsequent application work during the drain.

### Verification and limits

- `backend/venv/bin/python -I -B .vscode/evidence/CB-INT-002C-Q/r5/static.py` exited 0. Verified prior identities, syntax, unchanged startup checks and simulated admission, repeated signals, 503 and server closure for SIGTERM and SIGINT.
- `python3 -I -B -u .vscode/evidence/CB-INT-002C-Q/r5/run.py` exited 0 once. The runner verified the pinned images, 139 backend files, 20 locked versions and the mounted entry point on each start. Reused R4 cold, permission, refusal and privilege evidence. Provisioned only the disposable candidate and its synthetic pre-write fallback. No repeat physical recovery. No remaining project resources.
- The corrected backend caught SIGTERM as PID 1. Three 20-second stops took 0.226, 0.381 and 0.274 seconds. All exited 0 with no OOM, forced signal or restart. The last event sample contained only signal 15. Final state inspection independently established exit 0. Each database stop passed the session, clean control state, exit and socket checks.
- In a separate post-rollback scenario a synthetic client shared only the isolated loopback network. PostgreSQL showed one open profile transaction waiting on a partial multipart upload. A new TCP connection was refused. A late PATCH on an established connection returned 503. The original PATCH completed with 200. The accepted name and one avatar reference matched the uploaded bytes. The rejected city update was absent. The complete three-file inventory, hashes, public rows, sequence positions and both holds survived restart. Both rounds of HTTP hold checks returned three expected conflicts each. Django checks and drift checks passed twice.

| Focused synthetic timing | Seconds |
| --- | ---: |
| Preparation including logical fixture, provisioning and socket checks | 10.416 |
| Corrected startup and acceptance | 18.484 |
| Decision excluding diagnostic control | 28.900 |
| Pre-write rollback including private fallback checks | 3.308 |
| Total excluding diagnostic control | 32.208 |
| Elapsed including diagnostic control | 70.342 |

These measurements fit the proposed 90-minute decision and 30-minute rollback budgets. They exclude the separate live-upload scenario. Prior physical recovery observations remain separate. The 120-minute maintenance proposal still needs representative validation, human gates, storage and routing evidence. Retain zero committed loss, 60-minute recovery and minimum 30-day retention. Large or stalled uploads, failures between file storage and database commit, other writers, callbacks, startup interruption and real reopening remain outside this qualification.

### R5 completion and handoff

The R4 checklist carries forward for unchanged scope, contracts, mobile exclusions, dependency and privacy checks. Pass for focused shutdown, admission, reconciliation, persistence, PostgreSQL, hold, Django and documentation checks above. The R4 forced backend shutdown limitation is resolved for this tested scenario. Independent QA, Security, Code Review and the final approval binding remain unverified at capture. Release to QA for affected evidence review, then Security and Code Review. Separate owner acceptance and operational decisions remain outstanding.

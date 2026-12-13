# CB-INT-002C-A — Final activation readiness

2026-12-12 · High risk · Proposed → designing → approved for development → in development. Clean main at `cc19c001d4589b818ae5e16a2e772e6be08fc301`. The owner assigned synthetic readiness work only. No historical access, service intervention, sudo, existing resource removal, cutover, commit or push. The owner reports publication and four CI gates independently verified at run 48945151995. The local R5 closeout, accepted dispositions, all 44 evidence hashes and eight committed files and modes matched. Reuse [R5 and predecessor evidence](CB-INT-002C-Q-runtime-qualification.md) within its recorded limits.

## Design and planned acceptance

Named architect and security-engineer reviewed the design before implementation. Keep both R5 services offline, the original images, application, contracts, authentication, least privilege and all storage checks. Add a separately invoked trusted-host simulator adapter and witnessed offline enrollment for new approved candidates. No deployment or policy change. Deny wrong identity, stale or unsafe sockets, existing markers, ambiguous requests, browsers, nonlocal access, admin and provider paths. Check authenticated and rejected routes, bounded concurrent load, stalls, closure, media reconciliation, callback conflicts and isolated Darwin timing. Treat ambiguous writes as committed until reconciled. Reject insecure legacy rollback. Require owner selections and representative rehearsal before operational acceptance.

The available slot was acquired at 12:56:50 Nepal time by `/root` as Technical Lead and sole DevOps and documentation writer. Scope covers historical deployment helpers, [cutover runbook](../engineering/historical-data-cutover.md), this record and excluded local evidence under `.vscode/evidence/CB-INT-002C-A/`. Keep CB-SNAPSHOT-v1 capture, releases and independent QA → Security → Code Review dispositions there and in the task thread.

## R1 handoff

Seven regular 100644 files against the baseline. Under `deploy/historical/` the new files are `enroll.sh`, `expo.py` and `test_expo.py`. Updated `socket.sh` and `runtime.sh`. The two documentation paths are `docs/engineering/historical-data-cutover.md` and `docs/tasks/CB-INT-002C-A-activation-readiness.md`. No other delta. The adapter is a host-only simulator smoke path using fixed exec requests. Default recovery, service networks, keys, media permissions, restore and Compose remain separate. Socket preparation now refuses unsafe starting modes. A find sentinel detects even newline-only names. The exclusive marker checks supplement independent custody and signed one-time authorization. Neither helper can establish provenance alone.

From the repository root let `E=.vscode/evidence/CB-INT-002C-A`. Evidence, including the exact synthetic runners, stays outside the change. Commands below use `python3 -I -B -u "$E/run.py"` for Docker, the same invocation with `darwin.py` or `static.py` for their respective checks, and `python3 -I -B "$E/callback.py"` and `python3 -I -B "$E/legacy.py"` for isolated Django checks.

| Focus | Exit and acceptance evidence |
| --- | --- |
| Static | 0. R5 evidence, syntax, hashes and three offline gateway tests including framing, admission, timeouts and target drift. Reproduce the tests with `python3 -I -B deploy/historical/test_expo.py`. |
| Darwin ARM64 PostgreSQL 19.0 | Exit 1 at sandbox-denied initdb shared memory creation. After diagnosis an authorized fresh isolated run exited 0. SCRAM only, private socket, no TCP. Cold copy and verification 0.902 s. From sealed scratch through working copy, dump, local logical restore, 20,000 synthetic rows, sequence, 32 MiB media verification and clean stop 1.914 s. Same-host sample excludes Darwin-to-Linux transfer, application migrations, encryption performance, custody and routing. The failed initialization removed its data directory. Its private synthetic scratch envelope was outside the successful run's cleanup. |
| Callback and legacy checks | Each exited 0. Six mocked wallet tests and two authentication tests on isolated SQLite from 139 baseline files, Python 3.14.3 and Django 5.2.19. Idempotency, amount and identity conflict, ambiguity, holds, OTP retirement and old token denial on current code. No external queue, provider, old build or secure fallback claim. |
| Docker | Exit 1 during sandboxed pinned image inspection before provisioning. Filtered diagnostics did not establish the precise cause. Authorized execution with local Docker access exited 0. Compose v5.5.1, pinned Linux ARM64 images, 139 baseline files, 20 locked versions, Python 3.12.16 and Django 5.2.19. Runner verified staged bytes before and after. Fresh 1,002-user fixture with both holds. 56-entry check, wrong system refusal, both markers preflighted, exclusively created, read back and repeat refused. Same socket identity 2770 → 0770, empty on independent checks. Separate tmpfs rejected 3777 without change, wrong inode and newline-only entry. No published ports or container networking. Zero remaining drill projects. |
| Local HTTP | Wrong backend epoch refused. Unauthenticated profile 401. Wrong Host, Origin and unlisted route refused. Partial login cut off at 3.006 s. Login, 24 reads at concurrency four in 3.140 s, refresh, logout, two replay refusals. Exactly two outstanding and two blacklisted tokens. Adapter exit 0 and closed listener. HTTP client only. |
| Private backend load | Separate internal client. Two simultaneous PNG uploads over 3 MB each matched references and hashes. Stalled multipart transaction returned 500 at 5.045 s with no change to its user row or extra file. Both holds and preexisting media preserved. Backend exit 0 in 0.253 s with SIGTERM only, clean DB shutdown and marker recheck. This bounds neither prolonged locks nor continuous traffic. |

## Definition of done and limits

| Check | Result |
| --- | --- |
| Requested preparation and criteria | Pass for bounded synthetic readiness and owner checklist. Operational activation remains NO-GO. |
| Scope, contracts, unrelated work | Pass. No application API, schema, client or dependency changes. |
| Added and existing regressions | Pass within the synthetic scenarios above. No repeat of accepted cold Linux, rollback or complete CI runs. |
| Django, migration drift, history and PostgreSQL | Pass for unchanged code using accepted R5 checks and focused fixture, private runtime and Django results above. |
| TypeScript, EN/NE, themes, icons, demonstration paths | Not applicable. No client edits. |
| Physical device and Expo simulator | Unverified. Separate matched-client evidence is required before use. |
| Independent QA, Security and Code Review | Unverified at capture. Record each decision on the verified snapshot outside this file. |
| Documentation and evidence | Pass for bounded findings. Real workload, secure legacy service, callback custody and end-to-end objectives remain unverified. |
| Lockfiles, secrets, private data and artifacts | Pass. No changes to dependencies or tracked private records. |
| Final snapshot and evidence binding | Unverified pending independent review and explicit owner acceptance. |

Ready for QA on capture and release. No owner decision inferred. Use the runbook decision sheet before scheduling. No authority for maintenance, original access, activation, commit, push or release.

## R2 — Expo command correction

R1 snapshot `8565d42528176f50103ce1eda834ac0daad65f57c5cd7fc28e408ab0a88e22da` received QA Pass, Security Clear and Code Review Changes requested. The Medium finding concerned incompatible Expo host flags. On December 12 the coordinator reacquired the slot for these two documents and excluded R2 evidence. No deployment byte changed. R2 supersedes R1 for acceptance. Require fresh dispositions on the new capture.

`env -i PATH=/usr/bin:/bin EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_URL=http://127.0.0.1:18080 "$(command -v node)" "$E/r2/options.cjs"` exited 0 on Node 24.14.0. The installed lock-matched Expo CLI 58.1.22 parser reproduced BAD_ARGS for both flags and LAN for the offline flag alone. The revised command resolves localhost with both environment switches enabled. Inspected Metro's IPv4 loopback selection. No server or simulator launched. Preserve the R1 workload evidence and operational limits. Return to QA, Security and Code Review on release.

# CB-OPS-001 Automated continuous integration and quality gates

| Field | Record |
| --- | --- |
| Intake | December 11, 2026. Medium-risk assignment with independent QA, Security and Code Review gates. |
| Baseline | `main` at `6c52f00e1204544d2e3f4541b78b596cef06c330`, clean index and working tree and zero commits ahead of or behind the recorded `origin/main`. |
| Predecessor | CB-SEC-004 approved snapshot `972b279650693ad82ece7101379f5c1989341a5967420acc67eac818cfb01cf9`. Acceptance manifest SHA-256 `0c62a6d75fb2bf2fa3cbb9617015b04bfc8c9368f8ba43df5df91f219ac4333c`. Push verification SHA-256 `fb01060ede0edade33e361e73788f8b5302de10e873736097de8242cb2ca9369`. |
| Participants | Primary Codex Coordinator, native DevOps Engineer as sole implementation writer, native QA and Security Engineers for separate readiness and review assignments, and a native Code Reviewer for the final candidate. Actual assignments and dispositions are recorded in the task handoff. |
| Write slot | Acquired by `/root/devops` on December 11, 2026 against the baseline above. The coordinator maintains acquisition, release and review events in the task thread and ignored evidence. |
| Development scope | GitHub Actions, repository-owned verification, CI-only dependency lock and engineering documentation. Current application dependencies, production configuration and rollout limitations carry forward. |
| Approval | The assignment authorizes the bounded CI implementation. Product Owner acceptance, commit authorization, push authorization and hosted verification are separate gates. |

## Readiness and design

The repository had no GitHub Actions workflow, an exact mobile lock and ranged backend requirements. The earlier PostgreSQL procedure depended on an ARM64 package and image inventory. It could not be executed as written on an amd64 GitHub-hosted runner. Its approved Python dependency graph is now a tracked CI-only lock with hashes for Linux glibc amd64 and arm64. The 21 existing package versions and the application requirements continue to agree. The development Compose database uses persistent storage and published ports. CI provides a fresh disposable cluster on a private socket. The tracked reset-email example reuses the existing image and network and is eligible for validation with synthetic substitutions.

Use four GitHub-hosted `ubuntu-24.04` jobs with explicit timeouts, superseded-run cancellation and ordinary job failure propagation. Triggers are pushes to `main`, pull requests and manual dispatch. Every job uses official checkout v7.0.1, commit `3d3c42e5aac5ba805825da76410c181273ba90b1`, with `contents: read` and no credential persistence. No event values enter shell commands. No secrets, deployment, shared caches or uploaded artifacts are configured. Repository visibility, runner availability, Actions policy, billing and branch-protection capability require separate owner-side verification. [Checkout release](https://github.com/actions/checkout/releases/tag/v7.0.1) · [GitHub Actions security reference](https://docs.github.com/en/actions/reference/security/secure-use) · [GitHub-hosted runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)

| Official runtime | Linux amd64 manifest SHA-256 | Linux arm64 manifest SHA-256 |
| --- | --- | --- |
| Python 3.12.16 slim-bookworm | `1475c4f5b6bcb7d35e57661d6f5d7429ec4041275633c15f2b49350ac898276d` | `209c477b2d5268b578d813ae5a4668682b55252a5b32ad1148dd49e937119101` |
| PostgreSQL 16.15 Alpine | `ac838714b7d794185a866e5a6b479b954e7d8a070568aa0acac6fe07c3070bf5` | `9f5be6795d4e9dfc0dca4c8a46eb858a9ddef631fc6b57953960f578d3fb1f9b` |
| Node 24.14.0 bookworm-slim, npm 11.9.0 | `4bd6219054c8bebcd26a66bfd8ca0bd6e1024b4b97474c59bb7ee3bbcbef4fe8` | `b3e8b37cd3102ef30c77d039f15baffe72c18fa23058c6e18b75a2e2faaad2e3` |
| Docker CLI 29.10.1, Compose 5.8.1 | `14a8837a8e1500cc9378a70c99e92bbbef03c78f15d192120fd703e947d1538d` | `f38331965693027dd0032ad9625ad2317bad1837dfe9b3835aade38950888f51` |

The commands verify the daemon platform and pinned manifest reference before creating containers. Python and npm dependency acquisition use registry-only preparation containers with no repository or developer environment mounts. Python checks all wheel hashes and installs them into a fresh offline virtual environment. npm checks exact package integrity from the committed lockfile using `npm ci --ignore-scripts`. The test containers use `--network none` and read-only source. The dedicated PostgreSQL role authenticates by peer on a mode-0700 Unix socket and can create its isolated test database. Bootstrap authorization is removed before tests. The Django runner verifies server identity and starts with only the three stock databases. The gate verifies the stock inventory and absence of test sessions again after successful or failed test execution. [Python official image](https://hub.docker.com/v2/repositories/library/python/tags/3.12.16-slim-bookworm) · [PostgreSQL official image](https://hub.docker.com/v2/repositories/library/postgres/tags/16.15-alpine) · [Node official image](https://hub.docker.com/v2/repositories/library/node/tags/24.14.0-bookworm-slim) · [Docker none network driver](https://docs.docker.com/engine/network/drivers/none/) · [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci/)

The reset-email Compose example is rendered inside the pinned Docker CLI image with networking disabled. The renderer has a read-only root and one read-only bind mount containing the Compose example and synthetic configuration. It has no host Docker socket, checkout, developer configuration or credential files. The host validates the JSON model without logging it. [Docker CLI official image](https://hub.docker.com/v2/repositories/library/docker/tags/29.10.1-cli/)

## Implementation manifest

| Path | Purpose |
| --- | --- |
| `.github/workflows/ci.yml` | Four independently reported quality jobs and safe triggers. |
| `backend/requirements-ci.lock` | Preserve the approved full Python 3.12 dependency graph and package integrity. |
| `scripts/ci/common.sh` | Task-local Docker client, image verification, source staging and cleanup. |
| `scripts/ci/backend.sh` | SQLite and PostgreSQL release-regression commands, migration gates and skip enforcement. |
| `scripts/ci/configuration.sh` | Tracked path checks and isolated rendering of the reset-email example. |
| `scripts/ci/mobile.sh` | Exact clean npm installation and offline release-regression commands. |
| `scripts/ci/verify-mobile.cjs` | Mobile lock, localization and TAP verification. |
| `scripts/ci/verify-config.py` | Credential filename protection and synthetic worker Compose verification. |
| `docs/engineering/testing-standards.md` | Maintenance, local reproduction and failure investigation instructions. |
| `docs/tasks/CB-OPS-001-automated-ci-quality-gates.md` | Assignment, design, manifest and gate requirements. |

No application source or historical verification harness is part of the implementation. The task's sanitized runtime, negative-case and review evidence is recorded under Git-ignored `.vscode/evidence/CB-OPS-001/`. That location is excluded from `CB-SNAPSHOT-v1` and has no role in CI execution. The exact snapshot, acceptance manifest identity and live reviewer dispositions are recorded in the handoff evidence so they can bind to this file's final bytes.

## Verification and acceptance

Run all four [maintained CI commands](../engineering/testing-standards.md#ci-quality-gates) on the exact captured candidate. Expected predecessor results are 224 SQLite passes with 89 documented PostgreSQL-only skips, 313 PostgreSQL passes, 56 migrations, 14 isolation checks, 81 mobile passes and 1,004 translation leaves per locale. These are verification baselines. Valid future regressions and translations can increase the totals through the maintained gates.

The exact verification requires action references and workflow structure, shell syntax, clean dependency installation, full Django and mobile suites, TypeScript, translation and credential filename checks, static worker configuration, and controls for failing regressions, missing localization keys, placeholder mismatches, prohibited paths, drift and nonzero required commands. Check cleanup on successful execution, test failure, initialization failure and interruption where practical. Verify the source capture after each negative case and before review. Backend auth, historical-data migration and guarded reversal, order/PIN and wallet integrity, checkout and fulfillment, Pandit booking, and rider privacy coverage comes from executing the complete maintained PostgreSQL suite.

| Definition of done check | Evidence requirement |
| --- | --- |
| Approved requirements and acceptance criteria | Verified candidate evidence manifest and Product Owner disposition. |
| In-scope diff and unrelated work | Complete manifest against the pinned clean baseline. |
| Architecture, contracts and compatibility | Portable CI design and unchanged application sources. |
| Relevant regression tests | Existing application tests and targeted disposable acceptance probes. |
| Existing automated tests | Exact-candidate local SQLite, PostgreSQL and mobile logs. |
| Django system check | SQLite quality gate log. |
| Migration drift, history, application and PostgreSQL behavior | SQLite drift log and actual PostgreSQL migration and test output. |
| TypeScript | Exact-candidate offline compiler result. |
| EN/NE parity and mobile compatibility | Locale verifier output and maintained behavioral assertions. |
| Independent QA, Security and Code Review | `Pass`, `Clear` and `Approve` respectively on the same exact snapshot and bound evidence. |
| Physical-device verification | Not applicable to this CI-only candidate. Existing device rollout limitations carry forward. |
| Accurate documentation and evidence | Candidate handoff and reviewer dispositions. |
| Dependency versions and scope | Compatible application requirement ranges, exact installed versions and unchanged mobile lock. |
| No tracked secrets, privacy data or local artifacts | Candidate diff, tracked filename check, sanitized evidence and ignore probes. |
| Working-tree snapshot and evidence identities | Recomputed before Product Owner acceptance and separate commit and push gates. |

## Hosted verification after authorization

After an authorized push, compare the run's head SHA to the authorized published commit. Record the run URL and ID, attempt, event, runner image and architecture, container image digests, dependency preparation and each quality job's status. Inspect the backend migrations, application-level PostgreSQL concurrency, mobile and TypeScript results, localization, configuration verification and overall workflow conclusion. Verify pull-request and manual dispatch trigger behavior when authorized events are available. Hosted execution remains pending until a successful run is verified against the authorized published commit. No settings change or further Phase 1 checkpoint is included in this task.

# CB-QA-001 · Isolated and reproducible backend testing

| Field | Entry |
| --- | --- |
| Workflow | High-risk |
| Baseline | Clean `main` at `1a6652295b4cd2ac85c7b56a1c2c0b9e06fe5581`, aligned with `origin/main` |
| Approval scope | Product Owner assignment approves isolated backend test infrastructure |
| Implementation owner | Backend Engineer, `/root/backend_writer` |
| Review owner | Primary Codex Coordinator, `/root` |
| Runtime PostgreSQL | Verified in R4 on a separately authorized disposable PostgreSQL 16.15 Docker cluster |

## Acceptance criteria

- The test launcher selects isolated settings before any application initialization or local credential discovery.
- SQLite tests run against an in-memory database with synthetic credentials, temporary storage, in-memory email and an isolated cache.
- The current backend HTTP and SMTP transports fail before transmission while existing provider mocks and request assertions remain usable.
- The opt-in PostgreSQL profile accepts only a verified disposable PostgreSQL 16 cluster through a private socket. It owns the creation and cleanup of its single test database.
- The original backend suite and new isolation regressions pass. Runtime settings compatibility, independent review, and PostgreSQL behavior require their own evidence.

## Design and implementation

Runtime settings continue to read python-decouple from the same module and location. Both runtime and test profiles import shared configuration with no environment reader. The test entrypoint selects SQLite by default and requires an explicit argument for PostgreSQL. A Python audit hook enforces the in-process network guard before Django app initialization. Browser traffic, subprocesses and native libpq use separate paths.

The PostgreSQL profile inspects local cluster metadata and opens a control connection for read-only preflight on the private socket. It verifies server identity, freshness, and database creation rights. A unique test database is created and dropped by that same connection. Django runs migrations and maintains test isolation within the database.

The testing guide records setup, verification commands, guard limits and the locking procedure. [Backend testing](../engineering/testing-standards.md#isolated-backend-verification) · [Disposable Docker PostgreSQL 16](../engineering/testing-standards.md#disposable-docker-postgresql-16)

## Write slot and implementation manifest

The backend writer acquired the available shared write slot in the task thread on December 9, 2026 at 21:00 Nepal time. The exact permitted and changed files are below. The task thread records release and binds reviews to the coordinator's capture.

- `README.md`
- `backend/config/postgres_test.py`
- `backend/config/settings.py`
- `backend/config/settings_common.py`
- `backend/config/settings_test.py`
- `backend/config/settings_test_postgres.py`
- `backend/config/test_environment.py`
- `backend/config/tests.py`
- `backend/manage.py`
- `docs/engineering/testing-standards.md`
- `docs/tasks/CB-QA-001-isolated-backend-testing.md`

## R4 runtime results and R5 documentation

R4 verified the candidate on December 9, 2026 against `CB-SNAPSHOT-v1` `56f6bde8b4d19a712c89223a442b9532c525c87dc6b76ff4a1cbd23494bf6e3f`. SQLite and PostgreSQL 16.15 each passed 127 tests. Each of the three PostgreSQL invocations applied 47 migrations. A transaction smoke test verified lock conflict, lock reacquisition and rollback. Successful runs and a separate intentional failure left only the three stock databases with no leftover test sessions. QA recorded Pass, Security Clear and Code Review Approve on R4. The R4 acceptance manifest SHA-256 is `6eefadfd3060f8840ef427e3449e7ef22e3248e7bf16d25d0043d97ccf03105d`.

R5 integrates a fresh-clone Docker procedure into the testing guide. The eight executable files remain at their reviewed R4 bytes and modes. R5 carries forward the runtime evidence and uses focused documentation review. Fresh-clone execution and Windows runtime remain unverified. The updated acceptance manifest binds the R5 documentation review to the carried-forward R4 evidence.

## Definition of done and evidence

| Check | Status |
| --- | --- |
| Approved requirements and acceptance criteria | SQLite and PostgreSQL execution verified in R4. Focused review applies to the R5 documentation. |
| Scope, unrelated work, architecture and backward compatibility | R4 test infrastructure unchanged. R5 is limited to three documentation paths. |
| Regressions and original backend suite | 127 SQLite passes and 127 PostgreSQL passes verified in R4. |
| System check and migration drift | SQLite system checks and migration drift passed. PostgreSQL applied 47 migrations per invocation. |
| Transaction and row locking | Verified against PostgreSQL 16.15 with independent connections, rollback and scoped cleanup. |
| TypeScript, EN/NE, themes, device fallbacks, and physical devices | Not applicable to backend test infrastructure. |
| QA, Security and Code Review | R4 Pass, Clear and Approve. The R5 evidence binds focused documentation dispositions separately. |
| Documentation, dependencies and scope | Setup and safeguards documented. No dependency or lockfile changes. Synthetic fixtures only. |
| Final approval, evidence binding, commit and push | Pending separate Product Owner authorization. |

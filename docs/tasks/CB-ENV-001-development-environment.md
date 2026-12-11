# CB-ENV-001 — Development environment standardization

The Product Owner assigned a high-risk DevOps implementation, coordinated by the Technical Lead, against `main` at `219df93500169fc28112a62ed5ebbb9537f8f46e`. The assignment authorizes the fresh synthetic candidate and the Compose, container, setup and cutover deliverables. It preserves both existing environments, PostgreSQL 16 CI, the archive, and restricted integration boundaries. The manifest covers `docker-compose.yml`, `backend/.dockerignore`, `backend/Dockerfile`, `backend/container/`, `deploy/dev/`, `README.md`, and the linked engineering and decision documents, including this record. Live write-slot events, exact snapshot and review evidence are maintained in the task thread and local evidence outside the implementation hash.

## Design and predecessor evidence

The Product Owner's target and focused Architecture and Security approvals cover the ARM64 PostgreSQL 19 and Python identities, scoped volumes and private networking, migration and runtime roles, explicitly enabled worker, and local Expo. The archive is outside this task's data access scope. Reviewers matched its recorded SHA-256 `adde3308f5e3bb079d01d4768c4215118fe1bcce4c1ef2022e09eff8c6b83d0b` and reconstructed the predecessor snapshot `e870642c0078419071a9130a0404c24d4b9b734c25f4671e181b02fed25e220a`. All eight bound predecessor artifacts matched. The native historical result verified 35 tables, 889 rows, 34 sequence states and nine migrations. The synthetic PostgreSQL 19 result passed 313 tests and one historical migration probe. This qualification applies to unchanged application, test and dependency paths at the pinned image identities. [Architecture decision](../decisions/ADR-001-development-environment.md)

## Preimplementation regressions

| Gate | Expected evidence |
| --- | --- |
| Candidate identity and isolation | Distinct Compose labels, source matches the proposed change, pinned build/runtime, private database, synthetic configuration, default profile excludes the worker. |
| First startup and repeatability | Missing required config fails. Malformed or reused database passwords leave fresh PGDATA empty and allow a corrected retry. Verify authenticated PostgreSQL readiness, a wrong migrator password preventing web startup, 56 applied and zero pending migrations, Django check and model drift, HTTP health and a database-backed request. |
| Authentication and privilege boundaries | Valid SCRAM access and rejected missing/wrong passwords, no bootstrap TCP or alternate-database access, runtime DML and sequences, denied schema/role/ownership/ledger changes, and current and future object grants. |
| Worker and Expo | Same non-root image and app role, explicit activation, missing mail config fails, enabled worker reaches its DB path without live mail, loopback default and opt-in LAN health with allowed and rejected hosts. |
| Persistence and cleanup | Candidate database and media markers survive teardown and restart with the same database system ID. Remove only candidate service containers and networks on teardown and retain both candidate volumes. |
| Existing behavior and review | Confirm PostgreSQL 16 CI and mobile source stay in scope, reuse the qualified PostgreSQL 19 evidence, run applicable isolated checks, and obtain independent QA, Security and Code Review on the verified snapshot. |

## Handoff

The definition-of-done checklist, implementation snapshot, synthetic verification and review dispositions are recorded with the task handoff evidence. Final acceptance binds that exact implementation and evidence. The historical Linux restore, collation decision, writer fence, coordinated final backup, cutover, rollback and retirement remain separate owner decisions. [Development guide](../engineering/development-setup.md) · [Historical cutover plan](../engineering/historical-data-cutover.md)

# ADR-001 — Development environment

- Task `CB-ENV-001`
- Date 2026-12-12
- Status Accepted for synthetic development implementation. Historical activation remains a separate decision.

## Decision

Use the authoritative `main` checkout with PostgreSQL and Django managed by Compose and Expo running locally. Use the explicit `chaadbaad-dev19` project and Compose-scoped volumes for PostgreSQL and media. Require fresh, distinct project identities for synthetic candidate checks. The qualified platform is Linux ARM64. PostgreSQL 19.0 uses manifest `sha256:7a2d71c02bf63a2296900a86e9a2c889a3eea22f9004e1ea343ceb4586aa57e6`. Django and the optional reset worker share an image built with Python 3.12.16 and the existing hash-locked wheels.

The database listens only on its internal Compose network and requires SCRAM. A socket-only bootstrap login initializes the cluster. `cb_migrate` owns the application schema and objects. `cb_app` has database connect, schema use, table DML, sequence usage, and read access to the migration ledger. Web and worker wait for a successful migration. The API binds to host loopback by default and can bind to a specific LAN address for Expo. The reset worker requires an explicit Compose profile and safe mail configuration.

The former split host-Django and published-Docker-database setup relied on host routing, had a shared database administrator credential, and could collide with existing environments. Explicit identities and project-scoped storage give the new stack reproducible resource ownership. Building an image for source changes keeps runtime free of checkout mounts. Development media and database state persist across startup cycles. The ARM64 digest limits the qualified platform. Historical archive and macOS collation compatibility require their own evidence. [Development guide](../engineering/development-setup.md) · [Historical cutover plan](../engineering/historical-data-cutover.md)

## Approval and verification scope

The Product Owner approved the target architecture in `CB-ENV-001`. Focused Architecture and Security approved the synthetic design before implementation and defined the regression gates with QA. The executable evidence and final independent dispositions bind the captured implementation separately. [Task record](../tasks/CB-ENV-001-development-environment.md)

## Separate CI proposal

Retain the PostgreSQL 16.15 gate. Open a separate change to add a PostgreSQL 19 gate with pinned manifests for the platforms the CI runner actually uses. Keep its separate socket-only topology, freshness and version guards, external provider isolation, zero-skip concurrency assertions, cleanup checks, and dependency seals. Qualify the runner platform explicitly, including Linux amd64 before enabling a hosted amd64 job. Start with an additional gate and bring any later coverage consolidation back to the owner.

# CB-ENV-002 — Development environment cleanup

**Closed · December 16, 2026.** The Product Owner accepted the targeted inventory, focused DevOps and Security reviews, cleanup, and post-cleanup verification on `main` at `4298c40e173f1d9eb3f6ea6a4c97408c3ecba9af`. The owner amended retention for the disposable legacy databases and authorized the identified removals in the task thread.

- Removed the stopped `chaadbaad_db` container, `syp_postgres_data` and `sypcode_postgres_data`, and the `syp_default` and `sypcode_default` networks. Docker reported about 48 MB of reclaimed volume storage.
- Stopped and uninstalled native Homebrew PostgreSQL 19 and removed its data directory after dependency checks and a healthy Docker verification. This recovered about 154 MiB of allocated host storage. The PostgreSQL log was preserved. The ignored host Django configuration disables the old connection, and PostgreSQL clients are available through Compose.
- Verified healthy Docker PostgreSQL 19 and Django before and after native retirement. All 56 migration identities and fingerprints for 502 seeded rows matched. The health, festival and ritual endpoints returned HTTP 200.
- Retained the active database and media volumes, required images including the PostgreSQL 16 CI image, qualification resources, archives, evidence, Oracle workload, both project folders and build cache.

The [development guide](../engineering/development-setup.md) records the supported workflow. Operational approvals and review evidence remain in the task thread.

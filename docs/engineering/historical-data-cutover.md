# Historical data cutover plan

**Preparation only. Cutover is blocked.** CB-INT-002C-R qualified the retained MVCC archive on Linux ARM64 PostgreSQL 19.0 with UTF8, libc `en_US.UTF-8` and recorded and actual version `2.41`. The owner accepted the observed presentation ordering differences for that rehearsal. Its 47 → 56 migration, identity, search, privileges and two preserved holds are evidence for this procedure. Later commits and media are outside that snapshot.

Keep [fresh development](../../docker-compose.yml) on its own C-locale volume. Its normal startup migrates immediately. Never overlay the [one-use historical stage](../../deploy/historical/restore.compose.yml) on that project, point development at the restore, change locale in place, refresh the version to hide drift or run seeds. The stage cannot serve traffic. [Preparation record](../tasks/CB-INT-002C-P-cutover-preparation.md) · [Migration inventory and reversal guards](../tasks/CB-INT-001-integration-migration-rehearsal.md)

## 1. Owner go/no-go before maintenance

Require separate written authorization for every operational phase below. Record the exact scope, responsible people, limits, evidence and abort authority privately. Stop on any mismatch, unknown writer, unrelated workload, unapproved storage, administrator requirement, new OS identity, authentication change or unresolved recovery risk. Escalate through the Technical Lead. No fallback to a live snapshot.

- Confirm zero loss of committed database and media changes through cutoff. Propose 60 minutes from first access to the sealed backup through verified pre-migration database **and media** recovery. Measure total outage from closing ingress, backup duration, recovery, migration and acceptance separately. Set an outage limit and reserve measured rollback time before starting. On threshold breach keep maintenance, escalate and require an explicit recovery decision.
- Name the owner, independent witness, backup/key custodian, source and media operators, restore operator and routing/rollback authority. Confirm the two hold assignments below. Approve the cold method only after a successful disposable end-to-end recovery and rollback drill on the intended boundary. Neither that boundary nor this recovery time has been established.
- Seal the source host, OS account, version/build, cluster system identifier, data and configuration paths, role, database, socket, ports, launch agent label, plist, KeepAlive state, app revision, effective settings, every upload root and its parent, links and storage identities. Inventory the other retained environment separately. Identify exact old and new routes, ingress controls, callback queue and supervisors. Require exclusive authority over the entire covered cluster and volumes.
- Verify private encrypted backing and free space for originals, cold seal, working copy, logical backup, media, Docker VM, recovery and target volumes plus growth. Confirm key recovery independently. Use new owner-only directories (0700), files (0600), restrictive ACLs, `umask 077`, no traces, core dumps, synced folders, inherited credentials or shared logs. Keep raw manifests, paths, errors and data private. Sign the run manifest and store its digest separately.

## 2. Fence both writer classes

The observed native postmaster, Django process and operator share a UID. That UID can restart a service, rewrite HBA or replace a directory. Peer authentication, chmod, renames, file flags, role revocation, a read-only session, a process list or matching checksums alone cannot prove exclusion.

1. Put HTTP, admin, devices, uploads and callback ingress in maintenance. Drain accepted work. Durably account for in-flight provider events and upload jobs with deduplication identifiers. If reliable capture or later reconciliation cannot be guaranteed, stop. Pause web, dispatcher, schedulers, sync tools, shells and other writers with existing owner controls. Record each prior restart policy. Unload only the verified user launch agents, including KeepAlive, with the owner's normal service manager. Plan the database agent's unload together with clean shutdown so it cannot respawn.
2. Immediately before stopping PostgreSQL verify the sealed endpoints, inspect all databases via `pg_stat_activity`, `pg_prepared_xacts`, replication, subscriptions, slots and background jobs. Require no unresolved transactions or writers apart from the named inspection session. Close it. Confirm no writable media handles or alternate storage clients. Require clean shutdown through the approved service control, no listener on any old socket, IPv4 or IPv6 route, no PID or respawn, and no old credential reaching a server. Preserve original configuration and service state.
3. **Hard boundary proposed for the shared UID** — take the writer OS offline under exclusive custody. Use only an existing independently controlled recovery environment that can expose the whole stopped source and media **read-only**, without booting the writer OS. Include parents of absent roots, WAL, tablespaces, external mounts, aliases, network exports and any second host. Keep the old OS off and all alternate writable attachments unavailable through acceptance and retention. A target on the old writer OS fails this design. Do not assume macOS recovery, another machine or an unprivileged read-only mount is available.
4. Witness positive authorized reads, read-only device and mount identities, lack of writable aliases and standing restart authority, and denial of create, overwrite, rename and unlink on prearranged synthetic canaries under identical controls. Never probe writes on historical files. Confirm old endpoints remain unreachable from each former path. Run matching `pg_controldata "$SOURCE_DATA"` on the read-only image. Require the right system identifier and state `shut down`. Recheck the offline custody log and media boundary at every handoff. Treat any gap as invalidating the cutoff. Record UTC cutoff only after both seals, and investigate any difference since drain.
5. **Conditional online alternative** — only with separate approval for any authentication or service changes. Require independently protected first-match local SCRAM for a dedicated read-capable recovery login, separate authenticated admin recovery, explicit rejection of other socket, TCP and replication logins, TCP disabled, protected configuration and supervisors. Verify effective HBA, both positive paths, old-login rejection everywhere, zero unknown sessions and prepared work, plus independent media exclusion. This cannot solve a shared UID with power to alter those controls. If neither method is proven, remain blocked.

## 3. Fresh coordinated recovery point

Use an isolated, allowlisted tool environment. Variables below stand for privately attested absolute locations or identifiers for this run. All commands are future operator steps. Require success of each step and every pipeline member. Do not continue after partial results.

1. From the offline view make a complete encrypted cold copy of the clean cluster with matching PostgreSQL 19 tools available for recovery. Include WAL, tablespace targets, permissions, configuration and dependencies. Capture every authoritative media tree, including unreferenced files, separately under the same cutoff. Inventory relative path bytes, type, size, ownership, mode, ACLs, link targets and SHA-256 of each regular file before and after copy. Reject unaccounted links, special files, exclusions or path collisions. Require exact manifest agreement. If absent, seal the verified root and parent identities, absence checks and zero references in all nine upload fields. Seal the originals and first copy read-only. Never start either.
2. Materialize a **second**, writable Darwin working copy matching the exact build, locale and extensions on an isolated operator-only system. A physical copy inherits the source system identifier. Verify distinct storage, process and mount identities with no path to originals. Inspect and remap every external reference including `pg_tblspc`, WAL, included/auto configuration, socket, PID, logs, libraries, hooks, archive commands, subscriptions and recovery settings. Reject untrusted executable content or unexplained recovery signals. No network, providers, apps, other clients or access to the original storage. Use an empty private socket directory and the approved existing access method only. If isolation or compatible access is unavailable, stop.
3. Start only that copy with the matching `pg_ctl -D "$COPY_DATA" -o "-c listen_addresses='' -c unix_socket_directories=$COPY_SOCKET -c unix_socket_permissions=0700" -w start` using a controlled simple socket path. Pin libpq to this socket, database, port and operator identity with no fallback, service file or inherited passfile. Verify effective paths, identity, build, no TCP, zero other writers or prepared work, ledger, four collision groups and media references. Record sequence values and `is_called` before and after dump. In one persistent `psql -Xw -v ON_ERROR_STOP=1` session run
   ```sql
   BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
   SELECT pg_export_snapshot();
   ```
   Keep that transaction open for the inventory and dump. Use its returned identifier as `SNAPSHOT` in a second controlled session with identical routing.
   ```sh
   pg_dump -w --format=custom --snapshot="$SNAPSHOT" --file="$NEW/chaadbaad.dump"
   pg_restore --list "$NEW/chaadbaad.dump" >"$NEW/toc"
   shasum -a 256 "$NEW/chaadbaad.dump" "$NEW/toc" "$NEW/media.manifest" >"$NEW/SHA256SUMS"
   shasum -a 256 -c "$NEW/SHA256SUMS"
   ```
   Validate nonzero sizes, complete TOC, reviewed ownership/ACL mapping and trusted content. Compare the snapshot's inventory, relationships, media and sequence state to the cutoff. End the export with `COMMIT` on success or `ROLLBACK` on error. Verify working-copy identity again before `pg_ctl -D "$COPY_DATA" -m fast -w stop`. Confirm clean exit. Independently seal the logical backup, manifests, catalog, timings and checksums. Preserve both recovery formats. Any doubt about writes, seal or completeness requires a fresh coordinated recovery point.

## 4. Restore first, then authorize migrations

First run this sequence on a distinct recovery project. Repeat from the same verified backup on a separate, approved candidate with new identifiers and passwords. No shared volume, stale target, restart, repair in place or automatic handoff to development.

1. Stage only the four reviewed historical files in a clean read-only input directory. Use a dedicated local Docker socket, isolated client config and clean environment with no dotenv, overrides or remote context. Require the pinned Linux ARM64 PostgreSQL digest and the verified matching backend image, offline. Recheck capacity, encryption, backup identities and every digest from the independent seal. Start the recovery clock at first backup access.
   ```sh
   project="cbhist-$(openssl rand -hex 12)"
   model="$STAGE/restore.compose.yml"
   docker compose --env-file /dev/null -p "$project" -f "$model" config --format json
   ```
   Require exactly `restore-db`, network none, no ports or restart, and no existing resources with this project, either volume name or the intended container name. Then run
   ```sh
   docker compose --env-file /dev/null -p "$project" -f "$model" create --pull never --no-build
   db=$(docker compose --env-file /dev/null -p "$project" -f "$model" ps -aq restore-db)
   ```
   Resolve one full container ID. Inspect it and both new local, option-free volumes by ID/name and project labels before start. Require the pinned image, UID/GID 999, no capabilities, no new privileges, no logs or cores, read-only root and stage, only fresh project data and socket mounts. Restrict daemon custody. Any other UID 999 peer on the socket could act as postgres even on a read-only mount.
2. Run `docker start "$db"`. Wait up to 30 seconds for `docker exec "$db" pg_isready -U postgres`. Use the following query, verify the new system identifier differs from **all** retained and prior clusters and record it as `system_id`. Require the project name, expected historical data directory, empty listen addresses, private socket, stock databases only, no HBA errors or TCP response.
   ```sh
   docker exec "$db" psql -XwAt -U postgres -d postgres -c "SELECT system_identifier, current_setting('cluster_name'), current_setting('data_directory'), current_setting('listen_addresses'), current_setting('unix_socket_directories') FROM pg_control_system()"
   ```
3. Use a private nonlogging supervisor to pass **binary stdin** to the following command. Frame two distinct random 64-character lowercase hex password lines (migration then application, LF each), followed immediately by the exact reverified custom archive. Bind those bytes to the approved digest before sending. Keep credentials out of argv, rendered configuration, history and files in the checkout. Require exit 0 and successful delivery. Quarantine on any error.
   ```sh
   docker exec -i "$db" sh /stage/restore.sh "$project" "$system_id"
   ```
   [Restore](../../deploy/historical/restore.sh) creates `chaadbaad` from template0, checks both locale versions, restores under SCRAM as non-superuser `cb_migrate` in one transaction and protects the ledger. `cb_app` lacks CONNECT and is denied by HBA. Verify both denials, missing and wrong migration credential rejection and schema ownership.
4. Restore media separately to a new encrypted destination. Recompute the complete manifest including metadata, verify file readability and reconcile all nine fields and unreferenced files or verified absence. Compare fresh archive and target re-dump using the CB-INT-002C-R parity method. Require exact COPY columns and row multisets, UTC instants for confirmed timestamptz, keys, relationships, every sequence and DDL, indexes, validated constraints, extensions and explicit collations except reviewed ownership remapping. Compare Darwin and Linux lower/upper identity keys, equality, username/email precedence, EN/NE search, order and pagination. Investigate new differences. Recompute counts from the fresh seal. The old 889 rows and empty media are historical observations only.
5. Use the same verified backend source and lock as the approved migration inventory. Run the following once with `phase=check` and only after independent parity, recovery time and owner sign-off with `phase=apply`. Feed only the migration password line on private stdin each time. Set `backend_id` to the verified immutable image ID. Verify the socket volume still belongs exclusively to this project before each attachment.
   ```sh
   docker run --rm -i --pull=never --platform linux/arm64 --network none --read-only \
     --user 10001:999 --cap-drop ALL --security-opt no-new-privileges --log-driver none \
     --ulimit core=0:0 --tmpfs /tmp:rw,nosuid,nodev,noexec,mode=1777 \
     --mount "type=volume,source=${project}_historical-socket,target=/var/run/postgresql,readonly" \
     --mount "type=bind,source=$STAGE,target=/stage,readonly" \
     "$backend_id" python -I -B /stage/migrate.py "$phase" "$project"
   ```
   [The gate](../../deploy/historical/migrate.py) checks the exact 47 entries and nine forward nodes, database route, locale and ACLs. It runs the frozen username/email and assigned Khalti pidx/reference checks before any migration. Require zero groups and affected rows. End the recovery timer after successful pre-migration checks and media verification. Apply rechecks, invokes the pinned migration entry point, then requires 56 entries, zero pending and four clean checks. A failure can leave partial forward work. Preserve it isolated and restart recovery on fresh storage.

## 5. Acceptance, holds and reopening

Reconcile old row projections, inventory, payment allocations, bookings, tracking and token history. Confirm only approved changes including legacy OTP hash retirement and the exact framework sequence increments justified by inserted rows. Require Django checks, dry-run migration drift, application schema ownership by cb_migrate, scoped runtime DML and sequence usage, read-only migration ledger and denied DDL/role changes. Keep dispatcher, callbacks, providers and web off. For runtime tests only, with no target sessions, execute as isolated postgres on database postgres

```sql
CREATE DATABASE cb_runtime_probe TEMPLATE chaadbaad;
REVOKE ALL ON DATABASE cb_runtime_probe FROM PUBLIC;
GRANT CONNECT ON DATABASE cb_runtime_probe TO cb_migrate, cb_app;
```

Verify successful and denied runtime operations, compatible sign-in, refresh and rejection of revisionless tokens on that disposable clone. Use synthetic identities for mutations. Require matched client/device evidence for re-sign-in, fresh reset and provider return handling on an isolated synthetic stack. Never send mail or contact providers during validation.

| Proposed responsibility | Evidence and action limit |
| --- | --- |
| Product Owner coordinates a named inventory custodian | Demonstrate the placed order's guarded transition returns `409 review_required` on the isolated clone and preserves stock and status. Reconcile original line quantities against authoritative reservation, movement and physical inventory records. No inferred reservation, release, consumption or cancellation. |
| Product Owner coordinates a named financial reconciliation operator | Preserve the initiated eSewa attempt, identifiers, amounts, allocations and absence of receipt. Require authoritative provider records matched to attempt, currency, amount and orders. No browser-return inference, replay, settlement or refund. |

Record each open case privately with evidence provenance, operator, next review and escalation deadline. The owner may coordinate both. Keep both held until separately authorized, evidence-backed disposition. Escalate any change since rehearsal or new hold before opening.

Require independent QA, Security, Code Review and owner acceptance of recovery evidence and a separately approved persistent runtime, authenticated routes, media mapping, backup and rollback plan. **This one-use stage has no production restart or promotion path.** Qualify a separate runtime attachment and restart procedure against the sealed candidate before scheduling cutover. Never bypass its startup guard. Verify target identity and parity again. With maintenance still active, prove the old system remains fenced, route only to the accepted target and check private health. Record the first possible write time before enabling any writer. Reopen only on owner instruction. Account for queued callbacks and recovery jobs via approved deduplicated handling, then enable authorized workers separately. Monitor health, errors, queue age, media misses, hold state and data drift. Fence immediately on unexplained changes.

## 6. Recovery and rollback

- **Before any possible target business write** — maintain ingress closure. Isolate the candidate, prove zero target business writes including uploads, callbacks and background jobs, and compare the old database and media to the cutoff seal. Require an owner-approved secure legacy recovery path covering old OTP material, sessions, broad trust and matched application revision before restoring any route. Verify identity, supervision and configuration against the saved state, start privately, verify health and parity, switch both routes together, obtain owner reopening approval, then resume authorized supervisors individually. If the source cannot be safely reopened, stay closed and recover forward from the sealed copies.
- **After any possible write or uncertain boundary** — fence both sides and preserve the target database and media together. Inventory and reconcile all commits, sequences, file creations, replacements, deletions, callbacks, payments and queued work since cutoff. Require separately tested lossless replay or forward correction, new recovery verification, independent review and owner sign-off before routing. Never restore over either side, blindly reverse migrations or point clients at a stale source.
- Retain the fenced originals, encrypted backups, hold records and approvals. Confirm at least 30 days after successful cutover with the owner. Require successful recovery, reconciliation, retention expiry and separate itemized approval for any retirement or cleanup.

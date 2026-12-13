# Historical data cutover plan

**Trusted-owner development only. Actual maintenance and cutover remain blocked.** CB-INT-002C-R qualified the retained MVCC archive on Linux ARM64 PostgreSQL 19.0 with UTF8, libc `en_US.UTF-8` and recorded and actual version `2.41`. The owner accepted the observed presentation ordering differences for that rehearsal. Its 47 → 56 migration, identity, search, privileges and two preserved holds are evidence for this procedure. Later commits and media are outside that snapshot.

Keep [fresh development](../../docker-compose.yml) on its own C-locale volume. Its normal startup migrates immediately. Never overlay the [one-use historical stage](../../deploy/historical/restore.compose.yml) on that project, point development at the restore, change locale in place, refresh the version to hide drift or run seeds. The stage cannot serve traffic. [Preparation record](../tasks/CB-INT-002C-P-cutover-preparation.md) · [Migration inventory and reversal guards](../tasks/CB-INT-001-integration-migration-rehearsal.md)

## 1. Owner go/no-go before maintenance

Require separate written authorization for every operational phase below. Record the exact scope, responsible people, limits, evidence and abort authority privately. Stop on any mismatch, unknown writer, unrelated workload, unapproved storage, administrator requirement, new OS identity, authentication change or unresolved recovery risk. Escalate through the Technical Lead. No fallback to a live snapshot.

- Confirm zero loss of committed database and media changes through cutoff. Require recovery within 60 minutes from first access to the sealed backup through verified pre-migration database **and media** recovery. Measure total outage from closing ingress, backup duration, recovery, migration and acceptance separately. The proposed window is 120 minutes including 30 minutes reserved for rollback. At or before minute 90 decide whether all forward checks and approvals fit. If readiness is uncertain, stop forward work sooner. Preserve the reserve and invoke only the approved safe rollback path. At any missed target keep maintenance, escalate and require an explicit recovery decision. Never sacrifice committed data to meet a deadline.
- Name the owner, independent witness, backup/key custodian, source and media operators, restore operator and routing/rollback authority. Confirm the two hold assignments below. Approve the cold method only after a successful disposable end-to-end recovery and rollback drill on the intended boundary. The [synthetic qualification](../tasks/CB-INT-002C-Q-runtime-qualification.md) exercises a small Linux fixture. Require representative timing including human gates, actual storage, Darwin recovery, routing and rollback before accepting the window.
- Seal the source host, OS account, version/build, cluster system identifier, data and configuration paths, role, database, socket, ports, launch agent label, plist, KeepAlive state, app revision, effective settings, every upload root and its parent, links and storage identities. Inventory the other retained environment separately. Identify exact old and new routes, ingress controls, callback queue and supervisors. Require exclusive authority over the entire covered cluster and volumes.
- Verify private encrypted backing and free space for originals, cold seal, working copy, logical backup, media, Docker VM, recovery and target volumes plus growth. The final storage destination and acceptance of any same-disk risk are separate open owner decisions. Local volumes, snapshots and copies on the same disk can fail together through device loss, filesystem corruption or operator error. Retention alone cannot meet the recovery objective. Confirm key recovery independently. Use new owner-only directories (0700), files (0600), restrictive ACLs, `umask 077`, no traces, core dumps, synced folders, inherited credentials or shared logs. Keep raw manifests, paths, errors and data private. Sign the run manifest and store its digest separately.

### Owner decision sheet

**Default NO-GO.** Use a private copy per run. Every row needs a named accountable operator, independent witness, UTC timestamp, evidence location and digest, and explicit PASS. Blank, failed, expired or disputed entries stop the run. Record run ID, revision, phase, GO or NO-GO, expiry and owner signature. GO applies only to the named phase. This [synthetic readiness record](../tasks/CB-INT-002C-A-activation-readiness.md) grants no operational authority.

| Before scheduling | Owner must record and verify |
| --- | --- |
| Storage and custody | Exact source, media, encrypted cold and logical destinations, Darwin scratch, Docker VM, recovery and candidate volume IDs, failure domains, measured free/required bytes and growth, ACLs and independent key retrieval. Select an independent copy. Document and accept or reject every shared-disk exposure explicitly. Sole same-device storage leaves common loss unresolved. Retain at least 30 days after success and through all holds. |
| Staffing | Name owner, independent witness, backup and key custodian, native DB and media operators, restore and Docker operator, ingress and callback custodian, timekeeper, abort and rollback authority and escalation contacts. Assign inventory and finance holds individually with evidence owners and deadlines. Confirm availability through rollback and sole writer custody. |
| Recovery and window | Sign zero committed DB and media loss through cutoff, recovery ≤60 minutes from first sealed access through verified pre-migration DB and media, UTC maintenance start and end, decision by +90 minutes, ≥30 minutes reserved, total ≤120 minutes. Record earlier stop time if remaining work threatens reserve. A missed objective requires continued closure and an explicit recovery decision. |
| Representative rehearsal | Record approved synthetic row/file counts, size distribution, growth, largest files, peak concurrency, callback backlog, slow clients and lock waits against expected workload. On the intended encrypted Darwin and Docker boundary time one continuous exercise including human handoffs, cold copy, Darwin recovery and export, Linux restore, media, preflight, migration, device routing, drain and verified secure fallback. Require monitored zero loss, no unresolved events, all clocks met and original custody maintained. Never sum independent samples. |
| Security and approvals | Bind exact images, backend and matched client, seals, route and storage map, reviewed secure rollback proof, QA Pass, Security Clear, Code Review Approve and owner acceptance. No open Critical or High or unmet required check. |

Record **separate** authorizations with scope, IDs, time limits, recovery action and stop authority for maintenance and fence, original shutdown and cutoff, copy and recovery, candidate migration, grant and enrollment, socket preparation, private runtime start, route opening, each writer and any rollback. Require witnessed outputs from the prior phase and recheck the clocks before each decision. At routing record the last proven no-write boundary and the first possible write in UTC. Keep evidence and authorizations outside the checkout.

## 2. Establish and monitor operational quiescence

The owner accepts operational quiescence for this trusted, development-only maintenance design. It assumes a cooperative sole operator, trusted host and Docker administrators, no adversarial local code and continuous custody. Stop if any assumption fails. The observed native postmaster, Django process and operator share a UID. That UID can restart a service, rewrite HBA or replace a directory. Peer authentication, chmod, renames, file flags, role revocation, a read-only session, a process list or matching checksums alone cannot prove exclusion.

1. Put HTTP, admin, devices, uploads and callback ingress in maintenance. Drain accepted work. Durably account for in-flight provider events and upload jobs with deduplication identifiers. If reliable capture or later reconciliation cannot be guaranteed, stop. Pause web, dispatcher, schedulers, sync tools, shells and other writers with existing owner controls. Record each prior restart policy. Unload only the verified user launch agents, including KeepAlive, with the owner's normal service manager. Plan the database agent's unload together with clean shutdown so it cannot respawn.
2. Immediately before stopping PostgreSQL verify the sealed endpoints, inspect all databases via `pg_stat_activity`, `pg_prepared_xacts`, replication, subscriptions, slots and background jobs. Require no unresolved transactions or writers apart from the named inspection session. Close it. Confirm no writable media handles or alternate storage clients. Require clean shutdown through the approved service control, no listener on any old socket, IPv4 or IPv6 route, no PID or respawn, and no old credential reaching a server. Preserve original configuration and service state.
3. Record an independent witness check of the stopped service, supervisor state, sessions, old endpoints, open handles and storage inventory. Cover WAL, tablespaces, external mounts, links, alternate exports and parents of absent media roots. Run matching `pg_controldata "$SOURCE_DATA"`. Require the sealed identifier and state `shut down`. Record UTC cutoff only after database and media writers have both stopped. Investigate differences since drain.
4. Keep originals untouched under operator custody. Monitor for respawn, reconnection, media changes, alternate writers, VM restart and volume reattachment. Recheck service state and manifests at copy boundaries, before every handoff, before routing and through rollback. Shared UID or daemon access can bypass controls. A hidden writer, automatic restart or transient change between checks can invalidate the seal without detection. A matching marker or checksum cannot prove continuous exclusion. Any gap, unexpected activity or mismatch invalidates the cutoff. Stay closed, preserve evidence, reconcile and require a fresh coordinated seal. Do not change source authentication, elevate privileges or improvise a live copy.

## 3. Fresh coordinated recovery point

Use an isolated, allowlisted tool environment. Variables below stand for privately attested absolute locations or identifiers for this run. All commands are future operator steps. Require success of each step and every pipeline member. Do not continue after partial results.

1. Under witnessed quiescence make a complete encrypted cold copy of the clean cluster with matching PostgreSQL 19 tools available for recovery. Include WAL, tablespace targets, permissions, configuration and dependencies. Capture every authoritative media tree, including unreferenced files, separately under the same cutoff. Inventory relative path bytes, type, size, ownership, mode, ACLs, link targets and SHA-256 of each regular file before and after copy. Reject unaccounted links, special files, exclusions or path collisions. Require exact manifest agreement. If absent, seal the verified root and parent identities, absence checks and zero references in all nine upload fields. Keep originals stopped and the first copy read-only. Never boot the backup. Start originals only under the approved rollback procedure.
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
     --mount "type=volume,source=${project}_historical-socket,target=/var/run/postgresql,volume-nocopy,readonly" \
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

## 6. Attach the verified development candidate

The [runtime](../../deploy/historical/runtime.compose.yml) is a separate project. Never restart the one-use initializer. No ports are published. Both services have networking disabled. Only the backend's own loopback can reach the development HTTP listener. This design does not authorize ingress, providers or a worker.

1. Require explicit handoff of the verified candidate after the 56-entry gate, parity, hold review and backup verification. Recheck its recorded project, system ID, volumes, labels, mount paths, image IDs, exclusive socket custody and absence of clients. On that candidate only, using the existing isolated postgres peer session on database postgres, execute `GRANT CONNECT ON DATABASE chaadbaad TO cb_app`. The stage HBA still denies application access. Before shutdown record the directory device and inode with `docker exec "$db" stat -c '%d:%i' /var/run/postgresql` as `socket_identity`. Require UID and GID 999 and mode 0770 or 2770. Stop that container cleanly. Verify exit 0, no active volume attachments, an empty socket directory and matching clean control data. Never change the original server or its authentication.
2. Bind `CB_CANDIDATE` to the sealed restore project, `CB_SYSTEM` to its 19-digit system identifier and `CB_PAIR` to a new 32-byte random lowercase hex identifier. Keep them in the independent custody record. Use exact external volumes named with that candidate prefix and suffixes `_historical-data`, `_historical-socket` and `_historical-media`. Require distinct local option-free volumes, recorded creation times and matching `com.docker.compose.project` labels. Provision media separately during recovery. Its root must be traversable by both service UIDs. Place the verified tree under `uploads`, readable and writable by UID 10001. For verified absence prepare an empty uploads directory. Reject links and verify the complete manifest. Never use the fresh-install media volume.
3. Use the One-time offline enrollment procedure below. Only during initial authorized enrollment, with no other attachments, write the exact output of `printf '%s %s %s\n' "$CB_CANDIDATE" "$CB_SYSTEM" "$CB_PAIR"` to a new regular `.cb-pair` at each of the data and media volume roots, outside PGDATA and uploads. Use exclusive creation and mode 0444 for these non-secret identifiers. Require exact independent readback. Never regenerate markers on restart or derive expected values from mounted storage. A physical clone inherits identifiers. The markers cannot detect copied or altered content. Check the volume and mount inventory against the independent record every time.
4. Stage only the reviewed runtime Compose file, [database guard](../../deploy/historical/runtime.sh), [SQL checks](../../deploy/historical/verify.sql) and [application guard](../../deploy/historical/runtime.py) in a separate read-only directory. Point `CB_KEYS` at an absolute private file outside the project and stage. Supply three distinct 64-character random lowercase hex lines, each LF terminated, in order of restored application password, Django secret and JWT signing key. Use an owner-only parent and restrict read access to the operator and mounted backend. Never mount the migration password. Keep keys stable across restarts. Require offline image IDs, backend source correspondence and dependency verification as in the qualification evidence.
   Stage [socket.sh](../../deploy/historical/socket.sh) separately in `SOCKET_STAGE`. Perform the offline handoff below before creating runtime services.
5. Export only the four reviewed inputs to the isolated client. With a fresh runtime project for first attachment, render and inspect before creation.
   ```sh
   runtime="cbrun-$(openssl rand -hex 12)"
   runtime_model="$RUNTIME_STAGE/runtime.compose.yml"
   docker compose --env-file /dev/null -p "$runtime" -f "$runtime_model" config --format json
   docker compose --env-file /dev/null -p "$runtime" -f "$runtime_model" create --pull never --no-build
   ```
   Resolve and record both full IDs. Check exact pinned images, entrypoints, UID/GID, capabilities, read-only roots, no ports, networks, logging, core dumps or restart policy. Verify no unexpected mounts. Only the DB gets data. Only DB has writable socket access. Both see media read-only with just the backend's uploads subpath writable at `/app/media`. Only backend gets the read-only key file. Reject any other socket user, especially UID 999.
6. Start the inspected database ID. Its private validation server checks the exact approved migration set, locale versions, SCRAM verifiers and privileges before exposing the shared socket. Wait up to 60 seconds for healthy state. Start the inspected backend ID. It verifies the cluster route, media pairing, Django graph and application login before listening. Require healthy state within 60 seconds and both hold checks on an isolated clone. For a planned restart follow the drain procedure below, then recheck custody, storage and the socket before repeating this ordered start on the same IDs. On any mismatch or unhealthy state keep access closed and quarantine for investigation. Never initialize, migrate, reseed, edit identifiers or force crash recovery as a startup fix.

### Drain the private development backend

1. Close ingress and pause other writers first. Keep PostgreSQL and media available. Record active requests, uploads, callback identifiers and their expected outcomes privately. Before signaling, confirm the healthy, inspected backend ID, revision, PID 1 and the absence of unrelated clients. Keep ingress closed until explicit reopening.
2. Use `docker stop --time 20 "$backend_container_id"` on the identified backend alone. This is the tested development stop budget. SIGTERM starts the drain. New requests reaching the admission check receive 503 and the loopback listener closes. Existing requests that already passed admission can finish. An idle socket has a five-second inactivity timeout. This does not bound total operation time. Slow clients or a blocked database can exceed the stop budget. Do not restart the service to test readiness during maintenance.
3. Require exit 0, no OOM kill, no forced signal or restart, no remaining application connections or prepared work and no unresolved accepted operation. Inspect container state and scoped events. A successful Docker CLI status alone is insufficient. For each accepted update verify the authoritative row and its file reference, exact path and digest against the request and media inventory. Account for replacements, deletions, duplicate or orphan files, late requests and provider work. A database transaction cannot roll back a file write. A missing response does not prove failure. On uncertainty keep access closed, preserve both stores and reconcile before any retry, rollback or reopening.
4. Only after reconciliation stop the database with at least 60 seconds of grace. Require exit 0, no OOM kill, the correct system identifier, clean control state and successful read-only socket handoff. Verify database and media parity again after startup. If any target write was possible, apply the post-write recovery rule in section 7.

The [R5 qualification](../tasks/CB-INT-002C-Q-runtime-qualification.md) covered a healthy running backend with one in-flight synthetic profile upload. The activation drill adds two concurrent uploads and an idle third request. Startup interruption, prolonged locks, full-size transfers and live callback capture remain operational gates.

### One-time offline enrollment

For step 3 above, use only a fresh verified candidate. Historical use requires a new signed authorization identifying this candidate, all three volumes and exact allowed mutations. Exclude originals, backups, recovery projects and existing runtimes. In the custody record capture data and media root device/inode pairs as `data_identity` and `media_identity` using `stat -c '%d:%i'` at provisioning, plus `socket_identity` while the restore is running. Require data root 999:999, media root 10001:10001, uploads owned by 10001 and the complete independent inventory. Keep `pg_id` and `backend_id` pinned as in section 4. Stage only [enroll.sh](../../deploy/historical/enroll.sh) in `ENROLL_STAGE`.

Before **every** attachment follow the custody checks under Offline socket handoff below. Also match the independent system ID and clean control state, media digest and stopped restore exit, verify no other attachments except recorded stopped containers, and recheck after detachment. Use the isolated client. The PostgreSQL image must have no extra persistent mounts.

```sh
historical_marker() {
    case "$1" in
        preflight|check) access=',readonly' ;;
        enroll-once) access='' ;;
        *) return 1 ;;
    esac
    case "$2" in
        data) target=/var/lib/postgresql user=999:999 image="$pg_id" identity="$data_identity" ;;
        media) target=/app/media user=10001:10001 image="$backend_id" identity="$media_identity" ;;
        *) return 1 ;;
    esac
    docker run --rm --pull=never --platform linux/arm64 --network none --read-only \
      --user "$user" --cap-drop ALL --security-opt no-new-privileges --log-driver none \
      --ulimit core=0:0 --tmpfs /tmp:rw,nosuid,nodev,noexec,mode=1777 \
      --mount "type=volume,source=${CB_CANDIDATE}_historical-$2,target=$target,volume-nocopy${access}" \
      --mount "type=bind,source=$ENROLL_STAGE,target=/stage,readonly" \
      --entrypoint sh "$image" /stage/enroll.sh "$1" "$2" "$identity" \
      "$CB_CANDIDATE" "$CB_SYSTEM" "$CB_PAIR"
}
```

Run `historical_marker preflight data` then `historical_marker preflight media`. Only after both succeed and the witness confirms the authorization, run `historical_marker enroll-once data` then `historical_marker enroll-once media`. Run `historical_marker check data` then `historical_marker check media` on separate read-only attachments. Require exit 0 each time. Independently compare both exact markers, ownership, single link and 0444 mode. Record consumption of the one-time approval externally. Two volumes cannot be enrolled atomically. Quarantine any partial, interrupted or repeated enrollment. Never complete, remove or replace a suspect marker. Only read-only checks are permitted for later starts.

### Offline socket handoff

The restore image supplies the initial directory ownership. Its initializer tightens permissions. A later default Docker attachment can copy image metadata onto the empty volume. In the isolated control this changed 0770 to 3777. Use `volume-nocopy` on every subsequent socket mount, including diagnostic tools. Never accept world access, clear stale contents or change ownership to force startup.

Before each helper invocation match the full stopped restore ID, image, project and volume labels, exact external name, creation time, local driver without options and mount source against the independent record. Confirm zero running attachments. Recheck the database and media volumes as well. Once runtime containers exist also compare both full IDs, images and exact mount map with the original inspection. Require continuous exclusive control of the daemon. A named mount can create an absent volume. Stop on missing storage, identity drift or any doubt.

Only for a fresh, explicitly authorized synthetic candidate or a separately owner-authorized historical candidate after witnessed offline enrollment, run `historical_socket_handoff prepare` once. Record the exact socket identity and consume this permission externally before invocation. The helper cannot infer authorization or prior use from mode 0770. Use the verified pinned PostgreSQL image ID as `pg_id`. The helper requires an empty directory with the original device and inode and UID/GID 999 with starting mode 0770 or 2770. It sets exactly 0770, clearing special bits, and checks the result. The following function assumes the isolated Docker client environment from section 4.

```sh
historical_socket_handoff() {
    case "$1" in
        prepare) access='' ;;
        check) access=',readonly' ;;
        *) return 1 ;;
    esac
    docker run --rm --pull=never --platform linux/arm64 --network none --read-only \
      --user 999:999 --cap-drop ALL --security-opt no-new-privileges --log-driver none \
      --ulimit core=0:0 --tmpfs /var/lib/postgresql:rw,nosuid,nodev,noexec,mode=0700 \
      --mount "type=volume,source=${CB_CANDIDATE}_historical-socket,target=/var/run/postgresql,volume-nocopy${access}" \
      --mount "type=bind,source=$SOCKET_STAGE,target=/stage,readonly" \
      --entrypoint sh "$pg_id" /stage/socket.sh "$1" "$socket_identity"
}
```

Require exit 0 and `socket verified 999:999:770 empty`. Use `historical_socket_handoff check` on a separate read-only attachment immediately after preparation, before each database start and after each database shutdown. Repeat the resource checks above at every boundary. On failure quarantine and investigate. Never rerun preparation as a repair. Startup independently rejects unsafe mode, wrong ownership and stale contents.

### Optional local Expo access

Default recovery and private acceptance leave the host listener absent. The [foreground adapter](../../deploy/historical/expo.py) is a separate, owner-approved **iOS Simulator smoke path** on a trusted single-user Mac. PostgreSQL stays socket-only. Both containers remain network-disabled. The operator runs fixed Docker exec requests into the backend loopback with no daemon socket mounted and no new service, forwarding rule or port publication. The host process has Docker authority. Every local process that can reach loopback can attempt API calls. Plain HTTP and header filtering provide no local client authentication. Require sole host and daemon custody, no untrusted processes, browser sessions, port sharing, relays, remote development, proxies, debug capture or external connectivity. Otherwise stop. No LAN, Android alias, physical device, Expo Web or tunnel.

1. First prove the matched client on disposable synthetic storage. Use a clean simulator with empty SecureStore and an isolated, dependency-verified mobile tree without dotenv files. Keep external media, telemetry and providers blocked. Verify the approved adapter hash, absolute operator home, local Docker Desktop binary and socket, private scratch, Python and empty port 18080. Recheck both full IDs, images, health, mount map, stage bytes, no other clients, independent pairing and custody. Record the backend's exact inspected `State.StartedAt` as `backend_started`. Reject any restart or changed epoch. No fallback endpoint.
2. **Before binding**, require the reopening gate and owner route authorization for the exact candidate and users. Fence all earlier routes. Record possible writes now. Even a failed login can update throttles. Sign-in, refresh and logout change token records. This ends eligibility for pre-write fallback.
3. Run the reviewed host file in the foreground with a clean operator environment, cores disabled and no tracing. Keep the adapter out of every mounted stage. Require the ready message and verify the sole new listener is IPv4 `127.0.0.1:18080` owned by this PID. Stop on any mismatch.

   ```sh
   python3 -I -B "$ADAPTER/expo.py" open-local "$backend_container_id" "$runtime" \
     "$CB_CANDIDATE" "$CB_SYSTEM" "$CB_PAIR" "$backend_started"
   ```

4. From the isolated mobile tree set `EXPO_PUBLIC_API_URL=http://127.0.0.1:18080` for the matched client process only. For a synthetic simulator drill use `EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 EXPO_PUBLIC_API_URL=http://127.0.0.1:18080 ./node_modules/.bin/expo start --localhost` in a clean environment without host overrides. Keep the independent egress block. The pinned CLI rejects combining the two host flags and selects LAN for `--offline` alone. Verify the effective base URL and Metro binding before use. Do not edit shared environment files. For private data require a separately approved client without development logging or inspection. Verify health, unauthenticated profile rejection, sign-in, correct account, refresh rotation, logout and old refresh rejection. Reconcile issued and revoked tokens. Logout alone does not invalidate every access token.
5. Only exact GET paths `/api/health/`, `/api/auth/profile/`, `/api/festivals/`, `/api/festivals/today/` and JSON POST paths `/api/token/`, `/api/token/refresh/`, `/api/auth/logout/` are admitted. No query strings, raw proxy, media, upload, reset, admin, payment, callback or AI routes. DEBUG remains false. Screens requiring any other route or file must remain unavailable. Only the synthetic HTTP transport has been exercised. Full application and device approval remain outstanding.
6. Stop client requests, signal the recorded gateway PID with SIGTERM or foreground Ctrl-C, require exit 0, no remaining listener, client connection or exec work, then follow the private drain. The gateway limits concurrency to four and closes excess connections. It allows three seconds for input, 8 KiB JSON bodies, 1 MiB responses, two seconds for inspection and seven for exec. None guarantees transaction completion. On lost response, nonzero exit, uncertain dispatch or daemon drift keep the route closed, preserve evidence and reconcile before any retry. A timed-out CLI may leave server work running. Never restart automatically.

### Callback and stalled-work reconciliation

- Before maintenance require a separately proven durable, private ingress journal or an authoritative provider export covering every event across the outage with overlapping before/after watermarks. Record gateway, merchant, stable event ID, receipt time, attempt and payload digest. Secure the original evidence separately. Missing IDs, gaps, untrusted timestamps or unavailable proof block advancement. Keep browser returns, workers and provider calls disabled during drills.
- Group by gateway, merchant and event ID. Mark identical repeats against the first record. Quarantine differing bytes for the same ID, ambiguous references and out-of-order conflicts. Match each distinct event to one stored attempt and authoritative provider status, canonical transaction UUID or assigned pidx, unique provider reference, currency, exact amount in provider units, allocations, orders and existing receipts. Compare opening plus arrivals against unique dispositions, duplicates and unresolved counts. Have finance and the witness sign the terminal watermark and exception list. Preserve both historical holds. A return URL, callback or timeout cannot authorize settlement. No raw replay, refund or inferred stock change. Only separately approved idempotent processing may resume. Recheck one effect per attempt, receipt uniqueness and hold state afterward.
- For startup interruption, stalled database locks, slow uploads or missing replies close admission first. Observe active requests, transactions, blockers, prepared work and file handles privately. Keep DB and media available. If work cannot drain within budget, stop forward progress and escalate before sending a timed stop. Do not force termination or retry to discover the outcome. Compare pre/post rows, token issuance, sequences, references, manifests and digests. Preserve orphaned or replaced files. An HTTP 500 or a clean process exit alone settles nothing. Any gap invokes section 7.

### Reopening gate

Require independent QA, Security, Code Review and owner acceptance of recovery evidence, authenticated routes, media mapping, backup and rollback plans before scheduling maintenance. With maintenance still active, prove the old system remains fenced, route only to the accepted target and check private health. Record the first possible write time before enabling any writer. Reopen only on owner instruction. Account for queued callbacks and recovery jobs via approved deduplicated handling, then enable authorized workers separately. Monitor health, errors, queue age, media misses, hold state and data drift. Fence immediately on unexplained changes.

## 7. Recovery and rollback

**Legacy route closed by default.** Private database fallback in R5 proves data availability only. No secure legacy application route is approved. Before scheduling, identify and hash the exact compatible old application, schema, dependencies, authentication configuration and client. On a disposable isolated copy prove restricted DB authentication with no broad trust, denied alternate endpoints, least privilege, retired legacy reset verifiers, rejected old sessions and access/refresh tokens, independent signing material, fresh sign-in and recovery, preserved holds and reconciled database and media. Test the paired route switch and its reversal with senders disabled. Require Security, QA, Code Review and separate owner authorization for any hardening, key changes and reopening. Never edit the original to make the drill pass. If the matched legacy build cannot enforce these protections, stay in maintenance. Require a separately reviewed and timed secure recovery-forward plan before scheduling. Do not count a private server restart as a recovered client service.

- **Before any possible target business write** — maintain ingress closure. Isolate the candidate, prove zero target business writes including uploads, callbacks and background jobs, and compare the old database and media to the cutoff seal. Require an owner-approved secure legacy recovery path covering old OTP material, sessions, broad trust and matched application revision before restoring any route. Verify identity, supervision and configuration against the saved state, start privately, verify health and parity, switch both routes together, obtain owner reopening approval, then resume authorized supervisors individually. If the source cannot be safely reopened, stay closed and recover forward from the sealed copies.
- **After any possible write or uncertain boundary** — fence both sides and preserve the target database and media together. Inventory and reconcile all commits, sequences, file creations, replacements, deletions, callbacks, payments and queued work since cutoff. Require separately tested lossless replay or forward correction, new recovery verification, independent review and owner sign-off before routing. Never restore over either side, blindly reverse migrations or point clients at a stale source.
- Retain the fenced originals, encrypted backups, hold records and approvals. Retain backups for at least 30 days after successful cutover and longer while needed for recovery, investigation or holds. Require successful recovery, reconciliation, retention expiry and separate itemized approval for any retirement or cleanup.

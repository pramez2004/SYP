# CB-INT-001 — Integration audit and migration rehearsal

## Scope and baseline

| Field | Record |
| --- | --- |
| Date and owner | 2026-12-11 Nepal time. Product Owner sponsors the task. Primary Codex Coordinator `/root` acts as Technical Lead and sole writer. |
| Workflow | High-risk. Acceptance requires the exact nine-migration inventory, fresh isolated PostgreSQL historical proof, a future upgrade and recovery runbook, configuration and five-role acceptance matrices, and independent review. |
| Authorized writes | This file and ignored `.vscode/evidence/CB-INT-001/`. Exact review candidate has this one untracked document. Keep the index empty. |
| Boundaries | Track only the audit and plan. Existing databases, real credentials, external providers, deployment, source changes, commits, pushes, CB-INT-002 execution and Phase 2 are outside this assignment. |
| Baseline | Clean branch `main`, index and worktree at `f5085a569a1c905fac6bb65f6dbd47ef73f82485`. `origin/main` and a fresh unauthenticated `git ls-remote origin refs/heads/main` matched. |
| Pre-Phase 1 graph | `2b3d7383ed00e1fb3d5830fe657e04ef9394a67d`, parent of the first Phase 1 migration commit. Git comparison shows 17 original project migrations preserved byte-for-byte and nine additions. Counts including framework migrations are 47 and 56 with the pinned CI dependencies. |
| Independent audit | Native Architect reviewed schema and contracts. DevOps reviewed runtime setup, isolated topology and recovery. QA independently verified predecessor evidence and planned role journeys. All three assignments were read-only. |
| Write slot and review evidence | See [slot record](../../.vscode/evidence/CB-INT-001/write-slot.json) and [candidate snapshot](../../.vscode/evidence/CB-INT-001/candidate.json). The coordinator recorded acquisition before writing. Review dispositions and later approval belong to the task thread and evidence directory, outside the implementation digest. |

### Phase 1 predecessor verification

The exact ten-path CB-OPS-001 snapshot reconstructed from the published Git blobs and modes against `6c52f00e1204544d2e3f4541b78b596cef06c330` is `4f680171bb799a52c5817f3c519bdd63fb5fdb4eaa23ccd651ef02d9406272d4`. Independent QA matched all 83 acceptance-manifest artifacts and 45 CB-SEC-004 predecessor artifacts, and verified the hosted attempt 1 evidence was preserved. The latest predecessor slot was Available.

| Artifact from `.vscode/evidence/CB-OPS-001/` | SHA-256 independently matched |
| --- | --- |
| `acceptance-manifest.json` | `927eadc208e108f3e8c513197cf2840cb7b7cf3160b1d36e968a46ff8c6ee61b` |
| `authorized-push/push-verification.json` | `a45ccbe6de13073a14755d3dc59352b9321a6bc47f5b206b1efe9d54d1e38c16` |
| `hosted-verification/attempt-2/verification.json` | `06b4b42861295b85f1e2e4319f6e25348903f8b8f9fc25c5bf236d5ffe5a1c93` |

Hosted run `48739292507` attempt 2 passed four jobs on Ubuntu 24.04 AMD64. PostgreSQL 16.15 passed 313 tests with zero skips and 56 applied migrations. SQLite passed 224 with 89 documented PostgreSQL-only skips. All 14 isolation checks passed. Mobile passed 81 maintained tests with zero failures or skips, TypeScript passed, EN and NE had 1,004 keys each, and AsyncStorage was pinned to 2.2.0. The configuration job checked filenames, ignore rules and synthetic worker Compose rendering. The hosted verification was reused. [Predecessor task record](CB-OPS-001-automated-ci-quality-gates.md)

## Integration audit

| Area | Cutover requirement and observed behavior |
| --- | --- |
| Backend and mobile | The Django/DRF API serves PostgreSQL-backed role and object contracts. Expo calls the same API from Expo Go via the configured base URL. Compose starts the database only. Deploy the backend and reset worker from the same revision and pair them with the compatible mobile client. [API mounts](../../backend/config/urls.py) · [Expo manifest](../../mobile/package.json) · [API client](../../mobile/src/services/apiClient.ts) |
| Auth, JWT and recovery | Access and refresh require a matching account revision. Legacy tokens receive 401 and require sign-in. Credential and relevant account changes revoke older sessions. Reset uses an opaque challenge ID and six-digit text code, neutral acknowledgement, database-backed limits and a separate dispatcher. Retired proof requires a fresh reset request when service resumes. Keep Django, JWT signing and verifier configuration consistent across compatible web and worker processes. [Session tokens](../../backend/apps/authentication/session_tokens.py) · [Recovery](../../backend/apps/authentication/recovery.py) |
| Catalog and checkout | Authorized sellers manage their shops and products. Buyer checkout uses server cart revision and a UUID `Idempotency-Key`. Stale review requires reviewing the current cart. Intent lookup, abandon, Khalti initialization and wallet resume are separate. Recover the same intent after a lost response or restart. Historical purchases keep their associations and have no new checkout linkage. [Order routes](../../backend/apps/orders/urls.py) · [Order views](../../backend/apps/orders/views.py) |
| Wallet reconciliation | eSewa and Khalti settlement binds trusted provider responses to the existing attempt, reference, amount, currency and linked orders. Browser return alone cannot settle. Historical records can have valid preserved bookkeeping alongside insufficient evidence for fulfillment. Late, mismatched or cancelled settlement can require a review receipt. Preserve attempts, order allocations and raw history. Fence callbacks during migration and record unresolved activity for the authorized financial operator. [Provider logic](../../backend/apps/orders/payments.py) · [Payment admin](../../backend/apps/orders/admin.py) |
| Fulfillment and PIN | Stock reservation evidence governs cancellation, release, consumption and completion. Historical unknown reservations and unproven wallet allocation can become action holds. Dedicated shop pickup is seller-controlled. Delivery uses assigned rider transitions and a four-ASCII-digit text PIN. Five established wrong attempts within 15 minutes can return 429 with a retry window. Explicit COD collection is required for COD completion. [Lifecycle](../../backend/apps/orders/lifecycle.py) · [Order views](../../backend/apps/orders/views.py) |
| Pandit | Canonical request identity and Nepal-local intervals, expiring proposal holds, customer confirmation, scoped chat, cancellation and service declaration followed by customer acknowledgement. Protect historical dates and financial claims, and route unresolved commitments to the permissioned historical review hold. Keep booking-only policy. Show historical quotes and completed service value with estimated commission and entitlement. Actual collection and payout are unavailable. [Booking lifecycle](../../backend/apps/pandits/booking_lifecycle.py) · [Booking admin](../../backend/apps/pandits/admin.py) |
| Rider privacy | Location depends on current order assignment, active role and scope, payment and stock eligibility, access revisions and a fresh sample. Current samples have a 30-second eligibility window. Customer gets only the eligible live sample, and other clients receive restricted tracking. Existing rider-profile and event coordinates stay historical. An initialized assignment alone confers no visibility. [Tracking](../../backend/apps/orders/tracking.py) |
| Search and pagination | Stable ordering with PK tiebreakers, opt-in server global search, paginated result metadata and validated continuations. Legacy Pandit no-page list shape remains. Validate that the effective proxy or LAN origin supports next-page URLs and provider return routes. [Server list queries](../../backend/config/list_queries.py) · [Mobile continuation](../../mobile/src/services/fetchPage.ts) |
| Device and demo | Provision Expo Go compatible with the SDK in the pinned Expo manifest. Verify native SecureStore, location, image picker and WebView on phones. Use a trusted network and separate synthetic demo database. Account/seed commands are guarded and can update catalog stock or remove catalog records, so keep seeding out of an existing-database upgrade. [Setup](../../README.md) · [Device checklist](../sprint-5-mobile-test.md) |

### Findings and disposition

| Severity and finding | How to observe and proposed follow-up |
| --- | --- |
| High upgrade gate · Target compatibility unknown | Inspect the explicitly approved target ledger, verify its actual PostgreSQL identity, locale/collation and data on the restored copy, and run the aggregate preflight below. Require zero unresolved forward blockers and an owner-approved queue for application holds. The synthetic cluster used C locale and cannot establish target compatibility. |
| Medium · Setup conflates fresh install and existing upgrade | README's opening setup starts persistent Compose PostgreSQL and runs migrate before later cutover guidance. It also describes older wallet/fulfillment behavior. Sprint 4 steps 7–8 describe older COD checkout and seller completion. Add a fresh synthetic setup path and link the approved existing-database runbook in a scoped follow-up. Treat sprint notes as historical. [README](../../README.md) · [Sprint 4 checklist](../sprint-4-mobile-test.md) |
| Medium · SMTP example and worker readiness | Compare the console-fallback example comment with the dummy backend in runtime settings. Document authenticated STARTTLS and recovery-disabled behavior. Add worker deployment health and queue-age verification in the upgrade plan. `EMAIL_BACKEND` is supported but omitted from the example. `EMAIL_USE_SSL` is consulted by recovery without a runtime env binding. [Example](../../backend/.env.example) · [Runtime settings](../../backend/config/settings.py) · [Worker example](../../deploy/reset-email-worker.compose.example.yml) |
| Medium · LAN database exposure | The development Compose port mapping publishes PostgreSQL without a loopback binding and uses development defaults. Review the host network boundary before device tests. Approve a loopback binding or enforce an equivalent firewall for the LAN session. [Development Compose](../../docker-compose.yml) |
| Low · Stale design reference | The system-design record describes older JWT storage, mail and seed data. Date and correct setup references separately. The live client uses SecureStore for tokens. [System design](../system-design.md) · [SecureStore](../../mobile/src/utils/secureTokenStorage.ts) |
| Low · Shadowed festival viewsets | Several classes are defined twice in the festivals view module. The later definitions serve the router and include the current ordering. No pagination failure was demonstrated. Remove shadowed definitions under a separate regression-checked maintenance task. [Festival views](../../backend/apps/festivals/views.py) |

## Nine-migration inventory

`User` in the dependency column means `swappable_dependency(AUTH_USER_MODEL)`, which resolves to the initial authentication migration. Apply the full Django plan once. The order between independent branches is determined by the plan for the actual applied ledger.

| Application and migration | Direct dependencies | Schema and historical treatment | Blockers, compatibility and recovery |
| --- | --- | --- | --- |
| orders · [0005_wallet_verification_integrity](../../backend/apps/orders/migrations/0005_wallet_verification_integrity.py) | orders `0004_order_assigned_at_order_delivery_otp_and_more`, User | Locks payment writes on PostgreSQL, counts duplicate nonblank Khalti `pidx` and `gateway_ref_id` groups using its frozen whitespace predicate, installs matching partial unique indexes and adds a protected one-to-one reconciliation receipt. Preserves original ledger/allocations. Receipts are created only by current verified flows. | Duplicate assigned values abort the migration. Whitespace-only IDs are excluded, nonblank IDs are opaque. Financial operator must provide authoritative disposition. Receipt presence blocks reversal. Keep current callback/verify/reconciliation code and prefer forward correction or approved fenced restore. |
| orders · [0006_fulfillment_reservation_integrity](../../backend/apps/orders/migrations/0006_fulfillment_reservation_integrity.py) | orders `0005`, marketplace `0002_product_image_url_product_short_description_and_more`, User | Adds nullable line reservation state with positive quantity and product required for tracked state. Adds ORM `PROTECT` to the order, item, tracking and payment history relationships specified in the migration. Existing lines stay NULL and product stock stays unchanged. | Unknown historical stock passes DDL, but release/consume actions may return `review_required`. Stock operator needs authoritative inventory evidence. Reversal locks the item table and refuses any non-NULL reservation. Use compatible lifecycle code. |
| orders · [0007_checkout_identity](../../backend/apps/orders/migrations/0007_checkout_identity.py) | orders `0006`, marketplace `0002_product_image_url_product_short_description_and_more`, User | Adds per-customer cart identity/generation and Checkout with intent, disposition, fingerprint and per-cart uniqueness, durable consumed generation, nullable protected links, one wallet and one order per shop for a checkout, and Khalti initiation shape. Legacy order/payment links and initiation state stay NULL. Preserves legacy allocations. | No historical backfill or forward data guard beyond constraints on the new shape. Reversal refuses any checkout or non-NULL initiation state. Use the matched cart revision and intent client. Keep ambiguous provider acknowledgements for authorized reconciliation. |
| authentication · [0005_location_access_revision](../../backend/apps/authentication/migrations/0005_location_access_revision.py) | authentication `0004_alter_user_role` | Adds per-user access revision. Row generation defaults to 1, absent row is read as 0 by live tracking. Historical accounts receive no rows. | No forward historical collision check. Any row blocks reversal. Retire old account-update writers so live authorization continues to advance revisions. |
| orders · [0008_order_rider_location](../../backend/apps/orders/migrations/0008_order_rider_location.py) | authentication `0005_location_access_revision`, orders `0007` | Adds optional unique assignment UUID, checkpoint field and bounded per-order current sample with assignment and party revisions. Backfills only active, non-self delivery riders with assigned time, no delivered time, eligible packed or consistently picked status, and four ASCII digits. Existing coordinates and event rows survive. | No old coordinate or checkpoint promotion. Rows failing eligibility stay unassigned. A new sample or checkpoint blocks reversal. Live tracking also requires lifecycle eligibility. Retain original private evidence and operate current assignment-scoped endpoints. |
| pandits · [0002_booking_integrity](../../backend/apps/pandits/migrations/0002_booking_integrity.py) | festivals `0006_trackedcelebration_final_check_done_and_more`, pandits `0001_initial`, User | Adds canonical schedule, request identity, acceptance/hold/customer confirmation/declaration/review fields, indexes, permission and protected parties. Canonical constraints cover booking timestamps, status and unpaid/no-advance values. Existing historical date, chat, fee, advance, paid status and quantities remain. | Date-only records pass DDL. Protected historical commitments and claims require operator review. Reversal refuses a canonical appointment, request key or review hold. Preserve historical claim labels and booking-only financial policy. |
| authentication · [0006_authentication_protection](../../backend/apps/authentication/migrations/0006_authentication_protection.py) | Django auth `0012_alter_user_first_name_max_length`, authentication `0005_location_access_revision` | Adds account auth revision default 1, rate/recovery/challenge state, dispatch index and timing/attempt constraints. Audits database `Lower(username)` and `Lower(email)`, then enforces both unique expressions. Preserves original identity values and legacy token rows. | Distinct accounts colliding under target collation abort. Resolve with authorized identity owners and preserve their history. Reverse refuses rate/recovery/challenge state or a revision other than 1. Use current token validation and coordinate new sign-in. |
| authentication · [0007_retire_legacy_reset_otps](../../backend/apps/authentication/migrations/0007_retire_legacy_reset_otps.py) | authentication `0006` | Blanks legacy `code_hash` for all rows, preserving identity, issue date, expiry, attempts and used flag. Current reset challenges start independently. | Any legacy reset row blocks reversal, including used or expired rows. A pre-upgrade restore reintroduces old proof material into the quarantined copy. Keep processes fenced and require an approved security recovery plan. |
| orders · [0009_delivery_pin_attempts](../../backend/apps/orders/migrations/0009_delivery_pin_attempts.py) | orders `0008` | Adds per-order JSON failures list with ORM and DB default `[]`. Retains PINs and order lifecycle records. | No historical attempt reconstruction. Nonempty failure history blocks reversal. Deploy the current PIN, COD and retry handlers together. |

## Runtime configuration

Inspect settings definitions and tracked examples to plan each environment. Actual values must come from the authorized operator via existing secret storage or a private configuration file.

| Requirement | Ordinary development | Isolated tests and synthetic demonstration | Production or external scope |
| --- | --- | --- | --- |
| PostgreSQL | `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`. Verify which persistent cluster the effective app settings reach. | SQLite memory or CI PostgreSQL 16.15 private peer socket. Device demo needs a distinct synthetic database and fixtures. | Set explicit target, approved access/transport and privilege boundaries, backup schedule and monitoring. |
| Django, hosts, CORS | Configure `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`. DEBUG permits all CORS; use a trusted development network. | Test keys/endpoints are synthetic. Demo may need DEBUG for LAN HTTP and Django media. Restrict network exposure and keep database port private. | Set DEBUG off, secure cookie/SSL/HSTS and constrained origins. Enable `USE_X_FORWARDED_PROTO` only behind a trusted proxy that sets the header. |
| JWT and legacy auth | `JWT_SIGNING_KEY` falls back to Django secret. Consistent key configuration and current account revision. Document sign-in and reset reissue after cutover. | Synthetic accounts and non-secret test keys. Test 401, logout persistence and switching on device. | Inject signing material. Manage key rotation and session invalidation through an approved process. |
| OTP, SMTP and worker | `OTP_VERIFIER_KEY` needs at least 32 characters and must differ from effective Django and JWT keys. SMTP requires eligible backend, host, credentials and safe transport. Configure `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USE_TLS`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL` and optional `EMAIL_BACKEND`. With absent SMTP credentials runtime defaults to dummy and recovery cannot deliver. | Tests use local memory and network guard. Demo worker may use an explicitly approved private non-relaying sink with synthetic recipients. `dispatch_reset_email --once` processes one bounded batch. Use `--watch` for continuous operation after schema checks. | Pinned compatible worker image, matching effective environment and DB, restricted UID/network, external supervised health and queue telemetry. Provider/SMTP activation requires explicit approval. |
| LAN and Expo Go | `EXPO_PUBLIC_API_URL` is a public base origin. Use workstation LAN IP for a real phone, Android emulator host alias for emulator, localhost for iOS simulator. Binding and host allowance must match. | Use same trusted Wi-Fi, reach API and Metro, verify SDK-compatible Expo Go, AsyncStorage 2.2.0 and native permissions. Restart Metro after base URL changes and clear old account session state before changing environments. | Use approved HTTPS API origin plus release/runtime compatibility and verified callback origins. |
| eSewa and Khalti | `ESEWA_PRODUCT_CODE`, `ESEWA_SECRET_KEY`, `ESEWA_FORM_URL`, `ESEWA_STATUS_URL`, `KHALTI_BASE_URL`, `KHALTI_SECRET_KEY`, `PUBLIC_BASE_URL`. Tracked defaults point at sandboxes, including when DEBUG is false. Khalti requires a key. | Automated provider calls are mocked. Use approved sandbox credentials only for separately authorized sandbox acceptance. Provider return URL must resolve from the phone/browser. | Explicit production merchant configuration and provider endpoints and callback ingress. Outside this checkpoint. |
| Groq | Optional `GROQ_API_KEY`, `GROQ_TEXT_MODEL`, `GROQ_VISION_MODEL`. Blank key leaves database/deterministic fallback where implemented. | Keep disabled or mocked. Exercise help and image fallback. | Approve provider access and transmitted data separately. |
| Media and static | `MEDIA_URL` and `STATIC_URL`. Files live under backend `media/` and `staticfiles/`. Django's development media route is public when DEBUG is true. | Keep synthetic media separate and exercise upload/read and offline fallbacks. PostgreSQL backup includes references only. | Separate protected media backup, public/private routing as required, and approved static build and serving. |
| Demo accounts and seed data | Keep `ISOLATED_DEMO` disabled for populated ordinary development. | Use DEBUG and `ISOLATED_DEMO=True` only in a verified disposable demo database. Commands include `seed_data`, `seed_rituals`, `seed_marketplace`, `seed_riders` and `seed_pandits`. Supply `DEMO_SEED_PASSWORD` as required by account fixtures. Seed upfront and verify scope. | Keep seed gates off. Reuse no demonstration accounts or credentials. |

Source definitions and examples are [Django runtime settings](../../backend/config/settings.py), [backend example](../../backend/.env.example), [mobile example](../../mobile/.env.example), [test settings](../../backend/config/settings_test.py), and the [dispatcher command](../../backend/apps/authentication/management/commands/dispatch_reset_email.py).

## Proposed CB-INT-002 operator runbook

These commands are for a separately authorized controlled **development** upgrade. Use a private operator session with no shell tracing. Paths, full container IDs, project, volume, server identifier, database name and role are owner-provided allowlisted values. Keep these identifiers and any private query output in restricted operator records. Abort a step on an identity mismatch, unexpected migration, unresolved blocker, failed restore, owner authorization gap or route to an unapproved service. The operator must fill in the exact writer service names or process identifiers and confirm them privately before stopping them. The repository's Compose file defines only the database.

### 1. Identify the source and inventory its migrations read-only

Load the authorized local Docker Unix socket as `CB_DEV_SOCKET`. Supply the full container ID, project, volume, database, role, system identifier, numeric server version, local PostgreSQL socket directory and port through `CB_DEV_ID`, `CB_DEV_PROJECT`, `CB_DEV_VOLUME`, `CB_DEV_DB`, `CB_DEV_ROLE`, `CB_DEV_SYSTEM_ID`, `CB_DEV_VERSION_NUM`, `CB_DEV_PG_SOCKET` and `CB_DEV_PG_PORT`. Use the approved backend and interpreter paths `CB_BACKEND_DIR` and `CB_PY`, and pin the app connection with `CB_DEV_APP_HOST` and `CB_DEV_APP_PORT`. Container commands assume authorized local socket authentication. If a passfile is required, obtain approval for a target-specific sealed passfile. Keep application credentials in the existing private secret source.

```bash
set -euo pipefail
umask 077
d() { docker --host "unix://${CB_DEV_SOCKET:?}" "$@"; }
test -S "$CB_DEV_SOCKET"
test "$(git branch --show-current)" = main
test "$(git rev-parse HEAD)" = f5085a569a1c905fac6bb65f6dbd47ef73f82485
cb_compose_id=$(d compose -p "${CB_DEV_PROJECT:?}" -f docker-compose.yml ps -q db)
test -n "$cb_compose_id"
test "$(d inspect --format '{{.Id}}' "$cb_compose_id")" = "${CB_DEV_ID:?}"
test "$(d inspect --format '{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}' "$CB_DEV_ID")" = "$CB_DEV_PROJECT|db"
test "$(d inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}|{{.RW}}{{end}}{{end}}' "$CB_DEV_ID")" = "${CB_DEV_VOLUME:?}|true"

cb_source_pg() {
    d exec -u postgres "$CB_DEV_ID" env -i PATH=/usr/local/bin:/usr/bin:/bin \
        PGCONNECT_TIMEOUT=5 PGPASSFILE=/dev/null "$@"
}
cb_psql() {
    cb_source_pg psql -X -w -qAt -v ON_ERROR_STOP=1 \
        -h "${CB_DEV_PG_SOCKET:?}" -p "${CB_DEV_PG_PORT:?}" -U "${CB_DEV_ROLE:?}" -d "${CB_DEV_DB:?}" "$@"
}
cb_identity="SELECT current_database() || '|' || current_user || '|' || system_identifier || '|' || current_setting('server_version_num') || '|' || (inet_server_addr() IS NULL) || '|' || pg_is_in_recovery() FROM pg_control_system()"
cb_source_identity() {
    test "$(cb_psql -c "$cb_identity")" = "$CB_DEV_DB|$CB_DEV_ROLE|${CB_DEV_SYSTEM_ID:?}|${CB_DEV_VERSION_NUM:?}|true|false"
}

cb_bound_django=$(cat <<'PY'
import os
import sys

import django
from django.core.management import execute_from_command_line
from django.db import connection

system_id, version, mode, *command = sys.argv[1:]
if mode not in {"ro", "rw"} or not command:
    raise SystemExit("Invalid guarded command arguments")
os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"
django.setup()
if connection.vendor != "postgresql":
    raise SystemExit("Expected PostgreSQL")
with connection.cursor() as cursor:
    cursor.execute("""
        SELECT current_database(), current_user, system_identifier::text,
               current_setting('server_version_num'), pg_is_in_recovery(),
               current_setting('transaction_read_only')
        FROM pg_control_system()
    """)
    actual = cursor.fetchone()
expected = (os.environ["DB_NAME"], os.environ["DB_USER"], system_id,
            version, False, "on" if mode == "ro" else "off")
if actual != expected:
    raise SystemExit("Approved database identity or mode did not match")
execute_from_command_line(["manage.py", *command])
PY
)
cb_pg_options() {
    case "$1" in
        ro) printf '%s\n' '-c default_transaction_read_only=on -c statement_timeout=10000 -c lock_timeout=5000' ;;
        rw) printf '%s\n' '-c default_transaction_read_only=off -c lock_timeout=5000' ;;
        *) return 2 ;;
    esac
}
cb_source_manage() (
    cb_mode=$1
    shift
    unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGSERVICE PGSERVICEFILE
    export PGOPTIONS
    PGOPTIONS=$(cb_pg_options "$cb_mode") || exit 2
    export DB_HOST="${CB_DEV_APP_HOST:?}" DB_PORT="${CB_DEV_APP_PORT:?}"
    export DB_NAME="${CB_DEV_DB:?}" DB_USER="${CB_DEV_ROLE:?}"
    cd "${CB_BACKEND_DIR:?}"
    "${CB_PY:?}" -B -E -c "$cb_bound_django" "$CB_DEV_SYSTEM_ID" "$CB_DEV_VERSION_NUM" "$cb_mode" "$@"
)
cb_source_identity
cb_source_manage ro showmigrations --list --database default
cb_source_manage ro showmigrations --plan --database default
cb_source_manage ro migrate --plan --database default
cb_psql -c "BEGIN READ ONLY; SELECT current_setting('server_version_num'), pg_encoding_to_char(encoding), datlocprovider, datcollate, datctype, daticulocale, datcollversion FROM pg_database WHERE datname=current_database(); COMMIT"
```

Both Django wrappers pin runtime settings and the approved connection. They check database, role, system identifier, server version, primary status and read/write mode on the live default connection before command dispatch in the same process. The app role needs approved permission to read `pg_control_system()`. Abort if the check is unavailable.

Verify additionally that the image identity, data path and server version match the operator's allowlist and that the authorized target is a writable primary. Confirm no conflicting applied branches, unknown migrations or missing dependencies. Preserve the exact allowed pending graph for comparison after the restore and at the maintenance window. The target might already have some or all Phase 1 migrations. The approved operator must reconcile ledger differences before going further. Record actual PostgreSQL collation provider/version and installed extensions, schema roles, privileges and owner mappings privately for restore fidelity. If the table or function layout differs from this PostgreSQL 16 runbook, stop and review the target-specific procedure.

### 2. Fence writers and create the backup

Schedule a maintenance window with source/restore resource capacity and owner-approved recovery-time and recovery-point objectives. Put HTTP ingress, admin, live device sessions and provider callbacks behind the approved maintenance boundary. Stop the exact old web, email worker, background jobs and any write-capable operator tooling gracefully, including process supervisors that would restart them. Take restricted aggregate counts of pending payment and reset work and plan later reconciliation with authorized operators. Do not replay retries while fenced.

Recheck source identity, app identity, ledger and open sessions. The operator must positively classify any remaining application or unknown session and stop before backup if it can write. Example read-only aggregate check:

```bash
cb_source_identity
cb_psql -c "BEGIN READ ONLY; SELECT backend_type, state, count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY backend_type, state; COMMIT"
cb_source_manage ro migrate --plan --database default
```

Create a custom-format logical dump on the owner's approved encrypted filesystem outside Git and outside shared or cloud-synced folders. The root must be private and access logged. Handle archives, catalog names in the index, legacy reset proof, tokens, rider records and media as confidential. Agree retention, deletion and restore access in advance. Use a separate file backup for media with permissions, checksums and recovery mapping if the target uses uploaded content. The archive includes sensitive application password hashes, token records and any legacy verifier material present at the recovery point. Server-global roles and their login secrets, cluster configuration, local binaries and external provider history are outside the logical dump. Capture the minimum approved metadata and restore role mapping separately. The dump role must be able to read all in-scope tables and sequence data.

```bash
test -d "${CB_APPROVED_BACKUP_ROOT:?}"
CB_BACKUP=$(mktemp -d "$CB_APPROVED_BACKUP_ROOT/cb-int-002.XXXXXXXX")
cb_source_identity
cb_source_pg pg_dump -w -h "$CB_DEV_PG_SOCKET" -p "$CB_DEV_PG_PORT" -U "$CB_DEV_ROLE" -d "$CB_DEV_DB" \
    --format=custom --lock-wait-timeout=5s > "$CB_BACKUP/chaadbaad.dump.part"
test -s "$CB_BACKUP/chaadbaad.dump.part"
d exec -i -u postgres "$CB_DEV_ID" env -i PATH=/usr/local/bin:/usr/bin:/bin pg_restore --list \
    < "$CB_BACKUP/chaadbaad.dump.part" > "$CB_BACKUP/archive.index"
test -s "$CB_BACKUP/archive.index"
mv "$CB_BACKUP/chaadbaad.dump.part" "$CB_BACKUP/chaadbaad.dump"
(cd "$CB_BACKUP" && shasum -a 256 chaadbaad.dump > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
```

Retain the dump and verify it again before using it. Listing an archive validates its catalog. The separate full restore supplies the data-level integrity test. Treat a failed or interrupted dump as incomplete, keep the application fenced and follow the owner-approved retention rule for the partial file.

### 3. Rehearse full restoration and the pending migration plan

Provision a newly authorized private disposable PostgreSQL cluster. Match source major version, encoding, locale provider, collation and extensions. Confirm a distinct full ID, system identifier, mount/volume and socket, loopback-only network isolation with no published port, and synthetic local authentication. Use a test runner that has no external payment, mail or AI access and cannot discover the source credentials. A restore of the development archive contains development data and requires separate authorization and evidence handling. Reuse none of this infrastructure or data in a public demo.

Supply `CB_RESTORE_ID`, `CB_RESTORE_SYSTEM_ID`, `CB_RESTORE_ROLE`, `CB_RESTORE_DB`, `CB_RESTORE_VOLUME`, `CB_RESTORE_PG_PORT` and `CB_RESTORE_VERSION_NUM` from the approved isolated target. Mount a distinct private socket volume `CB_RESTORE_SOCKET_VOLUME` at `/cbrestore` in both disposable containers. Supply `CB_RESTORE_APP_ID`, `CB_RESTORE_APP_DIR`, `CB_RESTORE_PY` and a synthetic application role `CB_RESTORE_APP_ROLE` for a network-isolated backend with pinned source and dependencies, private synthetic socket authentication, no dotenv files and no access to source data mounts or secrets. The app role needs the grants required for migration and validation. The exact `createdb` example below is for libc. For ICU, use the approved `--locale-provider=icu --icu-locale` tuple and verify collation version and extensions.

```bash
test "${CB_RESTORE_ID:?}" != "$CB_DEV_ID"
test "${CB_RESTORE_VOLUME:?}" != "$CB_DEV_VOLUME"
test "${CB_RESTORE_SYSTEM_ID:?}" != "$CB_DEV_SYSTEM_ID"
test "${CB_RESTORE_SOCKET_VOLUME:?}" != "$CB_DEV_VOLUME"
test "$CB_RESTORE_SOCKET_VOLUME" != "$CB_RESTORE_VOLUME"
test "${CB_RESTORE_APP_ID:?}" != "$CB_RESTORE_ID"
test "$CB_RESTORE_APP_ID" != "$CB_DEV_ID"
cb_isolate() {
    test "$(d inspect --format '{{.Id}}|{{.HostConfig.NetworkMode}}|{{len .HostConfig.PortBindings}}|{{.HostConfig.Privileged}}' "$1")" = "$1|none|0|false"
}
cb_isolate "$CB_RESTORE_ID"
cb_isolate "$CB_RESTORE_APP_ID"
test "$(d inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}|{{.RW}}{{end}}{{end}}' "$CB_RESTORE_ID")" = "$CB_RESTORE_VOLUME|true"
test "$(d inspect --format '{{range .Mounts}}{{if eq .Destination "/cbrestore"}}{{.Name}}|{{.RW}}{{end}}{{end}}' "$CB_RESTORE_ID")" = "$CB_RESTORE_SOCKET_VOLUME|true"
test "$(d inspect --format '{{range .Mounts}}{{if eq .Destination "/cbrestore"}}{{.Name}}|{{.RW}}{{end}}{{end}}' "$CB_RESTORE_APP_ID")" = "$CB_RESTORE_SOCKET_VOLUME|false"
cb_restore_pg() {
    d exec -i -u postgres "$CB_RESTORE_ID" env -i PATH=/usr/local/bin:/usr/bin:/bin \
        PGCONNECT_TIMEOUT=5 PGPASSFILE=/dev/null "$@"
}
cb_restore_identity() {
    test "$(cb_restore_pg psql -X -w -qAt -v ON_ERROR_STOP=1 -h /cbrestore \
        -p "${CB_RESTORE_PG_PORT:?}" -U "${CB_RESTORE_ROLE:?}" -d postgres -c "$cb_identity")" = \
        "postgres|$CB_RESTORE_ROLE|$CB_RESTORE_SYSTEM_ID|${CB_RESTORE_VERSION_NUM:?}|true|false"
}
cb_restore_manage() {
    local cb_mode=$1 cb_options
    shift
    cb_options=$(cb_pg_options "$cb_mode") || return 2
    cb_isolate "$CB_RESTORE_APP_ID" || return 1
    d exec -i --workdir "${CB_RESTORE_APP_DIR:?}" "$CB_RESTORE_APP_ID" \
        env -i PATH=/usr/local/bin:/usr/bin:/bin PGCONNECT_TIMEOUT=5 PGPASSFILE=/dev/null \
        "PGOPTIONS=$cb_options" "DB_HOST=/cbrestore" "DB_PORT=$CB_RESTORE_PG_PORT" \
        "DB_NAME=${CB_RESTORE_DB:?}" "DB_USER=${CB_RESTORE_APP_ROLE:?}" \
        DEBUG=True ISOLATED_DEMO=False DB_PASSWORD= GROQ_API_KEY= OTP_VERIFIER_KEY= \
        EMAIL_BACKEND=django.core.mail.backends.dummy.EmailBackend \
        "${CB_RESTORE_PY:?}" -B -E -c "$cb_bound_django" \
        "$CB_RESTORE_SYSTEM_ID" "$CB_RESTORE_VERSION_NUM" "$cb_mode" "$@"
}
cb_restore_identity
(cd "$CB_BACKUP" && shasum -a 256 -c SHA256SUMS)
cb_restore_pg createdb -w -h /cbrestore -p "$CB_RESTORE_PG_PORT" -U "$CB_RESTORE_ROLE" -T template0 \
    --encoding="${CB_ENCODING:?}" --locale-provider=libc \
    --lc-collate="${CB_LC_COLLATE:?}" --lc-ctype="${CB_LC_CTYPE:?}" "${CB_RESTORE_DB:?}"
cb_restore_pg pg_restore -w --exit-on-error --single-transaction --no-owner --no-privileges \
    -h /cbrestore -p "$CB_RESTORE_PG_PORT" -U "$CB_RESTORE_ROLE" -d "$CB_RESTORE_DB" \
    < "$CB_BACKUP/chaadbaad.dump"
```

The rehearsal flags remap ownership and omit archive ACLs. Apply the reviewed role mapping before using the scoped app role. Verify equivalent privileges before recovery use. Verify the isolated backend mounts only the approved socket, pinned source and scoped scratch storage. Keep restored records outside app ingress and its dispatcher stopped. Compare actual encoding, collation provider/version, migration ledger, protected row counts, payment allocations and approved private integrity checks with the source.

### 4. Run historical-data compatibility preflight

The following example emits counts only. Run in the verified app environment against the isolated restored copy with read-only transactions. Where columns vary with the applied graph, inspect schema metadata first. Run the same source inventory only if explicitly approved. Recheck actual source identity and any affected counts if the maintenance fence or backup changes.

```bash
cb_preflight_code=$(cat <<'PY'
from importlib import import_module
from django.db import connection
from django.db.migrations.loader import MigrationLoader

loader = MigrationLoader(connection)
loader.check_consistent_history(connection)
if set(loader.applied_migrations) - set(loader.disk_migrations):
    raise SystemExit("Unrecognized migration history")
assigned = import_module("apps.orders.migrations.0005_wallet_verification_integrity").ASSIGNED
with connection.cursor() as cursor:
    cursor.execute("SELECT current_setting('transaction_read_only')")
    if cursor.fetchone() != ("on",):
        raise SystemExit("Expected read-only preflight")
    tables = set(connection.introspection.table_names(cursor))
    if "authentication_user" in tables:
        for field in ("username", "email"):
            cursor.execute(f"""
                SELECT count(*) FROM (
                    SELECT lower({field}) FROM authentication_user
                    GROUP BY lower({field}) HAVING count(*) > 1
                ) AS duplicate_group
            """)
            print(field, "collision groups", cursor.fetchone()[0])
    if "orders_paymenttransaction" in tables:
        for field in ("pidx", "gateway_ref_id"):
            cursor.execute(f"""
                SELECT count(*) FROM (
                    SELECT {field} FROM orders_paymenttransaction
                    WHERE gateway = %s AND {field} ~ %s
                    GROUP BY {field} HAVING count(*) > 1
                ) AS duplicate_group
            """, ["khalti", assigned])
            print(field, "collision groups", cursor.fetchone()[0])
PY
)
cb_restore_manage ro shell --command "$cb_preflight_code"
cb_restore_manage ro migrate --plan --database default
```

Required collision counts are zero. Escalate duplicate assigned Khalti references to financial review and case-folded usernames/emails to identity ownership review. Preserve exact payment identifiers and original account relationships. Identity changes may need claimant confirmation and session revocation. Follow the exact guards on the recorded target database collation. Do not resolve either class by deleting or merging rows, inventing payment proof, or disabling the guards.

| Further inventory on the verified restore | Cutover acceptance |
| --- | --- |
| Group payment status and gateway. Compare allocation and snapshot counts. Track unclosed attempts and existing receipts where present. | Record a permissioned reconciliation queue for ambiguous or unmatched history. No inferred paid state, receipts or replay of uncertain provider attempts. |
| Count legacy line reservations without evidence, missing products, held orders and stock totals. Account for rows before the reservation column exists. | Retain unknown state. Preserve stock and block unsupported release/consume operations pending authoritative review. |
| Count orders with no durable checkout associations and check valid current checkout shapes where present. | Existing purchases retain allocations. Current new checkout uses persistent identity. |
| Group historical Pandit bookings by status, canonical availability and recorded financial claims, with restricted aggregate evidence. | Preserve historical date-only bookings and recorded financial claims, route review holds to authorized staff. No wallet activity or invented intervals. |
| Compare eligible rider assignment count, historic location counts and current sample counts. Track shape and age only when recording evidence. | Backfill identifiers for eligible rows. Preserve history privately. Do not expose legacy coordinates or promote them to live samples. |
| Compare users/roles, reset metadata and outstanding token rows. Group reset dispatch status if the new table exists. | Legacy proof retired if 0007 is applied, existing metadata and flags preserved, new compatible sign-in succeeds, stale sessions rejected. Explicitly review queued or uncertain mail before starting worker. |
| Compare rate, recovery, location revisions and PIN attempt history where present. | Preserve previously established state. Verify initialization only for newly added fields and rows, with no blanket reset. |

### 5. Apply and validate the approved graph

Run the full pending migration on the verified isolated restore first. Once the count checks and pending plan pass there:

```bash
cb_restore_identity
cb_restore_manage rw migrate --database default --noinput
cb_restore_manage ro migrate --database default --check
cb_restore_manage ro showmigrations --list --database default
cb_restore_manage ro check --database default
cb_restore_manage ro shell --command "$cb_preflight_code"
```

Verify constraints and historical invariants and record elapsed time. Keep old writers retired and app ingress fenced. Compare the restored plan with the source plan. Confirm that the restored copy passed, the approved pending subset still matches, and the owner authorized source mutation and the fallback. Then use the separately bound source command:

```bash
cb_source_identity
cb_source_manage ro migrate --plan --database default
cb_source_manage rw migrate --database default --noinput
cb_source_manage ro migrate --database default --check
cb_source_manage ro showmigrations --list --database default
cb_source_manage ro check --database default
cb_source_manage ro shell --command "$cb_preflight_code"
```

Use one Django graph plan, including all pending prerequisites. Rerun the aggregate checks and validate the planned graph and constraints, wallet allocation and historical receipts, stock totals, booking history, old reset proof retirement, rider location separation and PIN state. PostgreSQL migrations may be atomic individually. Earlier completed migrations can remain applied after a later failure.

Start the compatible backend privately, within the approved listener and firewall boundary. Keep provider egress blocked during this verification. For supervised local development use the bound command below with reset delivery and Groq disabled. Verify service and database-backed behavior separately.

```bash
OTP_VERIFIER_KEY= EMAIL_BACKEND=django.core.mail.backends.dummy.EmailBackend GROQ_API_KEY= \
    cb_source_manage rw runserver "${CB_APPROVED_BIND:?}:${CB_APPROVED_PORT:?}" --noreload
```

```bash
curl --fail --silent --show-error "$CB_APPROVED_API_URL/api/health/"
curl --fail --silent --show-error "$CB_APPROVED_API_URL/api/festivals/?page=1" |
    python3 -c 'import json,sys; d=json.load(sys.stdin); assert isinstance(d["results"], list) and isinstance(d["count"], int)'
```

The health route reports service status without querying PostgreSQL. Verify database-backed catalog reads and historical invariants before authorizing ordinary development traffic. Keep reset disabled and the dispatcher stopped on the upgraded source and every restored copy. Existing queued work can contain real recipients, and `--once` can send it. A decision to activate that worker and handle the retained queue requires separate authorization.

Bring up the synthetic demonstration stack separately. First start its verified current backend against a distinct synthetic database. With an approved non-relaying SMTP sink, start the matching dispatcher there using `python -B -E manage.py dispatch_reset_email --once` for a bounded batch or `python -B -E manage.py dispatch_reset_email --watch` under the approved supervisor. Use only synthetic recipients and confirm aggregate queue progress. Start the matching mobile client last using `EXPO_PUBLIC_API_URL="$CB_DEMO_API_URL" npx --no-install expo start --lan -c` from `mobile/` with approved installed dependencies. Login, checkout, reset and role-transition checks that change state belong to this synthetic stack. Reopen authorized source ingress only after validation and approval. Keep real callbacks closed until separately authorized through the financial operator's reconciliation process. Record startup, stop and handoff times.

### 6. Recover from failure

- **Before mutation** — Preserve the failed check and backup status. If no changes occurred, confirm the original code/configuration and source identity before resuming the authorized original service. Keep an unverified target fenced.
- **Migration failure** — Leave app and callbacks fenced. Record error, database identity, applied ledger and exact pending graph. Confirm the failing migration's transaction outcome and any earlier committed migrations. Resolve a data problem with the authorized owner or use a reviewed forward correction. Reverify on a fresh restore before retrying.
- **Application or worker startup failure after upgrade** — Keep incompatible processes retired and prevent worker sends. Diagnose through private configuration and compatible smoke checks. Prefer correcting configuration or forward application recovery.
- **Approved backup restore** — Reverify integrity and restore to a distinct approved target. Validate schema, role grants, media mapping, ledger and recovery point. Keep the restored copy private and the failed source quarantined. A restore can reintroduce legacy reset proof, old passwords or role grants, invalidated challenges, outstanding JWTs or missing blacklist entries. Keep auth ingress and dispatch fenced until the supported forward path has reapplied OTP retirement and the owner-approved security recovery plan reconciles credential, role and revocation changes since backup. Approve session or challenge invalidation and key rotation where required. Verify that old access/refresh, revoked sessions and legacy or invalidated proof fail before reopening auth. Reconcile wallet and mail events independently and get owner sign-off on recovery-point loss and repointing. Keep the dispatcher stopped on real queues in the proposed scope.
- **Migration reversal** — Use only an independently reviewed, expressly approved plan that preserves required evidence. Existing checkout, financial, lifecycle, historical and security guards can refuse it. Leave guards intact and stop on a refusal.

## Five-role integration acceptance

`A` is automated regression coverage, `M` is a manual synthetic-device scenario, `S` depends on an approved sandbox provider, and `P` is production-only and outside this checkpoint. Every M, S and P scenario below is **Not run**. An A result applies to the repository suite and its mocks, while journey acceptance requires separate device or provider evidence.

| Role / ID | Class | Procedure and expected outcome |
| --- | --- | --- |
| Customer C1 · account | M + A | Register Customer/Seller accounts, reject privileged self-registration and case-insensitive duplicates. Sign in by username and email, switch session, confirm legacy or changed account tokens prompt fresh sign-in. |
| Customer C2 · reset | M + A, SMTP S | Make known and unknown synthetic requests at approved sink. Confirm a neutral acknowledgement, challenge and leading-zero text code, worker pickup, resend/expiry/backoff, no code in logs or account enumeration, and prior sessions invalidated. |
| Customer C3 · festivals/rituals | M + A | Browse festivals with BS/AD dates and life rituals. Track a celebration, complete steps and reopen after restart. Another account cannot view progress. |
| Customer C4 · marketplace and search | M + A | Browse active verified shops and available products. Search EN/NE with enough items for multiple pages per category, reset filters and check ordering, counts, no duplicate boundaries and retry after stale results. |
| Customer C5 · cart and order | M + A | Edit cart, review with revision, then change stock/cart from another session and confirm review is requested again. Disconnect after submit, restart and recover same intent with no duplicate order or stock movement. Verify explicit abandon, valid COD cancellation/restock, paid or ambiguous order hold, and customer-scoped timeline/PIN. |
| Customer C6 · wallet | S + A | In each approved eSewa/Khalti sandbox, test exact payment and multi-shop allocation, close/browser return/restart, delayed callback and verification, rejected mismatch and held ambiguous initiation. Verify no duplicate charge and no fulfillment before verified settlement. |
| Seller S1 · catalog | M + A | Create/edit own shop and product, test moderation visibility, pagination, invalid stock or price, foreign write rejection and protected history. |
| Seller S2 · fulfillment | M + A | Filter own orders, confirm/pack/assign through permitted actions, verify stock and ownership. Complete dedicated shop pickup with explicit COD or verified prepaid. Direct delivery completion stays rider-controlled. |
| Rider R1 · assignment and tracking | M + A | Receive scoped assignment and pick up. Deny/recover GPS permission, use foreground GPS and simulator. Verify current marker reaches the assigned customer only and disappears after stale/reassigned/terminal states or account switch. Historical details stay private. |
| Rider R2 · PIN and COD | M + A | Test valid leading-zero PIN, invalid format, five wrong attempts, retry interval and unaffected second order. Valid handoff completes with explicit COD confirmation or verified prepayment. Retries do not duplicate completion. |
| Pandit B1 · scheduling | M + A | Discover verified Pandits with stable pages. Request Nepal-local interval idempotently, propose, confirm before deadline and reject overlaps. Check adjacent bookings and expiry release. Exercise an unresolved date-only history hold. |
| Pandit B2 · chat/completion | M + A | Chat as either participant and reject unrelated access. Test decline/cancel at allowed stages. Pandit declares completed service, customer acknowledges and reviews. Fee estimates remain booking-only, with no wallet collection/payout. |
| Admin D1 · oversight | M + A | Exercise authorized account/role changes, deactivate account, confirm session invalidation, scope moderation and dashboard data, reject unauthorized/self-elevating changes. |
| Admin D2 · historical review | M + A | Use separate permissions for historical booking review hold and read-only payment reconciliation; reject editing protected payment records or exposing tokens, challenge proofs, PINs or raw coordinates. |
| Cross-cutting X1 · accessibility and appearance | M + A | Run EN and NE across all five themes, small screens and large text, screen-reader labels/focus/announcements, contrasts and touch targets. Automated locale parity is supplemental evidence. |
| Cross-cutting X2 · retries and separate accounts | M + A | Switch accounts while paging, refreshing, checking out or tracking. Interrupt and recover network. Check stale UI/cache suppression, account scoping and reuse of the correct intent. |
| Cross-cutting X3 · physical device | M + A, wallet S | Test Android/iOS device, compatible Expo Go, LAN host/Metro, cold start/SecureStore, permissions, camera/gallery uploads, tracking WebView and GPS fallback. Verify external wallet browser return under the separate S check. Log device, OS, SDK/runtime, fixture identity, outcome and sanitized evidence. |
| Cross-cutting X4 · live endpoints | P | Separately approve production TLS, callback service and merchant/SMTP smoke with controlled accounts. |

Automation sources include [auth tests](../../backend/apps/authentication/tests.py), [festival tests](../../backend/apps/festivals/tests.py), [list pagination tests](../../backend/config/test_list_pagination.py), [marketplace tests](../../backend/apps/marketplace/tests.py), [checkout tests](../../backend/apps/orders/test_checkout.py), [orders tests](../../backend/apps/orders/tests.py), [rider tracking tests](../../backend/apps/orders/test_rider_tracking.py), [Pandit tests](../../backend/apps/pandits/tests.py), and [mobile tests](../../mobile/tests).

## Verification and review handoff

### Fresh synthetic rehearsal

The first dry run reached the 47-node graph and failed during test fixture construction because the current JWT model rejected an historical Django model instance. Its database and resources were removed. The corrected probe signed legacy-format tokens under test keys, persisted their references through historical models, and reran in a new cluster. Both runs used `config.settings_test_postgres` with the repository's command-selection safeguard, the test network guard and the verified disposable runner. The scratch-only module overrides automatic migration so the new PostgreSQL database begins empty. No tracked CI, application, migration or test code changed.

| Check | Observed result |
| --- | --- |
| Exact graph and fixture | PostgreSQL 16.15 on the Linux ARM64 CI topology using the pinned images and hashed CI wheels. Started empty, applied the 47-node graph, and loaded five roles with relationships, eight orders, opaque and blank wallet identifiers, legacy COD context, stock without reservation evidence, catalog rows and links, two Pandit bookings with scoped historical chat, rider location history, token ledger and unused/used legacy reset records. |
| Negative checks | Four forward blocker cases passed. Duplicate assigned Khalti `pidx` and `gateway_ref_id`, plus database-lowered username and email collisions, each aborted its migration without changes to tracked schema/history, including the conflicting rows. Duplicate whitespace-only Khalti identifiers passed. |
| Forward upgrade | From the restored 47-node ledger, applied exactly the nine planned names to consistent graph of 56. Compared all old columns and selected historical tables/relations for exact equality except expected `code_hash` retirement. Preserved historical roles, payment links/values, stock, booking claims, tracking history and token records. |
| Initialization and application | Defaults and untracked legacy state matched expectations. Eligible packed and picked assignments received distinct UUIDs. Legacy coordinates did not become live samples. No fabricated checkout, receipt, reservation or booking interval. Legacy access and refresh both returned 401, compatible login returned 200, and an ambiguous reservation stayed blocked with 409 `review_required`. |
| Guards | The fresh end-to-end probe verified refusal for eight migration reversals once protected state existed. Its PIN case uses a nonempty synthetic failure list to exercise the reversal predicate. The maintained suite covers the runtime attempt representation. The fresh, unmodified PostgreSQL gate independently executed `WalletMigrationPostgresTests.test_reverse_refuses_to_drop_receipts_and_attempt_deletion_is_protected` using its maintained synthetic fixture. The probe and suite did not create real financial evidence. |
| Isolation and cleanup | PostgreSQL identity, private socket, initial stock databases and least-privilege runner verified. Tests ran offline. Both successful and failed probe runs left the stock database inventory and zero test sessions. A separate Docker query confirmed zero remaining containers and volumes for each of the six exact CI run labels. Pinned base images can remain cached. |

| Exact entry point | Exit and result | Evidence under `.vscode/evidence/CB-INT-001/` |
| --- | --- | --- |
| `bash scripts/ci/backend.sh sqlite` | 0. 224 pass, 89 documented skips. System check and no model drift. 14 isolation checks passed. | `gate-sqlite.log`, `gate-sqlite.exit` |
| `bash scripts/ci/backend.sh postgres` | 0. 313 pass, zero skips. 56 migrations, guarded wallet reversal and migration regression cases. | `gate-postgres.log`, `gate-postgres.exit` |
| `bash scripts/ci/mobile.sh` | 0. 81 pass, zero failures or skips. TypeScript clean, EN/NE 1,004 each and AsyncStorage 2.2.0. | `gate-mobile.log`, `gate-mobile.exit` |
| `bash scripts/ci/configuration.sh` | 0. Filename/ignore checks and worker Compose render with synthetic inputs. | `gate-configuration.log`, `gate-configuration.exit` |
| `python3 -I -B .vscode/evidence/CB-INT-001/derive_rehearsal.py "$scratch/backend.sh"`, then `bash "$scratch/backend.sh" postgres` | 0 on corrected run. One end-to-end historical test with four atomic forward blockers and eight reversal refusals. | `historical_rehearsal.py`, `derive_rehearsal.py`, `rehearsal-1.log`, `rehearsal-1.exit`, `rehearsal-2.log`, `rehearsal-2.exit`, `cleanup-verification.log` |

Use the local authorized Docker Unix socket for the above commands. The stock CI stages tracked source with pinned public images, Python 3.12.16/lock-verified wheels or Node 24.14.0/npm 11.9.0/lock-verified packages. Candidate inspection verifies no application or CI source differs from Git HEAD. The historical derivative binds the exact CI script bytes and probe hash before mounting its scratch source and uses the same read-only mounts, peer access, database inventory checks and cleanup. The only executable addition is the separately identified ignored probe. Evidence hashes and review results are external to the document digest so they can reference the exact capture.

### Completion checklist

| Check | Status and evidence |
| --- | --- |
| Approved requirements and acceptance criteria | Pass for coordinator deliverables. Independent gates and owner acceptance require the external review record. |
| Scoped diff and preserved work | Pass. One untracked task document. No application, dependency, configuration or index change. |
| Architecture, contracts and compatibility | Pass for the analyzed baseline, with target-ledger, target-collation and historical operational preflight pending CB-INT-002. |
| New regression coverage needed | Pass via the ignored historical rehearsal and maintained per-migration tests. |
| Existing automated checks | Pass. All four local gates. |
| Django system check | Pass. SQLite gate and isolated historical runner. |
| Migration drift, history and PostgreSQL | Pass for synthetic rehearsal. Actual development history and data remain unverified. |
| TypeScript | Pass. Mobile gate. |
| EN/NE, themes, vector icons and device fallback | Pass for maintained automated scope, parity and unchanged source. Native appearance and fallback journeys are unverified. |
| Independent Architect review | See bound final review evidence. |
| Independent QA Pass | See bound final review evidence. |
| Independent Security Clear | See bound final review evidence. A future target upgrade remains gated. |
| Independent Code Review Approve | See bound final review evidence. |
| Physical device | Unverified. Manual matrix is prepared for separately authorized execution. |
| Documentation, evidence scope and confidentiality | Pass for captured task document, sanitized outputs and ignored runtime evidence. Separate private operator records are required for an actual upgrade. |
| Final snapshot and evidence recheck | See bound handoff evidence. Product Owner approval remains separate. |
| Commit, push and release authorization | Not applicable to CB-INT-001. |

## Owner decisions and proposed next scope

1. Accept CB-INT-001 against the exact candidate and independent evidence, or route review findings back to the writer. This accepts an audit and rehearsal.
2. For CB-INT-002, privately identify the single intended development PostgreSQL container, volume, database, system identifier, runtime endpoint, effective DB role and environment. Approve the read-only ledger and compatibility checks and choose the exact maintenance window and allowed writer/pause methods.
3. Separately authorize backup scope, confidentiality controls, encrypted storage/retention, restore verification, cutover mutation and potential recovery. Define media backup, role/ACL fidelity, recovery-time and recovery-point tolerances, observer access and recovery decision owner.
4. Assign the demonstration environment and device owners and the named operators for normalized identity conflicts, opaque wallet duplicates and reconciliation, inventory provenance and Pandit review holds. Require evidence-based disposition and an approved queue for historical holds before reopening operations. Approve the LAN boundary, SMTP sink or disabled reset mode, and any sandbox payment checks separately.
5. Proposed CB-INT-002 sequence. Begin with approved read-only target inventory, then fenced backup, encrypted disposable restore and historical compatibility check. Gate actual migration on the verified restore, zero forward blockers and reviewed plan for historical holds. If approved, apply the exact pending graph, validate privately, start the compatible backend privately and run authorized acceptance on the matched mobile and isolated synthetic worker stack. Leave the existing-data dispatcher stopped. Keep live payments, live verification email, production deployment, application source remediation, and Phase 2 outside that proposed scope.

Use [development workflow](../engineering/development-workflow.md), [definition of done](../engineering/definition-of-done.md), and [handoff template](../engineering/handoff-template.md) for owner acceptance, a later status transition and separately authorized operations.

#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

if [[ $# != 1 || ( $1 != sqlite && $1 != postgres ) ]]; then
    printf 'Usage: bash scripts/ci/backend.sh {sqlite|postgres}\n' >&2
    exit 2
fi
profile=$1
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
cb_setup

cb_image python \
    1475c4f5b6bcb7d35e57661d6f5d7429ec4041275633c15f2b49350ac898276d \
    209c477b2d5268b578d813ae5a4668682b55252a5b32ad1148dd49e937119101
python_image=$cb_image_ref
if [[ $profile == postgres ]]; then
    cb_image postgres \
        ac838714b7d794185a866e5a6b479b954e7d8a070568aa0acac6fe07c3070bf5 \
        9f5be6795d4e9dfc0dca4c8a46eb858a9ddef631fc6b57953960f578d3fb1f9b
    postgres_image=$cb_image_ref
fi

lock="$cb_scratch/requirements-ci.lock"
[[ -f backend/requirements-ci.lock && ! -L backend/requirements-ci.lock ]]
cp backend/requirements-ci.lock "$lock"
chmod 644 "$lock"
if grep -Ev '^[[:space:]]*(#.*)?$|^[A-Za-z0-9_-]+(\[[A-Za-z0-9_-]+\])?==[A-Za-z0-9.]+( --hash=sha256:[a-f0-9]{64})+$' "$lock" >/dev/null; then
    printf 'Backend CI lock must contain only pinned package versions and wheel hashes.\n' >&2
    exit 1
fi
mkdir -m 755 "$cb_scratch/wheels"
wheel_mount="type=bind,src=$cb_scratch/wheels,dst=/wheels"
lock_mount="type=bind,src=$lock,dst=/requirements-ci.lock,readonly"

# This is the only Python package acquisition step with a network interface.
prepare=$(cb_create wheels --network bridge --user "$(id -u):$(id -g)" \
    --mount "$lock_mount" --mount "$wheel_mount" --entrypoint /usr/local/bin/python "$python_image" \
    -I -B -m pip --isolated --disable-pip-version-check download --no-cache-dir \
    --index-url https://pypi.org/simple/ --only-binary :all: --require-hashes \
    --dest /wheels -r /requirements-ci.lock)
cb_attach "$prepare"

cb_stage backend/apps backend/config backend/manage.py backend/requirements.txt
common=(--mount "$lock_mount" --mount "$wheel_mount,readonly"
    --mount "type=bind,src=$cb_scratch/source/backend,dst=/app,readonly"
    --tmpfs /venv:rw,exec,nosuid,nodev,mode=1777,size=256m
    --workdir /app --entrypoint /bin/bash)
test_user="$(id -u):$(id -g)"
database_mount=(--network none)
cluster=/cbqa
db_port=55432
db_role=cb_ci_runner
db_container=''
db_image_volume=/var/lib/postgresql/data
stock_databases=$'postgres\ntemplate0\ntemplate1'

pg_exec() {
    cb_docker exec --user postgres "$db_container" "$@"
}

pg_sql() {
    local role=$1
    shift
    pg_exec env -i PATH=/usr/local/bin:/usr/bin:/bin PGCONNECT_TIMEOUT=5 \
        psql -X -w -v ON_ERROR_STOP=1 -qAt -h "$cluster/socket" -p "$db_port" -U "$role" -d postgres -c "$1"
}

verify_stock() {
    [[ $(pg_sql "$db_role" 'SELECT datname FROM pg_database ORDER BY datname') == "$stock_databases" ]]
    [[ $(pg_sql "$db_role" "
        SELECT count(*) FROM pg_stat_activity
        WHERE datname LIKE 'cb_test_%' OR (usename = current_user AND pid <> pg_backend_pid())
    ") == 0 ]]
}

if [[ $profile == postgres ]]; then
    volume="$cb_run-pgdata"
    [[ $(cb_docker volume create --label "$cb_label=$cb_run" "$volume") == "$volume" ]]
    [[ $(cb_docker volume inspect --format '{{.Name}}|{{index .Labels "org.chaadbaad.ci.run"}}' "$volume") == "$volume|$cb_run" ]]
    shared="type=volume,src=$volume,dst=$cluster,volume-nocopy"
    db_container=$(cb_create postgres --network none \
        --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER --cap-add SETUID --cap-add SETGID \
        --tmpfs "$db_image_volume:rw,nosuid,nodev,noexec,mode=0700,size=16m" \
        --mount "$shared" --entrypoint /bin/sh "$postgres_image" -ec '
            test -z "$(ls -A /cbqa)"
            chown postgres:postgres /cbqa
            chmod 700 /cbqa
            drop=gosu
            if command -v su-exec >/dev/null 2>&1; then drop=su-exec; fi
            "$drop" postgres mkdir -m 700 /cbqa/socket
            "$drop" postgres initdb -D /cbqa/data --username=postgres --encoding=UTF8 --locale=C \
                --auth-local=peer --auth-host=scram-sha-256
            printf "local all postgres peer\nlocal all all reject\n" > /cbqa/data/pg_hba.conf
            exec "$drop" postgres postgres -D /cbqa/data -c listen_addresses= \
                -c unix_socket_directories=/cbqa/socket -c unix_socket_permissions=0700 \
                -c cluster_name=chaadbaad-disposable-test -c port=55432
        ')
    cb_verify_isolated "$db_container"
    cb_docker start "$db_container" >/dev/null
    identity_sql="SELECT current_setting('server_version_num'), current_setting('cluster_name'),
        current_setting('data_directory'), current_setting('unix_socket_directories'),
        current_setting('listen_addresses'), inet_server_addr() IS NULL, datcollate, datctype,
        pg_is_in_recovery() FROM pg_database WHERE datname=current_database()"
    expected_identity='160015|chaadbaad-disposable-test|/cbqa/data|/cbqa/socket||t|C|C|f'
    ready=0
    for ((attempt = 0; attempt < 70; attempt++)); do
        if [[ $(pg_sql postgres "$identity_sql" 2>/dev/null) == "$expected_identity" ]]; then
            ready=1
            break
        fi
        [[ $(cb_docker inspect --format '{{.State.Running}}' "$db_container") == true ]] || break
        sleep 0.5
    done
    if ((ready == 0)); then
        cb_docker logs "$db_container" >&2
        printf 'Isolated PostgreSQL failed to initialize with the expected identity.\n' >&2
        exit 1
    fi
    [[ $(pg_sql postgres 'SELECT datname FROM pg_database ORDER BY datname') == "$stock_databases" ]]
    pg_sql postgres 'CREATE ROLE cb_ci_runner LOGIN CREATEDB NOSUPERUSER NOCREATEROLE NOREPLICATION NOBYPASSRLS;
        GRANT pg_read_all_settings TO cb_ci_runner'
    pg_exec /bin/sh -ec '
        printf "cb_ci postgres cb_ci_runner\n" > /cbqa/data/pg_ident.conf
        printf "local all cb_ci_runner peer map=cb_ci\nlocal all all reject\n" > /cbqa/data/pg_hba.conf
        pg_ctl -D /cbqa/data reload
    '
    ready=0
    for ((attempt = 0; attempt < 30; attempt++)); do
        if [[ $(pg_sql "$db_role" "$identity_sql" 2>/dev/null) == "$expected_identity" ]]; then
            ready=1
            break
        fi
        sleep 0.2
    done
    if ((ready == 0)) || pg_sql postgres 'SELECT 1' >/dev/null 2>&1; then
        printf 'PostgreSQL peer authorization did not close bootstrap access.\n' >&2
        exit 1
    fi
    [[ $(pg_sql "$db_role" "SELECT rolcreatedb, rolsuper, rolcreaterole, rolreplication, rolbypassrls,
        pg_has_role(current_user, 'pg_read_all_settings', 'MEMBER') FROM pg_roles WHERE rolname=current_user") == 't|f|f|f|f|t' ]]
    test_user="$(pg_exec id -u):$(pg_exec id -g)"
    [[ ${test_user%%:*} != 0 ]]
    verify_stock
    echo 'Verified PostgreSQL 16.15, private socket, least-privilege role and fresh database inventory.'
    database_mount+=(--mount "$shared,readonly"
        --env CB_TEST_PG_DISPOSABLE=1 --env "CB_TEST_PG_ROOT=$cluster"
        --env "CB_TEST_PG_PORT=$db_port" --env "CB_TEST_PG_USER=$db_role")
fi

suite=$(cb_create "suite-$profile" "${common[@]}" --user "$test_user" --env "CB_CI_PROFILE=$profile" \
    "${database_mount[@]}" "$python_image" -euo pipefail -c '
        python -I -B -c "import sys; assert sys.version_info[:3] == (3, 12, 16)"
        python -I -B -m venv /venv
        python=/venv/bin/python
        "$python" -I -B -m pip --isolated --disable-pip-version-check install \
            --no-index --no-cache-dir --find-links /wheels --only-binary :all: --require-hashes -r /requirements-ci.lock
        "$python" -I -B -m pip --isolated --disable-pip-version-check install \
            --no-index --dry-run -r requirements.txt
        "$python" -I -B -m pip --isolated --disable-pip-version-check check
        "$python" -I -B -c "from psycopg import pq; assert pq.__impl__ == \"binary\""
        settings=config.settings_test
        if [[ $CB_CI_PROFILE == sqlite ]]; then
            "$python" -B -E manage.py check --settings="$settings"
            "$python" -B -E manage.py makemigrations --check --dry-run --settings="$settings"
        else
            settings=config.settings_test_postgres
        fi
        "$python" -B -E manage.py test --settings="$settings" --noinput --verbosity=2 2>&1 | tee /tmp/tests.log
        "$python" -I -B - "$CB_CI_PROFILE" <<\PYTHON
import ast
from pathlib import Path
import re
import sys

row_lock_suites = (
    "apps.authentication.test_auth_concurrency.AuthenticationPostgresTests",
    "apps.orders.test_checkout_concurrency.CheckoutPostgresTests",
    "apps.orders.test_fulfillment_concurrency.FulfillmentPostgresTests",
    "apps.orders.test_payment_settlement_concurrency.WalletSettlementPostgresTests",
    "apps.orders.test_rider_tracking_concurrency.RiderTrackingConcurrencyTests",
    "apps.pandits.test_booking_concurrency.BookingPostgresTests",
)
allowed_sqlite_skips = dict.fromkeys(row_lock_suites, "Requires independent PostgreSQL row locks") | {
    "apps.orders.test_checkout_concurrency.CheckoutMigrationPostgresTests":
        "Requires disposable PostgreSQL schema transitions and constraints",
    "apps.orders.test_fulfillment_concurrency.ReservationMigrationPostgresTests":
        "Requires PostgreSQL migration and constraints",
    "apps.orders.test_payment_settlement_concurrency.WalletMigrationPostgresTests":
        "Requires disposable PostgreSQL schema transitions",
    "apps.orders.test_rider_tracking_concurrency.RiderTrackingMigrationTests":
        "Verifies PostgreSQL migration history and guarded reversal",
}
profile = sys.argv[1]
report = Path("/tmp/tests.log").read_text()
summary = re.search(r"^Ran (\d+) tests? in [^\n]+s\n\nOK(?: \(skipped=(\d+)\))?$", report, re.MULTILINE)
if not summary:
    raise SystemExit("Backend test report did not end with a successful test summary.")
count, skipped = int(summary[1]), int(summary[2] or 0)
details = re.findall(
    r"^test_\w+ \(([\w.]+)\.test_\w+\)(?:\n[^\n]+)? \.\.\. skipped ([^\n]+)$", report, re.MULTILINE,
)
if count <= skipped or skipped != len(details) or (profile == "postgres" and skipped):
    raise SystemExit("Required backend tests were skipped or no passing tests were reported.")
for suite, reason in details:
    if allowed_sqlite_skips.get(suite) != ast.literal_eval(reason):
        raise SystemExit(f"Unexpected SQLite skip in {suite}.")
print(f"Backend gate: {count - skipped} passed, {skipped} documented SQLite-only skips.")
PYTHON
    ')
cb_verify_isolated "$suite"
suite_result=0
cb_attach "$suite" || suite_result=$?
if [[ $profile == postgres ]]; then
    verify_stock
    echo 'Verified stock database inventory and zero leftover test sessions.'
fi
exit "$suite_result"

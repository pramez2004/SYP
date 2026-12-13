#!/bin/sh
# Never invoke the image initializer. Reject even recoverable crash state for manual review.
set -eu
umask 077
export LC_ALL=C
phase=identity
trap 'echo "Historical runtime refused at $phase" >&2' EXIT
data=/var/lib/postgresql/historical
socket=/var/run/postgresql
test "$(id -u):$(id -g)" = 999:999
test "${#CB_CLUSTER}:${#CB_SYSTEM}:${#CB_PAIR}" = 31:19:64
printf '%s\n' "$CB_CLUSTER" | grep -Exq 'cbhist-[a-f0-9]{24}'
printf '%s\n' "$CB_SYSTEM" | grep -Exq '[1-9][0-9]{18}'
printf '%s\n' "$CB_PAIR" | grep -Exq '[a-f0-9]{64}'
phase=ownership
test -d "$data" && test ! -L "$data" || exit 1
test "$(stat -c %u:%g:%a "$data")" = 999:999:700
# chmod on the restore socket directory may preserve its setgid bit.
case "$(stat -c %u:%g:%a "$socket")" in
    999:999:770|999:999:2770) ;;
    *) exit 1 ;;
esac
phase=socket
entries=$(find "$socket" -mindepth 1 -maxdepth 1 -printf x -quit)
test -z "$entries"
phase=media
test -d /storage/uploads
test ! -L /storage/uploads
phase=pairing
for root in /var/lib/postgresql /storage; do
    test -f "$root/.cb-pair"
    test ! -L "$root/.cb-pair"
    printf '%s %s %s\n' "$CB_CLUSTER" "$CB_SYSTEM" "$CB_PAIR" | cmp -s - "$root/.cb-pair"
done
phase=control
test "$(cat "$data/PG_VERSION")" = 19
control=$(pg_controldata "$data")
printf '%s\n' "$control" | grep -Eq "^Database system identifier: +$CB_SYSTEM$"
printf '%s\n' "$control" | grep -Eq '^Database cluster state: +shut down$'

# The validation socket exists only in this container's private tmpfs.
phase=validation
mkdir -m 0700 /tmp/check
cat >/tmp/runtime.hba <<'HBA'
local postgres,chaadbaad postgres peer
local chaadbaad cb_app scram-sha-256
local all all reject
HBA
options="-c cluster_name=$CB_CLUSTER-$CB_SYSTEM -c hba_file=/tmp/runtime.hba
-c listen_addresses= -c unix_socket_permissions=0770 -c password_encryption=scram-sha-256
-c timezone=UTC -c fsync=on -c log_min_error_statement=panic -c log_min_messages=panic"
# Split only fixed options and the strictly validated identifier above.
set -f
set -- $options
pg_ctl -D "$data" -o "$* -k /tmp/check" -w -t 30 start
stop_check() {
    pg_ctl -D "$data" -m fast -w -t 30 stop
}
trap 'echo "Historical runtime refused at ledger or configuration" >&2; stop_check' EXIT
verified=$(psql -XwAtq -v ON_ERROR_STOP=1 -v expected="$CB_SYSTEM" -h /tmp/check \
    -U postgres -d chaadbaad -f /stage/verify.sql)
test "$verified" = t
trap - EXIT
stop_check
exec postgres -D "$data" "$@" -k "$socket"

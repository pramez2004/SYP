#!/bin/sh
set -eu
umask 077
printf '%s\n' "$CB_CLUSTER" | grep -Eq '^cbhist-[a-f0-9]{24}$'
test "$(id -u):$(id -g)" = 999:999
data=/var/lib/postgresql/historical
for path in /var/lib/postgresql /var/run/postgresql; do
    test "$(stat -c %u:%g "$path")" = 999:999
    entries=$(ls -A "$path")
    test -z "$entries"
done
mkdir -m 0700 "$data"
chmod 0770 /var/run/postgresql
initdb -D "$data" --username=postgres --locale-provider=libc --locale=en_US.UTF-8 \
    --encoding=UTF8 --auth-local=peer --auth-host=scram-sha-256 --no-instructions

# Only the database container may have UID 999 on this socket.
cat >"$data/pg_hba.conf" <<'HBA'
local postgres,chaadbaad postgres peer
local chaadbaad cb_migrate scram-sha-256
local cb_runtime_probe cb_migrate,cb_app scram-sha-256
local all all reject
HBA
exec postgres -D "$data" -c "cluster_name=$CB_CLUSTER" -c listen_addresses= \
    -c unix_socket_directories=/var/run/postgresql -c unix_socket_permissions=0770 \
    -c password_encryption=scram-sha-256 -c timezone=UTC -c fsync=on \
    -c log_min_error_statement=panic -c log_min_messages=panic

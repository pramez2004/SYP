#!/bin/sh
# One verified PG19 Linux *working copy*. Never mount a source, seal or media here.
set -eu
umask 077
export LC_ALL=C
test "$#" = 2
test "$(id -u):$(id -g)" = 999:999
printf '%s\n' "$1" | grep -Eq '^[1-9][0-9]{18}$'
printf '%s\n' "$2" | grep -Eq '^[a-f0-9]{64}$'
test "${#1}:${#2}" = 19:64
cd /var/lib/postgresql
entries=$(ls -A)
test "$entries" = historical
test "$(stat -c '%F:%u:%g:%a' historical)" = 'directory:999:999:700'
mkdir -m 0700 /tmp/export
work=/tmp/export
# Refuse special files, links, foreign ownership, external WAL and tablespaces.
find historical \( ! -type d ! -type f -o -type f -links +1 -o ! -uid 999 -o ! -gid 999 \) -print >"$work/bad"
test ! -s "$work/bad"
test "$(cat historical/PG_VERSION)" = 19
test -d historical/pg_wal
ls -A historical/pg_tblspc >"$work/spaces"
test ! -s "$work/spaces"
for f in postmaster.pid recovery.signal standby.signal backup_label tablespace_map; do
    test ! -e "historical/$f"
done
# Never use the copied main config. Auto config is still read by PostgreSQL.
sed '/^[[:space:]]*#/d; /^[[:space:]]*$/d' historical/postgresql.auto.conf >"$work/auto"
test ! -s "$work/auto"
sh /stage/clean-control.sh "$1"
# Check the authorized identical GNU tar stream BEFORE any writable startup.
tar --sort=name --numeric-owner -cf - historical >"$work/check.tar"
printf '%s  %s\n' "$2" "$work/check.tar" | sha256sum -c - >/dev/null
printf 'local postgres,chaadbaad postgres peer\nlocal all all reject\n' >"$work/hba"
cat >"$work/conf" <<'CONF'
listen_addresses = ''
unix_socket_directories = '/tmp/export'
unix_socket_permissions = 0700
hba_file = '/tmp/export/hba'
timezone = 'UTC'
fsync = on
autovacuum = off
max_logical_replication_workers = 0
log_min_messages = panic
log_min_error_statement = panic
CONF
export PGHOST="$work" PGPORT=5432 PGUSER=postgres PGDATABASE=chaadbaad
export PGPASSFILE=/dev/null/deny-passfile PGCONNECT_TIMEOUT=5
data=/var/lib/postgresql/historical
stop_copy() {
    pg_ctl -D "$data" -m fast -w -t 30 stop >/dev/null
}
pg_ctl -D "$data" -o "-c config_file=$work/conf" -w -t 30 start >"$work/start" 2>&1
trap 'stop_copy' EXIT
psql -XwAtq -v ON_ERROR_STOP=1 -v expected="$1" >"$work/inventory" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT 1 / (system_identifier::text = :'expected' AND NOT pg_is_in_recovery()
            AND current_setting('server_version_num') = '190000'
            AND current_setting('data_directory') = '/var/lib/postgresql/historical'
            AND current_setting('listen_addresses') = '' AND inet_server_addr() IS NULL
            AND current_setting('unix_socket_directories') = '/tmp/export'
            AND NOT EXISTS (SELECT FROM pg_prepared_xacts)
            AND NOT EXISTS (SELECT FROM pg_subscription)
            AND NOT EXISTS (SELECT FROM pg_stat_activity WHERE backend_type = 'client backend'
                            AND pid <> pg_backend_pid())
            AND (SELECT count(*) FROM public.django_migrations) = 56)::int
FROM pg_control_system();
SELECT pg_export_snapshot() AS cutoff \gset
\setenv SNAPSHOT :cutoff
SELECT string_agg(format('SELECT %L,last_value,is_called FROM %I.%I',sequencename,
                        schemaname,sequencename),' UNION ALL ' ORDER BY sequencename) AS seq
FROM pg_sequences WHERE schemaname='public' \gset
\o /tmp/export/before
:seq;
\o
\! pg_dump -w -Fc --snapshot="$SNAPSHOT" -f /tmp/export/data.dump </dev/null
\if :SHELL_ERROR
    ROLLBACK;
    SELECT 1/0;
\endif
\o /tmp/export/after
:seq;
\o
COMMIT;
SQL
test "$(cat "$work/inventory")" = 1
test -s "$work/before"
cmp "$work/before" "$work/after"
pg_restore --list "$work/data.dump" >"$work/toc"
grep -q ' TABLE DATA ' "$work/toc"
grep -q ' SEQUENCE SET ' "$work/toc"
trap - EXIT
stop_copy
sh /stage/clean-control.sh "$1"
cd "$work"
sha256sum data.dump toc before after >SHA256SUMS
sha256sum -c SHA256SUMS >/dev/null
tar -cf - data.dump toc before after SHA256SUMS

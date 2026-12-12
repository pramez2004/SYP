#!/bin/sh
# Private stdin only. Two generated password lines followed by the verified custom archive.
set -eu
umask 077
test "$#" -eq 2
test "$1" = "$CB_CLUSTER"
test "$(id -u):$(id -g)" = 999:999
test "$PGHOST" = /var/run/postgresql
test "$PGPASSFILE" = /dev/null/deny-passfile
printf '%s\n' "$CB_CLUSTER" | grep -Eq '^cbhist-[a-f0-9]{24}$'
identity=$(psql -XwAtq -U postgres -d postgres -v ON_ERROR_STOP=1 -c "
    SELECT current_setting('cluster_name'), system_identifier
    FROM pg_control_system()
    WHERE current_setting('data_directory') = '/var/lib/postgresql/historical'
      AND current_setting('listen_addresses') = '' AND inet_server_addr() IS NULL
      AND current_setting('server_version_num') = '190000' AND NOT pg_is_in_recovery()")
test "$identity" = "$CB_CLUSTER|$2"

IFS= read -r migration
IFS= read -r runtime
for value in "$migration" "$runtime"; do
    test "${#value}" = 64
    case "$value" in *[!0123456789abcdef]*) exit 1 ;; esac
done
test "$migration" != "$runtime"

# A second invocation must fail at CREATE DATABASE. No clean, overwrite or retry.
CB_MIGRATION="$migration" CB_RUNTIME="$runtime" psql -Xwq -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
\getenv migration CB_MIGRATION
\getenv runtime CB_RUNTIME
CREATE DATABASE chaadbaad TEMPLATE template0 ENCODING 'UTF8' LOCALE_PROVIDER libc
    LC_COLLATE 'en_US.UTF-8' LC_CTYPE 'en_US.UTF-8';
\connect chaadbaad
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_database WHERE datname = current_database()
        AND current_setting('server_version_num') = '190000'
        AND pg_encoding_to_char(encoding) = 'UTF8' AND datlocprovider = 'c'
        AND datcollate = 'en_US.UTF-8' AND datctype = 'en_US.UTF-8'
        AND datcollversion = '2.41' AND pg_database_collation_actual_version(oid) = '2.41'
    ) THEN RAISE EXCEPTION 'Unexpected historical database configuration';
    END IF;
END $$;
BEGIN;
REVOKE ALL ON DATABASE chaadbaad, postgres, template1 FROM PUBLIC;
CREATE ROLE cb_migrate LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'migration';
CREATE ROLE cb_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'runtime';
GRANT CONNECT ON DATABASE chaadbaad TO cb_migrate;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO cb_migrate;
GRANT USAGE ON SCHEMA public TO cb_app;
ALTER DEFAULT PRIVILEGES FOR ROLE cb_migrate IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cb_app;
ALTER DEFAULT PRIVILEGES FOR ROLE cb_migrate IN SCHEMA public
    GRANT USAGE ON SEQUENCES TO cb_app;
COMMIT;
SQL

export PGPASSWORD="$migration" PGUSER=cb_migrate PGDATABASE=chaadbaad
pg_restore --no-password --dbname=chaadbaad --single-transaction --exit-on-error \
    --no-owner --no-privileges
psql -Xwq -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
REVOKE INSERT, UPDATE, DELETE ON public.django_migrations FROM cb_app;
REVOKE USAGE ON SEQUENCE public.django_migrations_id_seq FROM cb_app;
COMMIT;
SQL

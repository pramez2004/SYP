-- Run as the isolated postgres peer. Require exit 0 AND exactly one t result.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '30s';
WITH expected_hba AS (
    SELECT ARRAY[
        'local:postgres,chaadbaad:postgres:peer',
        'local:chaadbaad:cb_migrate:scram-sha-256',
        'local:cb_runtime_probe:cb_migrate,cb_app:scram-sha-256',
        'local:all:all:reject'
    ] AS rules
), objects AS (
    SELECT c.oid, relowner, relkind, relacl,
           CASE WHEN c.oid = 'public.django_migrations'::regclass THEN ARRAY['SELECT']
                WHEN c.oid = 'public.django_migrations_id_seq'::regclass THEN ARRAY[]::text[]
                WHEN relkind = 'S' THEN ARRAY['USAGE']
                ELSE ARRAY['DELETE','INSERT','SELECT','UPDATE'] END AS wanted
    FROM pg_class c WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r','p','S')
), grants AS (
    SELECT o.oid, o.relowner AS owner_id, o.relacl AS acl, o.wanted FROM objects o
    UNION ALL
    SELECT oid, nspowner, nspacl, ARRAY['USAGE'] FROM pg_namespace WHERE nspname = 'public'
    UNION ALL
    SELECT oid, defaclrole, defaclacl,
           CASE WHEN defaclobjtype = 'S' THEN ARRAY['USAGE']
                ELSE ARRAY['DELETE','INSERT','SELECT','UPDATE'] END
    FROM pg_default_acl
)
SELECT current_user = 'postgres' AND session_user = 'postgres'
   AND current_database() = 'chaadbaad' AND datname = current_database()
   AND :'project' ~ '^cbhist-[0-9a-f]{24}$' AND current_setting('cluster_name') = :'project'
   AND (SELECT system_identifier::text FROM pg_control_system()) = :'expected'
   AND current_setting('server_version_num') = '190000' AND NOT pg_is_in_recovery()
   AND current_setting('data_directory') = '/var/lib/postgresql/historical'
   AND current_setting('hba_file') = '/var/lib/postgresql/historical/pg_hba.conf'
   AND current_setting('listen_addresses') = '' AND inet_server_addr() IS NULL
   AND current_setting('unix_socket_directories') = '/var/run/postgresql'
   AND current_setting('unix_socket_permissions')::int = 770
   AND current_setting('port') = '5432' AND current_setting('password_encryption') = 'scram-sha-256'
   AND pg_encoding_to_char(encoding) = 'UTF8' AND datlocprovider = 'c'
   AND datcollate = 'en_US.UTF-8' AND datctype = 'en_US.UTF-8'
   AND datcollversion = '2.41' AND pg_database_collation_actual_version(oid) = '2.41'
   AND NOT EXISTS (SELECT FROM pg_prepared_xacts)
   AND NOT EXISTS (SELECT FROM pg_stat_activity WHERE backend_type = 'client backend'
                   AND pid <> pg_backend_pid())
   AND NOT EXISTS (SELECT FROM pg_hba_file_rules WHERE error IS NOT NULL OR coalesce(cardinality(options), 0) <> 0)
   AND (SELECT array_agg(type || ':' || array_to_string(database, ',') || ':' ||
                         array_to_string(user_name, ',') || ':' || auth_method ORDER BY rule_number)
        FROM pg_hba_file_rules) = (SELECT rules FROM expected_hba)
   AND (SELECT count(*) FROM pg_authid
        WHERE rolname IN ('cb_app', 'cb_migrate') AND rolcanlogin AND NOT rolsuper
          AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
          AND rolpassword LIKE 'SCRAM-SHA-256$%') = 2
   AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member IN ('cb_app'::regrole,'cb_migrate'::regrole)
                   OR roleid IN ('cb_app'::regrole,'cb_migrate'::regrole))
   AND datdba = 'postgres'::regrole
   AND has_database_privilege('cb_migrate', oid, 'CONNECT')
   AND NOT has_database_privilege('cb_migrate', oid, 'CREATE,TEMP,CONNECT WITH GRANT OPTION')
   AND NOT has_database_privilege('cb_app', oid, 'CONNECT,CREATE,TEMP')
   AND NOT EXISTS (SELECT FROM pg_database d WHERE d.datallowconn AND
                   has_database_privilege('cb_app', d.oid, 'CONNECT,CREATE,TEMP'))
   AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname !~ '^pg_'
                   AND nspname NOT IN ('information_schema','public'))
   AND NOT EXISTS (SELECT FROM pg_attribute a JOIN objects o ON a.attrelid = o.oid
                   WHERE a.attacl IS NOT NULL)
   AND (SELECT count(*) FROM pg_default_acl) = 2
   AND (SELECT count(*) FROM pg_default_acl WHERE defaclnamespace = 'public'::regnamespace
        AND defaclobjtype IN ('r','S')) = 2
   AND NOT EXISTS (
       SELECT FROM grants g WHERE owner_id <> 'cb_migrate'::regrole
       OR EXISTS (SELECT FROM aclexplode(g.acl) a WHERE a.grantee <> g.owner_id
                  AND (a.grantee <> 'cb_app'::regrole OR a.is_grantable OR a.grantor <> g.owner_id))
       OR ARRAY(SELECT privilege_type FROM aclexplode(g.acl)
                WHERE grantee = 'cb_app'::regrole ORDER BY privilege_type COLLATE "C") <> g.wanted
   )
FROM pg_database WHERE datname = current_database();
ROLLBACK;

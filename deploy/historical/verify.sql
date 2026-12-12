-- Exact historical set plus the nine approved successors in migrate.py.
WITH ledger AS (
    SELECT app || '.' || name AS node FROM public.django_migrations
), forward(node) AS (
    VALUES ('authentication.0005_location_access_revision'),
           ('authentication.0006_authentication_protection'),
           ('authentication.0007_retire_legacy_reset_otps'),
           ('orders.0005_wallet_verification_integrity'),
           ('orders.0006_fulfillment_reservation_integrity'),
           ('orders.0007_checkout_identity'),
           ('orders.0008_order_rider_location'),
           ('orders.0009_delivery_pin_attempts'),
           ('pandits.0002_booking_integrity')
), previous AS (
    SELECT node FROM ledger EXCEPT SELECT node FROM forward
)
SELECT current_setting('server_version_num') = '190000'
   AND current_setting('data_directory') = '/var/lib/postgresql/historical'
   AND current_setting('listen_addresses') = '' AND NOT pg_is_in_recovery()
   AND (SELECT system_identifier::text FROM pg_control_system()) = :'expected'
   AND pg_encoding_to_char(encoding) = 'UTF8' AND datlocprovider = 'c'
   AND datcollate = 'en_US.UTF-8' AND datctype = 'en_US.UTF-8'
   AND datcollversion = '2.41' AND pg_database_collation_actual_version(oid) = '2.41'
   AND (SELECT count(*) FROM ledger) = 56
   AND NOT EXISTS (SELECT node FROM forward EXCEPT SELECT node FROM ledger)
   AND (SELECT encode(sha256(convert_to(string_agg(node, E'\n' ORDER BY node COLLATE "C"), 'UTF8')), 'hex')
        FROM previous) = '5f8998ca5d3d06b5acc5175798f008f9dc32030512d97f4a3daa6531997aa05b'
   AND (SELECT count(*) FROM pg_authid
        WHERE rolname IN ('cb_migrate','cb_app') AND rolcanlogin AND NOT rolsuper
          AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
          AND rolpassword LIKE 'SCRAM-SHA-256$%') = 2
   AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member IN ('cb_app'::regrole,'cb_migrate'::regrole))
   AND has_database_privilege('cb_app', oid, 'CONNECT')
   AND NOT has_database_privilege('cb_app', oid, 'CREATE,TEMP')
   AND NOT has_schema_privilege('cb_app', 'public', 'CREATE')
   AND has_schema_privilege('cb_app', 'public', 'USAGE')
   AND has_table_privilege('cb_app', 'public.django_migrations', 'SELECT')
   AND NOT has_table_privilege('cb_app', 'public.django_migrations',
       'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   AND NOT has_any_column_privilege('cb_app', 'public.django_migrations', 'INSERT,UPDATE,REFERENCES')
   AND NOT has_sequence_privilege('cb_app', 'public.django_migrations_id_seq', 'SELECT,USAGE,UPDATE')
   AND NOT EXISTS (
       SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace
       AND relkind IN ('r','p','S') AND relowner <> 'cb_migrate'::regrole
   )
FROM pg_database WHERE datname = 'chaadbaad';

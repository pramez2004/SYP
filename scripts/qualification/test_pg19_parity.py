"""R5 schema-only fixtures. No connection, Docker, private evidence or Django needed."""
import re
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from recovery_parity import compare, logical

RESTORED = (HERE / 'test_pg19_tables.sql').read_bytes() + b'\n\n'
# Produce the other fixture independently from the observed expression syntax.
# The four complete block hashes and all five line pairs are checked against R5.
SOURCE = re.sub(
    rb'ANY \(ARRAY\[(.*?)\]\)',
    lambda match: b'ANY ((ARRAY[' + re.sub(
        rb"\(('[a-z_]+'::character varying)\)::text", rb'\1', match[1]) + b'])::text[])',
    RESTORED,
).replace(b'CHECK (((latitude', b'CHECK ((((latitude').replace(
    b' AND ((longitude >=', b') AND ((longitude >=')

# Migration names and public COPY roster only. Timestamps, IDs and rows below
# are generated. These tests never read a database or an application setting.
NODES = """
admin.0001_initial admin.0002_logentry_remove_auto_add admin.0003_logentry_add_action_flag_choices
auth.0001_initial auth.0002_alter_permission_name_max_length auth.0003_alter_user_email_max_length
auth.0004_alter_user_username_opts auth.0005_alter_user_last_login_null
auth.0006_require_contenttypes_0002 auth.0007_alter_validators_add_error_messages
auth.0008_alter_user_username_max_length auth.0009_alter_user_last_name_max_length
auth.0010_alter_group_name_max_length auth.0011_update_proxy_permissions
auth.0012_alter_user_first_name_max_length authentication.0001_initial
authentication.0002_passwordresetotp authentication.0003_alter_user_role_deliverypartnerprofile
authentication.0004_alter_user_role authentication.0005_location_access_revision
authentication.0006_authentication_protection authentication.0007_retire_legacy_reset_otps
contenttypes.0001_initial contenttypes.0002_remove_content_type_name festivals.0001_initial
festivals.0002_pujaitem_product festivals.0003_festival_tradition
festivals.0004_liferitual_liferitualitem_liferitualstep festivals.0005_trackedcelebration
festivals.0006_trackedcelebration_final_check_done_and_more marketplace.0001_initial
marketplace.0002_product_image_url_product_short_description_and_more orders.0001_initial
orders.0002_order_delivery_details orders.0003_order_payment_status_alter_order_payment_method_and_more
orders.0004_order_assigned_at_order_delivery_otp_and_more orders.0005_wallet_verification_integrity
orders.0006_fulfillment_reservation_integrity orders.0007_checkout_identity
orders.0008_order_rider_location orders.0009_delivery_pin_attempts pandits.0001_initial
pandits.0002_booking_integrity sessions.0001_initial token_blacklist.0001_initial
token_blacklist.0002_outstandingtoken_jti_hex token_blacklist.0003_auto_20171017_2007
token_blacklist.0004_auto_20171017_2013 token_blacklist.0005_remove_outstandingtoken_jti
token_blacklist.0006_auto_20171017_2113 token_blacklist.0007_auto_20171017_2214
token_blacklist.0008_migrate_to_bigautofield token_blacklist.0010_fix_migrate_to_bigautofield
token_blacklist.0011_linearizes_history token_blacklist.0012_alter_outstandingtoken_user
token_blacklist.0013_alter_blacklistedtoken_options_and_more
""".split()
TABLES = """
auth_group auth_group_permissions auth_permission authentication_authratebucket
authentication_deliverypartnerprofile authentication_locationaccessrevision
authentication_passwordresetchallenge authentication_passwordresetotp authentication_recoveryidentity
authentication_user authentication_user_groups authentication_user_user_permissions django_admin_log
django_content_type django_migrations django_session festivals_festival festivals_liferitual
festivals_liferitualitem festivals_liferitualstep festivals_pujaitem festivals_ritualstep
festivals_trackedcelebration marketplace_category marketplace_product marketplace_shop orders_cartitem
orders_cartstate orders_checkout orders_order orders_orderitem orders_orderriderlocation
orders_ordertrackingevent orders_paymentreconciliationreceipt orders_paymenttransaction
orders_paymenttransaction_orders pandits_bookingmessage pandits_panditbooking pandits_panditprofile
pandits_panditprofile_specialties pandits_panditreview token_blacklist_blacklistedtoken
token_blacklist_outstandingtoken
""".split()
NO_ID = {'authentication_locationaccessrevision', 'authentication_passwordresetchallenge',
         'django_session', 'orders_orderriderlocation'}


def dump(schema=RESTORED, rows=b'x\ny\nx\n'):
    data = bytearray(b'-- PostgreSQL database dump\n\\restrict abc\n'
                     b'-- Dumped from database version 19.0 (Debian 19.0-1.pgdg13+1)\n'
                     b'-- Dumped by pg_dump version 19.0\n\n')
    data.extend(schema)
    for table in TABLES:
        if table == 'django_migrations':
            data.extend(b'COPY public.django_migrations (id, app, name, applied) FROM stdin;\n')
            for i, node in enumerate(NODES, 1):
                app, name = node.split('.')
                data.extend(f'{i}\t{app}\t{name}\t2026-01-01 00:00:00+00\n'.encode())
        else:
            data.extend(f'COPY public.{table} (id) FROM stdin;\n'.encode())
            if table == 'auth_group':
                data.extend(rows)
        data.extend(b'\\.\n')
    for table in TABLES:
        if table not in NO_ID:
            data.extend(f"SELECT pg_catalog.setval('public.{table}_id_seq', 3, true);\n".encode())
    return bytes(data) + b'\\unrestrict abc\n'


def inventory(sql):
    return logical(sql, pg19_56=True)


class PG19Parity(unittest.TestCase):
    def test_only_explicit_profile_maps_to_original_bytes(self):
        source, restored = dump(SOURCE), dump()
        self.assertNotEqual(logical(source), logical(restored))
        self.assertEqual(inventory(source), logical(source))
        self.assertEqual(inventory(restored), logical(source))
        self.assertEqual(inventory(source)[1:], (43, 39))
        with self.assertRaises(ValueError):
            logical(restored, pg19_56='false')

    def test_unrelated_quoted_identifier_kept_exact(self):
        prefix = b'CREATE TABLE public.festivals_ritualstep (\n    "order" integer NOT NULL\n);\n\n\n'
        expected = inventory(dump(prefix + SOURCE))
        self.assertEqual(expected, inventory(dump(prefix + RESTORED)))
        self.assertNotEqual(expected, inventory(dump(prefix.replace(b'"order"', b'"other"') + RESTORED)))

    def test_near_matches_in_both_forms(self):
        for schema in (SOURCE, RESTORED):
            for old, new in (
                (b'orders_valid_stock_reservation', b'orders_valid_stock_reservation2'),
                (b'orders_rider_fix_coordinate_bounds', b'other_bounds'),
                (b'orders_rider_fix_source', b'unknown'),
                (b'orders_khalti_initiation_shape', b'orders_khalti_other'),
                (b'pandit_booking_canonical_status', b'pandit_fake'),
                (b'product_id IS NOT NULL', b'product_id IS NULL'),
                (b'quantity > 0', b'quantity >= 0'),
                (b' AND (quantity', b' OR (quantity'),
                (b"'reserved'", b"'pending'"), (b"'demo'", b"'device'"),
                (b"'binding_conflict'", b"'conflict'"), (b"'declined'", b"'accepted'"),
                (b'::character varying', b'::text'), (b'::text = ANY', b'::varchar = ANY'),
                (b'::numeric', b'::real'), (b'ANY (', b'ALL ('),
                (b"'-90'", b"'-89'"), (b'(90)', b'(91)'),
                (b"'-180'", b"'-181'"), (b'(180)', b'(179)'),
                (b'longitude <=', b'longitude <'), (b'latitude >=', b'longitude >='),
                (b'public.orders_orderitem', b'other.orders_orderitem'),
                (b'public.orders_orderitem', b'public.other'),
                (b'customer_revision bigint', b'customer_revision integer'),
                (b'CHECK (((reservation_state', b'CHECK (TRUE) /* ((reservation_state'),
            ):
                with self.subTest(old=old, source=schema is SOURCE):
                    self.assertIn(old, schema)
                    with self.assertRaises(ValueError):
                        inventory(dump(schema.replace(old, new, 1)))

    def test_missing_duplicate_and_misplaced(self):
        first = RESTORED.split(b'\n);\n\n\n', 1)[0] + b'\n);\n\n\n'
        check = next(x for x in first.splitlines(True) if b'orders_valid_stock_reservation' in x)
        for schema in (RESTORED[len(first):], first + RESTORED, RESTORED.replace(check, b''),
                       RESTORED.replace(check, check * 2), RESTORED + check,
                       b'/*\n' + RESTORED + b'*/\n', b'DO $$\n' + RESTORED + b'$$;\n',
                       b'SELECT "\n' + RESTORED + b'";\n', b"SELECT '\n" + RESTORED + b"';\n",
                       b'COPY public.fake (id) FROM stdin;\n' + RESTORED + b'\\.\n'):
            with self.assertRaises(ValueError):
                inventory(dump(schema))

    def test_unreviewed_hybrid_in_rider_table(self):
        def bounds(schema):
            return next(line for line in schema.splitlines() if b'orders_rider_fix_coordinate_bounds' in line)
        with self.assertRaises(ValueError):
            inventory(dump(RESTORED.replace(bounds(RESTORED), bounds(SOURCE))))

    def test_profile_substitution_and_wrong_version(self):
        raw = dump()
        for old, new in ((b'19.0', b'18.0'), (b'pg_dump version 19.0', b'pg_dump version 19.1'),
                         (b'0001_initial', b'0001_unknown'), (b'admin\t', b'ad\tmin'),
                         (b'(id, app, name, applied)', b'(id, name, app, applied)'),
                         (b'public.auth_group (', b'public.fake ('),
                         (b'public.auth_group_id_seq', b'public.other_id_seq')):
            self.assertIn(old, raw)
            with self.assertRaises(ValueError):
                inventory(raw.replace(old, new, 1))
        for count in (47, 55, 57):
            lines = raw.splitlines(True)
            start = next(i for i, x in enumerate(lines) if x.startswith(b'COPY public.django_migrations')) + 1
            lines[start:start+56] = (lines[start:start+56] + [lines[start]])[:count]
            with self.assertRaises(ValueError):
                inventory(b''.join(lines))

    def test_strict_remainder_and_multiplicity(self):
        expected = inventory(dump(SOURCE))
        self.assertEqual(expected, inventory(dump(rows=b'x\nx\ny\n')))
        for changed in (dump(rows=b'x\ny\n'), dump(rows=b'x\ny\nz\n'),
                        dump().replace(b'3, true', b'4, true', 1),
                        dump().replace(b'3, true', b'3, false', 1),
                        dump().replace(b'2026-', b'2025-', 1),
                        dump().replace(b'auth_group (id)', b'auth_group (other)'),
                        dump().replace(b'\\unrestrict', b'ALTER TABLE public.other ENABLE TRIGGER ALL;\n\\unrestrict')):
            with self.assertRaisesRegex(ValueError, 'Logical mismatch'):
                compare((expected, {}), (inventory(changed), {}))
        with self.assertRaisesRegex(ValueError, 'Media mismatch'):
            compare((expected, {'orphan': 1}), (inventory(dump()), {'orphan': 2}))

    def test_lookalikes_in_rows_are_data(self):
        lines = [next(line for line in sql.splitlines() if b'orders_rider_fix_source' in line)
                 for sql in (SOURCE, RESTORED)]
        self.assertNotEqual(*(inventory(dump(rows=line + b'\n')) for line in lines))


if __name__ == '__main__':
    unittest.main()

"""Emit standalone PG19 SELECTs for an empty, isolated single-user test database."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_pg19_parity import RESTORED, SOURCE


def nullable(*names):
    # Each of these variables occurs only in IS NULL / IS NOT NULL predicates.
    return {name: 'NULL, 1' for name in names}


def texts(*values):
    return 'NULL::varchar, ' + ', '.join(f"'{v}'::varchar" for v in values)


# Cover every nullability and equality partition, including a value outside
# each list. Include the nearest representable points around each numeric bound.
CASES = {
    'orders_valid_stock_reservation': (
        dict(product_id='NULL::bigint, 1', quantity='NULL::integer, -1, 0, 1',
             reservation_state=texts('reserved', 'released', 'consumed', 'other', 'Reserved')),
        'quantity > 0', 'quantity >= 0'),
    'orders_rider_fix_source': (
        dict(source=texts('device', 'demo', 'other', 'Demo', 'demo ')),
        "'demo'", "'other'"),
    'orders_rider_fix_coordinate_bounds': (
        {name: 'NULL::numeric(9,6), 0, ' + ', '.join(
            f'({sign}{bound} + {step})::numeric(9,6)'
            for sign in ('-', '') for step in ('-0.000001', '0', '0.000001'))
         for name, bound in [('latitude', 90), ('longitude', 180)]},
        'latitude >=', 'latitude >'),
    'orders_khalti_initiation_shape': (
        dict(**nullable('initiation_claim', 'initiation_claimed_at', 'initiation_outcome_at', 'checkout_id'),
             initiation_outcome=texts('', 'ambiguous', 'binding_conflict', 'persistence_failure', 'other'),
             initiation_state=texts('not_started', 'dispatching', 'uncertain', 'ready', 'other'),
             gateway=texts('esewa', 'khalti', 'other'), pidx=texts('', 'other')),
        "'binding_conflict'", "'other'"),
    'pandit_booking_canonical_status': (
        dict(**nullable('scheduled_start_at', 'accepted_at', 'completed_at',
                        'customer_confirmed_at', 'service_declared_at'),
             status=texts('requested', 'declined', 'consulted', 'confirmed',
                          'completed', 'cancelled', 'other')),
        "'declined'", "'other'"),
}


def expression(schema, name):
    line, = re.findall(r'^    CONSTRAINT ' + name + r' CHECK (.+)$', schema.decode(), re.M)
    return line.removesuffix(',')


def queries():
    for name, (domains, old, new) in CASES.items():
        a, b = expression(SOURCE, name), expression(RESTORED, name)
        if a == b or b.count(old) != 1:
            raise ValueError('Invalid witness')
        mutant = b.replace(old, new)
        inputs = ', '.join(f'unnest(ARRAY[{values}]) AS v{i}({column})'
                           for i, (column, values) in enumerate(domains.items()))
        # IS DISTINCT FROM detects FALSE versus UNKNOWN as well as TRUE versus UNKNOWN.
        yield (f"SELECT '{name}' AS predicate, count(*) AS cases, "
               "count(*) FILTER (WHERE a IS DISTINCT FROM b) AS differences, "
               "count(*) FILTER (WHERE a IS DISTINCT FROM mutant) AS detected, "
               "count(*) FILTER (WHERE a IS NULL) AS unknowns "
               f"FROM (SELECT {a} AS a, {b} AS b, {mutant} AS mutant FROM {inputs}) AS comparisons;")


if __name__ == '__main__':
    for query in queries():
        print(query)

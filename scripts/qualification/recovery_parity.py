"""Strict comparison for the trusted, bounded Linux PG19 synthetic recovery set."""
import io
import re
import tarfile
from hashlib import sha256
from pathlib import PurePosixPath


# R5 source and restored pg_restore blocks, including the public TABLE header,
# all columns, constraints and trailing newlines. Never match SQL fragments alone.
_TABLE_BLOCKS = {
    b'orders_orderitem': (
        '3b5433c5639f984e94629fb8fd08028d268425c12c3183b7eb2f62bd6364b457',
        '764829d4e1ef9845771c5e5473cb442cfb5373e9e78086353d1f8ce15ce989a7',
    ),
    b'orders_orderriderlocation': (
        'b00ac676aa293da6688afe9f9afb88a013f8f4e13c837376a2f732412e0b03d8',
        '63b2475682b4a0bdcc9762448ca7b88ca1ea0d8ae68474713a85d23e988dc700',
    ),
    b'orders_paymenttransaction': (
        '759b42c5eb3d8198cbef93482427de0e58c75201982e4278d03f0bc812c0e3da',
        '079d763541d8e1a003533014306e87b8a00e49fb8fde21077c7df60d6cc31adf',
    ),
    b'pandits_panditbooking': (
        '727e9d6451afbbb3222f8db5142130b4fd927d9ae99f431711a16a78b59bac65',
        '966ab0fdc48b9565587a4c5140b3dea68e9b00d4d38455a445a5cd82b66be573',
    ),
}
# The literal lists and order are fixed by the four migration definitions.
_ARRAYS = {
    b'orders_orderitem': (b'reserved', b'released', b'consumed'),
    b'orders_orderriderlocation': (b'device', b'demo'),
    b'orders_paymenttransaction': (b'ambiguous', b'binding_conflict', b'persistence_failure'),
    b'pandits_panditbooking': (b'requested', b'declined'),
}


def _source_block(table, block):
    """Undo exactly the reviewed PG19 renderings, retaining the source bytes."""
    source, restored = _TABLE_BLOCKS[table]
    digest = sha256(block).hexdigest()
    if digest == source:
        return block
    if digest != restored:
        raise ValueError('Unrecognized PG19 table definition')
    terms = [b"'" + value + b"'::character varying" for value in _ARRAYS[table]]
    elements = b', '.join(b'(' + term + b')::text' for term in terms)
    block = block.replace(b'ANY (ARRAY[' + elements + b'])',
                          b'ANY ((ARRAY[' + b', '.join(terms) + b'])::text[])', 1)
    if table == b'orders_orderriderlocation':
        block = block.replace(b'CHECK (((latitude', b'CHECK ((((latitude', 1)
        block = block.replace(b' AND ((longitude >=', b') AND ((longitude >=', 1)
    if sha256(block).hexdigest() != source:
        raise ValueError('Unexpected PG19 source definition')
    return block


def _pg19_schema(sql):
    # Only pre-data DDL in the bounded, trusted pg_restore stream. Never
    # search COPY data for a constraint, even when a row resembles SQL.
    first_copy = sql.index(b'\nCOPY ') + 1
    ddl = sql[:first_copy]
    # Ordinary quoted columns are valid. This bounded profile contains no
    # multiline quotes, dollar bodies or block comments enclosing fake DDL.
    if b'/*' in ddl or b'$' in ddl or any(
            line.count(b"'") % 2 or line.count(b'"') % 2 for line in ddl.splitlines()):
        raise ValueError('Unexpected pre-data context')
    for prefix in (b'-- Dumped from database version ', b'-- Dumped by pg_dump version '):
        versions = [line[len(prefix):] for line in ddl.splitlines() if line.startswith(prefix)]
        if len(versions) != 1 or not re.fullmatch(rb'19\.0(?: \([^\r\n()]+\))?', versions[0]):
            raise ValueError('Expected PG19.0 dump')
    for table in _TABLE_BLOCKS:
        header = b'--\n-- Name: ' + table + b'; Type: TABLE; Schema: public; Owner: -\n--\n\n'
        create = b'CREATE TABLE public.' + table + b' ('
        if ddl.count(b'\n' + header + create) != 1 or ddl.count(create) != 1:
            raise ValueError('Missing or duplicate PG19 table')
        start = ddl.index(header + create)
        end = ddl.index(b'\n);\n\n\n', start) + len(b'\n);\n\n\n')
        for name in re.findall(rb'    CONSTRAINT (\w+) CHECK ', ddl[start:end]):
            if ddl.count(b'CONSTRAINT ' + name + b' ') != 1:
                raise ValueError('Duplicate constraint')
        ddl = ddl[:start] + _source_block(table, ddl[start:end]) + ddl[end:]
    return ddl + sql[first_copy:]


def _profile_hash(names):
    return sha256(b'\n'.join(sorted(names))).hexdigest()


def _check_ledger(rows):
    # SHA-256 of the sorted 56 app<TAB>name pairs, LF-separated. ID and
    # timestamp remain part of the comparison, independent of this profile gate.
    pairs = []
    for row in rows:
        _, app, name, _ = row.split(b'\t')
        pairs.append(app + b'\t' + name)
    expected = 'd89ca944149d536344d9de19682f1c3ea342458a2e36ef5ce69c60b38a90e20b'
    if len(pairs) != 56 or _profile_hash(pairs) != expected:
        raise ValueError('Unexpected migration history')


def logical(sql, *, pg19_56=False):
    """Compare exact inventories. Only explicitly selected PG19/56 dumps use R5 rules."""
    if type(pg19_56) is not bool:
        raise ValueError('Expected explicit PG19/56 selection')
    if pg19_56:
        sql = _pg19_schema(sql)
    ledger_seen = False
    result = []
    rows = None
    guard = None
    tables = set()
    sequences = set()
    for line in sql.split(b'\n'):
        if rows is not None:
            if line == b'\\.':
                if pg19_56 and result[-1].startswith(b'COPY public.django_migrations '):
                    if ledger_seen or result[-1] != b'COPY public.django_migrations (id, app, name, applied) FROM stdin;':
                        raise ValueError('Unexpected migration COPY')
                    _check_ledger(rows)
                    ledger_seen = True
                result.extend(sorted(rows))
                rows = None
            else:
                rows.append(line)
                continue
        elif line.startswith(b'COPY '):
            if not re.fullmatch(rb'COPY public\.\w+ \(.+\) FROM stdin;', line) or line in tables:
                raise ValueError('Unexpected COPY')
            tables.add(line)
            rows = []
        elif line.startswith(b'SELECT pg_catalog.setval('):
            if line in sequences:
                raise ValueError('Duplicate sequence state')
            sequences.add(line)
        elif line.startswith(b'\\restrict '):
            if guard is not None or not re.fullmatch(rb'\\restrict [A-Za-z0-9]+', line):
                raise ValueError('Unexpected guard')
            guard = line.split()[1]
            continue
        elif line.startswith(b'\\unrestrict '):
            if not guard or line.split()[1:] != [guard]:
                raise ValueError('Mismatched guard')
            guard = b''
            continue
        result.append(line)
    if guard != b'' or rows is not None or not tables or not sequences:
        raise ValueError('Incomplete logical inventory')
    if pg19_56:
        # Independently pinned R5 object names. Counts alone admit substitutions.
        copies = [line.split()[1].removeprefix(b'public.') for line in tables]
        states = []
        for line in sequences:
            match = re.fullmatch(rb"SELECT pg_catalog\.setval\('public\.(\w+)', \d+, (true|false)\);", line)
            if not match:
                raise ValueError('Unexpected sequence syntax')
            states.append(match[1])
        if (not ledger_seen or len(sequences) != 39
                or _profile_hash(copies) != '5eef8338b2ee060bacf174af9b638893bf96bbcd618211db231ef3d81ac36880'
                or _profile_hash(states) != 'e2eb6db9355925668e507f947a5477b81d7adea45f100c201b7cf2b5289e50bc'):
            raise ValueError('Unexpected PG19/56 inventory')
    return sha256(b'\n'.join(result)).hexdigest(), len(tables), len(sequences)


def media(archive):
    """Read only. Keep every directory, file, permission, owner and orphan."""
    inventory = {}
    with tarfile.open(fileobj=io.BytesIO(archive), mode='r:') as stream:
        for member in stream:
            path = PurePosixPath(member.name)
            if (not path.parts or path.parts[0] != 'uploads' or '..' in path.parts
                    or str(path) != member.name or member.name in inventory
                    or not (member.isdir() or member.isfile()) or member.pax_headers):
                raise ValueError('Unsafe or duplicate media entry')
            content = sha256(stream.extractfile(member).read()).hexdigest() if member.isfile() else None
            inventory[member.name] = (member.type, member.uid, member.gid, member.mode, member.size, content)
    if not inventory or inventory.get('uploads', (None,))[0] != tarfile.DIRTYPE:
        raise ValueError('Missing media root')
    return inventory


def compare(expected, observed):
    """Expected must come from the independently selected cutoff, never from the target."""
    if expected[0] != observed[0]:
        raise ValueError('Logical mismatch')
    if expected[1] != observed[1]:
        raise ValueError('Media mismatch')

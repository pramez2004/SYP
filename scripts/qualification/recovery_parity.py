"""Strict comparison for the trusted, bounded Linux PG19 synthetic recovery set."""
import io
import re
import tarfile
from hashlib import sha256
from pathlib import PurePosixPath


def logical(sql):
    """Canonicalize only the random psql guard and COPY order, retaining duplicates."""
    result = []
    rows = None
    guard = None
    tables = set()
    sequences = set()
    for line in sql.split(b'\n'):
        if rows is not None:
            if line == b'\\.':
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

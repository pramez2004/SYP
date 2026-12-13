import io
import sys
import tarfile
import unittest
from pathlib import Path

here = Path(__file__).resolve().parent
sys.path[:0] = [str(here), str(here.parents[1] / 'deploy/historical')]
from recover56 import exact_history
from recovery_parity import compare, logical, media


def sample(rows=b'a\nb\na', guard=b'abc'):
    return (b'\\restrict ' + guard + b'\nCOPY public.test (name) FROM stdin;\n' + rows +
            b"\n\\.\nSELECT pg_catalog.setval('public.seq', 9, true);\n\\unrestrict " + guard + b'\n')


def files(name, payload=b'synthetic', mode=0o600, kind=tarfile.REGTYPE):
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode='w') as stream:
        root = tarfile.TarInfo('uploads')
        root.type = tarfile.DIRTYPE
        stream.addfile(root)
        obj = tarfile.TarInfo(name)
        obj.size, obj.mode, obj.type = len(payload), mode, kind
        stream.addfile(obj, io.BytesIO(payload))
    return out.getvalue()


class RecoveryTests(unittest.TestCase):
    def test_equal_count_substitution_duplicates_and_tuple_boundaries(self):
        rows = [('app', f'node.{i}') for i in range(56)]
        exact_history(rows, rows)
        for wrong in [('wrong', 'name'), rows[1], ('app.node', '0')]:
            with self.assertRaises(SystemExit):
                exact_history([wrong, *rows[1:]], rows)

    def test_row_order_and_guard(self):
        self.assertEqual(logical(sample()), logical(sample(b'b\na\na', b'different')))

    def test_duplicate_columns_and_sequence_changes(self):
        source = sample()
        for altered in (sample(b'b\na'), source.replace(b'(name)', b'(id)'),
                        source.replace(b'true', b'false'), source.replace(b'9', b'10')):
            with self.assertRaisesRegex(ValueError, 'Logical mismatch'):
                compare((logical(source), {}), (logical(altered), {}))

    def test_incomplete(self):
        for altered in (sample().replace(b'\\.', b''), sample()[:-6]):
            with self.assertRaises(ValueError):
                logical(altered)

    def test_stale_media_and_orphan_metadata(self):
        seal = media(files('uploads/orphan'))
        for altered in (files('uploads/renamed'), files('uploads/orphan', b'changed'),
                        files('uploads/orphan', mode=0o644)):
            with self.assertRaisesRegex(ValueError, 'Media mismatch'):
                compare(('same', seal), ('same', media(altered)))

    def test_link_marker_and_escape(self):
        for altered in (files('uploads/link', b'', kind=tarfile.SYMTYPE),
                        files('.cb-pair'), files('uploads/../bad')):
            with self.assertRaises(ValueError):
                media(altered)


if __name__ == '__main__':
    unittest.main()

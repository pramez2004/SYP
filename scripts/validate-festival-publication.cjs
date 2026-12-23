// Run from the repository with the existing backend venv and mobile dev dependencies.
// Import the actual maintained catalogue under isolated test settings. No database calls.
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('../mobile/node_modules/typescript');

const root = path.resolve(__dirname, '..');
const python = process.platform === 'win32' ? 'venv/Scripts/python.exe' : 'venv/bin/python';
const input = JSON.parse(execFileSync(path.resolve(root, 'backend', python), ['-IB', '-c', `
import json, os, sys
from datetime import date
sys.path.insert(0, os.getcwd())
os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings_test'
import django
django.setup()
from apps.festivals.management.commands import seed_data as seed
entries = seed.FESTIVAL_SEEDS
seed.validate_catalogue(entries)
print(json.dumps(dict(entries=entries, digest=seed.catalogue_digest(entries),
                      reviewed=seed.REVIEWED_CATALOGUE, revision=seed.CALENDAR_REVISION),
                 default=date.isoformat))
`], { cwd: path.join(root, 'backend'), encoding: 'utf8' }));

// Use the same pure adapter and in-memory transpilation as mobile/tests/calendar.test.cjs.
const source = readFileSync(path.join(root, 'mobile/src/utils/bsCalendar.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const adapter = {};
new Function('exports', outputText)(adapter);
const { calendar } = adapter;
if (calendar.revision !== input.revision) throw Error('Review the changed Calendar adapter revision.');

const counts = { bounded: 0, qualified: 0, provisional: 0 };
for (const row of input.entries) {
  for (const [field, prefix] of [['date_start', 'bs_'], ['date_end', 'bs_end_']]) {
    const ad = row[field];
    if (ad === null) continue;
    const parts = ['year', 'month', 'day'].map(key => row[prefix + key]);
    const label = parts.map(n => String(n).padStart(2, '0')).join('-');
    const context = `${row.slug} ${field}: ${ad} / BS ${label}`;
    if (ad < calendar.firstAd || ad > calendar.lastAd ||
        parts[0] < calendar.minYear || parts[0] > calendar.maxYear) {
      throw Error(`${context} outside supported conversion range. Review separately.`);
    }
    const expected = calendar.adToBs(ad).iso;
    if (expected !== label || calendar.bsToAd(...parts).iso !== ad) {
      throw Error(`${context} disagrees with ${calendar.revision} (BS ${expected}).`);
    }
    counts[calendar.provenance(ad).confidence]++;
  }
}
console.log(calendar.revision, input.entries.length, 'editions, endpoint counts', counts);
console.log('Catalogue SHA-256:', input.digest);
if (input.digest !== input.reviewed) {
  throw Error('Catalogue changed. Review the diff, edition evidence and adapter results before updating the pin.');
}

#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const asyncStorage = '@react-native-async-storage/async-storage';

function json(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function verifyLock(root) {
  const manifest = json(path.join(root, 'package.json'));
  const lock = json(path.join(root, 'package-lock.json'));
  assert.equal(lock.lockfileVersion, 3);
  const { '': lockRoot, ...packages } = lock.packages;
  assert.equal(lockRoot.name, manifest.name);
  assert.equal(lockRoot.version, manifest.version);
  assert.deepEqual(lockRoot.dependencies, manifest.dependencies);
  assert.deepEqual(lockRoot.devDependencies, manifest.devDependencies);
  assert.equal(manifest.dependencies[asyncStorage], '2.2.0');
  for (const entry of [lockRoot, ...Object.values(packages)]) {
    for (const kind of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const spec of Object.values(entry[kind] ?? {})) {
        assert.ok(typeof spec === 'string' && /^[0-9A-Za-z.*+<>=~^| -]+$/.test(spec),
          'Lock requires registry version ranges without URL, Git or filesystem dependencies.');
      }
    }
  }
  for (const [name, entry] of Object.entries(packages)) {
    const validRegistrySpec = typeof entry.resolved === 'string'
      && /^https:\/\/registry\.npmjs\.org\/[^?#\s]+\.tgz$/.test(entry.resolved);
    assert.ok(name.startsWith('node_modules/') && validRegistrySpec && !entry.link
      && /^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity), 'Lock contains a package without a public npm registry URL and SHA-512 integrity.');
    if (name.endsWith(`node_modules/${asyncStorage}`)) {
      assert.equal(entry.version, '2.2.0');
    }
  }
  assert.equal(packages[`node_modules/${asyncStorage}`].version, '2.2.0');
  console.log('Verified mobile manifest/lock consistency, public npm integrity metadata and AsyncStorage 2.2.0.');
}

function localeTree(root, locale, ts) {
  const filename = path.join(root, 'src', 'i18n', `${locale}.ts`);
  const source = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  assert.equal(source.parseDiagnostics.length, 0, `${locale} contains invalid TypeScript syntax.`);
  assert.equal(source.statements.length, 1, `${locale} must declare one translation object.`);
  const [statement] = source.statements;
  assert.ok(ts.isVariableStatement(statement)
    && statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    && (statement.declarationList.flags & ts.NodeFlags.Const));
  const { declarations } = statement.declarationList;
  assert.equal(declarations.length, 1);
  assert.ok(ts.isIdentifier(declarations[0].name) && declarations[0].name.text === locale);
  assert.ok(declarations[0].initializer && ts.isObjectLiteralExpression(declarations[0].initializer));
  const structure = new Map();
  let leaves = 0;

  function inspect(node, keys) {
    const key = JSON.stringify(keys);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const placeholders = [...node.text.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)]
        .map((match) => match[1]).sort();
      structure.set(key, ['string', ...placeholders]);
      leaves += 1;
      return;
    }
    if (ts.isArrayLiteralExpression(node)) {
      structure.set(key, ['array']);
      node.elements.forEach((element, index) => inspect(element, [...keys, index]));
      return;
    }
    assert.ok(ts.isObjectLiteralExpression(node), `${locale} translation ${key} has an unsupported value.`);
    structure.set(key, ['object']);
    const names = new Set();
    for (const property of node.properties) {
      assert.ok(ts.isPropertyAssignment(property)
        && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)),
      `${locale} translation ${key} requires explicit property names and values.`);
      const name = property.name.text;
      assert.ok(!names.has(name), `${locale} translation has duplicate key ${JSON.stringify([...keys, name])}.`);
      names.add(name);
      inspect(property.initializer, [...keys, name]);
    }
  }

  inspect(declarations[0].initializer, []);
  return { structure, leaves };
}

function verifyLocales(root) {
  const requireMobile = createRequire(path.join(root, 'package.json'));
  const ts = requireMobile('typescript');
  assert.equal(json(path.join(root, 'node_modules', asyncStorage, 'package.json')).version, '2.2.0');
  assert.equal(ts.version, json(path.join(root, 'package-lock.json')).packages['node_modules/typescript'].version);
  const english = localeTree(root, 'en', ts);
  const nepali = localeTree(root, 'ne', ts);
  assert.ok(english.leaves > 0);
  for (const key of new Set([...english.structure.keys(), ...nepali.structure.keys()])) {
    assert.deepEqual(english.structure.get(key), nepali.structure.get(key),
      `EN/NE translation keys, shapes or named placeholders differ at ${key}.`);
  }
  console.log(`Verified EN/NE structure and named placeholders for ${english.leaves} leaf keys per locale.`);
}

function verifyTestReport(filename) {
  const report = fs.readFileSync(filename, 'utf8');
  const totals = Object.fromEntries([...report.matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/gm)]
    .map(([, kind, count]) => [kind, Number(count)]));
  assert.ok(totals.tests > 0 && totals.tests === totals.pass, 'Every maintained mobile test must pass.');
  for (const kind of ['fail', 'cancelled', 'skipped', 'todo']) {
    assert.equal(totals[kind], 0);
  }
  // The TAP reporter emits a subtest comment for each test, including nested tests.
  const names = [...report.matchAll(/^\s*# Subtest: (.+)$/gm)].map((match) => match[1]);
  assert.equal(names.length, totals.tests);
  assert.equal(new Set(names).size, names.length, 'Duplicate maintained mobile test names.');
}

const [mode, target] = process.argv.slice(2);
switch (mode) {
case 'lock': verifyLock(path.resolve(target)); break;
case 'locales': verifyLocales(path.resolve(target)); break;
case 'test-report': verifyTestReport(target); break;
default: throw new Error('Expected lock, locales or test-report and a target path.');
}

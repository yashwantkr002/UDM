import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const provider = '@vitest/coverage-v8';
const requiredVersion = '5.1.2';
const metrics = ['lines', 'statements', 'functions', 'branches'];
const sourceRoots = ['packages/contracts/src', 'packages/core/src'];
const barrels = new Set(sourceRoots.map((directory) => `${directory}/index.ts`));

function readJson(path) {
  return JSON.parse(readFileSync(join(root, path), 'utf8'));
}

function verifyProvider() {
  const manifest = readJson('package.json');
  const lock = readJson('package-lock.json');
  assert.equal(
    manifest.devDependencies[provider],
    requiredVersion,
    'Install the exact provider first',
  );
  assert.equal(lock.packages[''].devDependencies[provider], requiredVersion);
  assert.equal(lock.packages[`node_modules/${provider}`].version, requiredVersion);
  assert.equal(readJson(`node_modules/${provider}/package.json`).version, requiredVersion);
  assert.equal(manifest.devDependencies.vitest, requiredVersion);
  assert.equal(readJson('node_modules/vitest/package.json').version, requiredVersion);
  console.log(`PASS: exact Vitest and V8 provider ${requiredVersion}`);
}

function sourceFiles() {
  const expected = new Set();
  for (const directory of sourceRoots) {
    const entries = readdirSync(join(root, directory), { recursive: true, withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
        const path = relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/');
        expected.add(path);
      }
    }
  }
  assert.ok(expected.size > barrels.size, 'No executable foundation sources found');
  return expected;
}

function validateCounts(summary, label) {
  for (const metric of metrics) {
    const value = summary[metric];
    assert.ok(
      Number.isSafeInteger(value.total) &&
        Number.isSafeInteger(value.covered) &&
        value.total >= 0 &&
        value.covered >= 0 &&
        value.covered <= value.total,
      `Invalid ${metric} coverage counts for ${label}`,
    );
  }
}

function verifyReport() {
  const expected = sourceFiles();
  const { total, ...files } = readJson('coverage/foundation/coverage-summary.json');
  const seen = new Set();
  validateCounts(total, 'total');
  for (const [name, summary] of Object.entries(files)) {
    const path = relative(root, resolve(root, name)).replaceAll('\\', '/');
    assert.ok(expected.has(path), `Unexpected coverage source: ${path}`);
    assert.ok(!seen.has(path), `Duplicate coverage source: ${path}`);
    seen.add(path);
    validateCounts(summary, path);
    if (!barrels.has(path)) {
      assert.ok(summary.lines.total > 0, `Missing executable line counters: ${path}`);
      assert.ok(summary.statements.total > 0, `Missing executable statement counters: ${path}`);
    }
  }
  for (const path of expected) {
    if (!barrels.has(path)) {
      assert.ok(seen.has(path), `Coverage report missing source: ${path}`);
    }
  }
  for (const metric of metrics) {
    const sum = Object.values(files).reduce(
      (counts, summary) => ({
        total: counts.total + summary[metric].total,
        covered: counts.covered + summary[metric].covered,
      }),
      { total: 0, covered: 0 },
    );
    assert.equal(total[metric].total, sum.total, `Wrong ${metric} denominator`);
    assert.equal(total[metric].covered, sum.covered, `Wrong ${metric} numerator`);
    console.log(`${metric}: ${sum.covered}/${sum.total}`);
  }
  console.log(`PASS: source coverage scope verified (${seen.size} reported files)`);
  console.log('Measurement only; acceptance thresholds are not active yet.');
}

switch (process.argv[2]) {
  case 'provider':
    verifyProvider();
    break;
  case 'report':
    verifyReport();
    break;
  default:
    throw new Error('Expected provider or report');
}

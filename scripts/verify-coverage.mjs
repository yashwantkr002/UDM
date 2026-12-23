import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const provider = '@vitest/coverage-v8';
const requiredVersion = '5.1.2';
const floors = Object.freeze({ lines: 90, statements: 90, functions: 90, branches: 85 });
const metrics = Object.keys(floors);
const sourceRoots = [
  'packages/contracts/src',
  'packages/core/src',
  'packages/extractor-sdk/src',
  'packages/extractors/src',
  'packages/network-engine/src',
];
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
  for (const barrel of barrels) {
    assert.ok(expected.has(barrel), `Missing foundation entrypoint: ${barrel}`);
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

function verifyBarrel(path, summary) {
  const source = readFileSync(join(root, path), 'utf8');
  // A deliberately narrow allowlist: named forwarding exports only, no local behavior.
  const forwarding = /^(?:\s*export\s*(?:type\s+)?\{[\w\s,]+\}\s*from\s*'\.\/[\w./-]+\.js';\s*)+$/;
  assert.ok(forwarding.test(source), `Review executable or changed barrel: ${path}`);
  for (const metric of metrics) {
    assert.equal(summary[metric].total, 0, `Unexpected executable ${metric} in barrel: ${path}`);
  }
}

function verifyThresholds(summary, path) {
  for (const metric of metrics) {
    const { total, covered } = summary[metric];
    if (total === 0) {
      continue;
    }
    assert.ok(
      covered / total >= floors[metric] / 100,
      `Coverage below ${floors[metric]}%: ${path} ${metric} (${covered}/${total})`,
    );
  }
}

function verifyReport(enforceThresholds = false) {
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
    if (barrels.has(path)) {
      verifyBarrel(path, summary);
    } else {
      assert.ok(summary.lines.total > 0, `Missing executable line counters: ${path}`);
      assert.ok(summary.statements.total > 0, `Missing executable statement counters: ${path}`);
      if (enforceThresholds) {
        verifyThresholds(summary, path);
      }
    }
  }
  for (const path of expected) {
    assert.ok(seen.has(path), `Coverage report missing source: ${path}`);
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
  if (enforceThresholds) {
    console.log('PASS: per-file floors (90% lines/statements/functions, 85% branches)');
  } else {
    console.log('Measurement only; use coverage:verify to enforce per-file floors.');
  }
}

switch (process.argv[2]) {
  case 'provider':
    verifyProvider();
    break;
  case 'report':
    verifyReport();
    break;
  case 'thresholds':
    verifyReport(true);
    break;
  default:
    throw new Error('Expected provider, report or thresholds');
}

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const verifier = new URL('../../scripts/verify-coverage.mjs', import.meta.url);
const metrics = ['lines', 'statements', 'functions', 'branches'];
const contracts = 'packages/contracts/src';
const core = 'packages/core/src';
const sdk = 'packages/extractor-sdk/src';
const sites = 'packages/extractors/src';
const network = 'packages/network-engine/src';
const logic = `${contracts}/fixture.ts`;
const barrel = `${contracts}/index.ts`;
const reportFile = 'coverage/foundation/coverage-summary.json';

function counts(total, covered = total) {
  return Object.fromEntries(metrics.map((metric) => [metric, { total, covered }]));
}

function makeReport(files) {
  const total = counts(0);
  for (const summary of Object.values(files)) {
    for (const metric of metrics) {
      total[metric].total += summary[metric].total;
      total[metric].covered += summary[metric].covered;
    }
  }
  return { total, ...files };
}

function exercise(t, mutate, expectedError) {
  const root = mkdtempSync(join(tmpdir(), 'udm-coverage-gate-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const roots = [contracts, core, sdk, sites, network];
  for (const directory of [...roots, 'scripts', 'coverage/foundation']) {
    mkdirSync(join(root, directory), { recursive: true });
  }
  copyFileSync(verifier, join(root, 'scripts/verify-coverage.mjs'));
  for (const directory of roots) {
    writeFileSync(
      join(root, directory, 'index.ts'),
      "export { example } from './fixture.js';\nexport type { Example } from './fixture.js';\n",
    );
    writeFileSync(join(root, directory, 'fixture.ts'), 'export const example = 1;\n');
  }
  const files = {
    [barrel]: counts(0),
    [`${sites}/index.ts`]: counts(0),
    [`${sites}/fixture.ts`]: counts(100),
    [`${sdk}/index.ts`]: counts(0),
    [`${sdk}/fixture.ts`]: counts(100),
    [logic]: counts(100),
    [`${core}/index.ts`]: counts(0),
    [`${core}/fixture.ts`]: counts(1000),
    [`${network}/index.ts`]: counts(0),
    [`${network}/fixture.ts`]: counts(100),
  };
  mutate(files, root);
  writeFileSync(join(root, reportFile), JSON.stringify(makeReport(files)));
  const result = spawnSync(process.execPath, ['scripts/verify-coverage.mjs', 'thresholds'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (expectedError) {
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, expectedError);
  } else {
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /PASS: per-file floors/);
  }
}

test('accepts exactly the per-file floors and zero-counter forwarding barrels', (t) => {
  exercise(t, (files) => {
    for (const metric of metrics) {
      files[logic][metric].covered = metric === 'branches' ? 85 : 90;
    }
  });
});

for (const metric of metrics) {
  test(`rejects below-floor ${metric} despite high aggregate coverage`, (t) => {
    exercise(
      t,
      (files) => {
        files[logic][metric].covered = metric === 'branches' ? 84 : 89;
      },
      /Coverage below/,
    );
  });
}

test('rejects a missing source report', (t) => {
  exercise(
    t,
    (files) => {
      delete files[logic];
    },
    /Coverage report missing source/,
  );
});

test('rejects a missing barrel report', (t) => {
  exercise(
    t,
    (files) => {
      delete files[barrel];
    },
    /Coverage report missing source/,
  );
});

test('rejects executable code hidden in a zero-counter barrel', (t) => {
  exercise(
    t,
    (_files, root) => {
      writeFileSync(join(root, barrel), 'export const hidden = 1;\n');
    },
    /Review executable or changed barrel/,
  );
});

test('rejects executable counters in a forwarding barrel', (t) => {
  exercise(
    t,
    (files) => {
      files[barrel] = counts(1);
    },
    /Unexpected executable/,
  );
});

test('rejects zero line and statement counters in an executable source', (t) => {
  exercise(
    t,
    (files) => {
      files[logic] = counts(0);
    },
    /Missing executable line counters/,
  );
});

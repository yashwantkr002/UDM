import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkSourceImports,
  graphPath,
  resolvedPath,
  workspaceNames,
} from './architecture-policy.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const analyzerDir = join(root, 'node_modules/dependency-cruiser');
const manifest = JSON.parse(readFileSync(join(analyzerDir, 'package.json'), 'utf8'));
const binEntry =
  typeof manifest.bin === 'string'
    ? manifest.bin
    : (manifest.bin?.depcruise ??
      manifest.bin?.['dependency-cruise'] ??
      manifest.bin?.['dependency-cruiser']);
assert.equal(typeof binEntry, 'string', 'Cannot find installed dependency-cruiser executable');
const bin = resolve(analyzerDir, binEntry);
const scope = [...workspaceNames.map((name) => `packages/${name}/src`), 'apps/preview/src'];

function subdirectories(path) {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
    .map((entry) => entry.name)
    .sort();
}
assert.deepEqual(
  subdirectories(join(root, 'packages')),
  [...workspaceNames].sort(),
  'New package requires explicit architecture scope and rules',
);
assert.deepEqual(
  subdirectories(join(root, 'apps')),
  ['desktop', 'mobile', 'preview'],
  'New app requires explicit architecture scope and rules',
);

function sourceFiles(cwd, folder) {
  const result = [];
  for (const entry of readdirSync(join(cwd, folder), { withFileTypes: true })) {
    const file = `${folder}/${entry.name}`;
    assert.ok(!entry.isSymbolicLink(), `Unexpected source symlink: ${file}`);
    if (entry.isDirectory()) result.push(...sourceFiles(cwd, file));
    else if (/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(entry.name)) result.push(file);
  }
  return result;
}

function runCruise(cwd) {
  const result = spawnSync(
    process.execPath,
    [
      bin,
      '--config',
      '.dependency-cruiser.json',
      '--no-cache',
      '--no-ignore-known',
      '--output-type',
      'json',
      ...scope,
    ],
    { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 120_000 },
  );
  if (result.error) throw result.error;
  assert.equal(result.signal, null, 'Dependency-cruiser exited by signal');
  if (result.stderr.trim()) console.error(result.stderr.trim());
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    throw new Error(
      `Dependency-cruiser did not return JSON (exit ${result.status}): ${result.stderr || result.stdout}`,
    );
  }
  assert.ok(
    Array.isArray(report.modules) && Array.isArray(report.summary?.violations),
    'Invalid or incomplete dependency-cruiser report',
  );
  const visited = new Set(report.modules.map((entry) => graphPath(cwd, entry.source)));
  for (const file of scope.flatMap((dir) => sourceFiles(cwd, dir))) {
    assert.ok(visited.has(file), `Dependency-cruiser missed source: ${file}`);
  }
  assert.ok(visited.size > 0, 'Empty dependency graph');
  for (const entry of report.modules)
    assert.ok(Array.isArray(entry.dependencies), 'Invalid module dependencies');
  return { report, exit: result.status, policy: checkSourceImports(cwd, report.modules) };
}

function expectEdge(cwd, report, from, specifier, target) {
  const entry = report.modules.find((item) => graphPath(cwd, item.source) === from);
  const found = entry?.dependencies.find(
    (item) =>
      item.module === specifier &&
      !item.couldNotResolve &&
      resolvedPath(cwd, item.resolved) === target,
  );
  assert.ok(found, `Missing resolved edge: ${from} -> ${specifier} -> ${target}`);
}

const addressSource = readFileSync(join(root, 'packages/network-engine/src/ip-address.ts'), 'utf8');
assert.equal(
  addressSource
    .split('\n')
    .filter((line) => line.includes('node:net'))
    .join('\n'),
  "import { isIP } from 'node:net';",
  'IP parser may import only the Node syntax classifier',
);
const previewServer = readFileSync(join(root, 'apps/preview/src/server.mjs'), 'utf8');
assert.equal(
  previewServer
    .split('\n')
    .filter((line) => line.includes('node:http'))
    .join('\n'),
  "import { createServer } from 'node:http';",
  'Preview HTTP server may import only the listener factory',
);
function checkAmbient(source) {
  assert.doesNotMatch(source, /\b(?:fetch|WebSocket|XMLHttpRequest|EventSource)\s*\(/);
}
for (const directory of scope) {
  for (const file of sourceFiles(root, directory))
    checkAmbient(readFileSync(join(root, file), 'utf8'));
}
assert.throws(() => checkAmbient('globalThis.fetch(input)'));
assert.throws(() => checkAmbient('new WebSocket(input)'));
const positive = runCruise(root);
const positiveViolations = [...positive.report.summary.violations, ...positive.policy];
assert.deepEqual(positiveViolations, [], 'Production architecture violations');
assert.equal(positive.exit, 0, 'Dependency-cruiser failed for production sources');
expectEdge(
  root,
  positive.report,
  'packages/core/src/media-router.ts',
  './routing-policy.js',
  'packages/core/src/routing-policy.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/contracts/src/index.ts',
  './result.js',
  'packages/contracts/src/result.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/core/src/index.ts',
  './clock.js',
  'packages/core/src/clock.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/contracts/src/index.ts',
  './failure.js',
  'packages/contracts/src/failure.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/core/src/index.ts',
  './operation-config.js',
  'packages/core/src/operation-config.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/core/src/index.ts',
  './operation-context.js',
  'packages/core/src/operation-context.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/core/src/operation-context.ts',
  './operation-config.js',
  'packages/core/src/operation-config.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/core/src/index.ts',
  './url-analyzer.js',
  'packages/core/src/url-analyzer.ts',
);
for (const filename of [
  'clock.ts',
  'operation-config.ts',
  'operation-context.ts',
  'url-analyzer.ts',
]) {
  const module = positive.report.modules.find(
    (entry) => graphPath(root, entry.source) === `packages/core/src/${filename}`,
  );
  assert.ok(
    module?.dependencies.some(
      (item) =>
        item.module === '@udm/contracts' &&
        !item.couldNotResolve &&
        /^packages\/contracts\/dist\/index\.(?:js|d\.ts)$/.test(resolvedPath(root, item.resolved)),
    ),
    `Analyzer failed to resolve actual ${filename} -> contracts public entrypoint`,
  );
}
expectEdge(
  root,
  positive.report,
  'packages/network-engine/src/index.ts',
  './address-policy.js',
  'packages/network-engine/src/address-policy.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/network-engine/src/address-policy.ts',
  './ip-address.js',
  'packages/network-engine/src/ip-address.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/network-engine/src/address-policy.ts',
  './dns-answer-set.js',
  'packages/network-engine/src/dns-answer-set.ts',
);
for (const [file, names] of [
  ['dns-resolver', ['net']],
  ['http-exchange', ['net', 'tls', 'http']],
]) {
  const path = `packages/network-engine/src/${file}.ts`;
  const entry = positive.report.modules.find((item) => graphPath(root, item.source) === path);
  const builtins = entry.dependencies
    .filter((item) => item.dependencyTypes.includes('core'))
    .map((item) => item.module.replace(/^node:/, ''));
  assert.deepEqual(builtins.sort(), names.sort());
}
expectEdge(
  root,
  positive.report,
  'packages/extractor-sdk/src/index.ts',
  './extractor.js',
  'packages/extractor-sdk/src/extractor.ts',
);
expectEdge(
  root,
  positive.report,
  'packages/extractors/src/index.ts',
  './registry.js',
  'packages/extractors/src/registry.ts',
);
console.log('PASS: real production source graph, public imports and zero violations');

const tempParent = join(root, 'tmp');
mkdirSync(tempParent, { recursive: true });
const fixture = mkdtempSync(join(tempParent, 'architecture-'));
function write(path, content) {
  const destination = join(fixture, path);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, content);
}
try {
  copyFileSync(join(root, '.dependency-cruiser.json'), join(fixture, '.dependency-cruiser.json'));
  copyFileSync(join(root, 'tsconfig.base.json'), join(fixture, 'tsconfig.base.json'));
  write('package.json', '{"private":true,"type":"module"}\n');
  for (const name of workspaceNames) {
    write(
      `packages/${name}/package.json`,
      JSON.stringify({ name: `@udm/${name}`, private: true, type: 'module' }),
    );
  }
  write(
    'packages/contracts/src/reverse.ts',
    "import type { CoreType } from '../../core/src/cycle-a.js';\nexport type Reverse = CoreType;\n",
  );
  write('packages/contracts/src/hidden.ts', 'export const secret = 1;\n');
  write(
    'packages/contracts/src/platform.ts',
    "import { readFileSync } from 'node:fs';\nexport const read = readFileSync;\n",
  );
  write('packages/contracts/dist/index.js', 'export const value = 1;\n');
  write(
    'packages/core/src/cycle-a.ts',
    "import { b } from './cycle-b.js';\nexport const a = () => b;\nexport type CoreType = string;\n",
  );
  write(
    'packages/core/src/cycle-b.ts',
    "import { a } from './cycle-a.js';\nexport const b = () => a;\n",
  );
  write(
    'packages/core/src/private.ts',
    "import { secret } from '../../contracts/src/hidden.js';\nexport const leak = secret;\n",
  );
  write(
    'packages/core/src/direct-dist.ts',
    "import { value } from '../../contracts/dist/index.js';\nexport const bypass = value;\n",
  );
  write('packages/core/src/missing.ts', "import './does-not-exist.js';\n");
  write('packages/network-engine/src/private.ts', 'export const hidden = 1;\n');
  write(
    'packages/core/src/network-bypass.ts',
    "import { hidden } from '../../network-engine/src/private.js';\nexport const leak = hidden;\n",
  );
  write(
    'packages/network-engine/src/core-bypass.ts',
    "import type { CoreType } from '../../core/src/cycle-a.js';\nexport type Leak = CoreType;\n",
  );
  write(
    'packages/network-engine/src/raw.ts',
    "import { request } from 'node:http';\nexport const raw = request;\n",
  );
  write(
    'packages/network-engine/src/dns-resolver.ts',
    "import { request } from 'node:http';\nexport const wrong = request;\n",
  );
  write(
    'packages/network-engine/src/http-exchange.ts',
    "import { exec } from 'node:child_process';\nexport const wrong = exec;\n",
  );
  write('packages/extractor-sdk/src/hidden.ts', 'export const hidden = 1;\n');
  write('packages/core/src/sdk.ts', "import '../../extractor-sdk/src/hidden.js';\n");
  const sdkImports = {
    platform: 'node:fs',
    transport: 'node:http',
    launch: 'node:child_process',
    browser: 'playwright',
    engine: '../../network-engine/src/private.js',
    deep: '../../core/src/cycle-a.js',
  };
  for (const [name, specifier] of Object.entries(sdkImports)) {
    write(`packages/extractor-sdk/src/${name}.ts`, `import '${specifier}';\n`);
  }
  write('packages/extractors/src/hidden.ts', 'export const hidden = 1;\n');
  write('packages/extractor-sdk/src/reverse.ts', "import '../../extractors/src/hidden.js';\n");
  const registryImports = { ...sdkImports, privateSdk: '../../extractor-sdk/src/hidden.js' };
  for (const [name, specifier] of Object.entries(registryImports)) {
    write(`packages/extractors/src/${name}.ts`, `import '${specifier}';\n`);
  }
  const siteA = 'packages/extractors/src/sites/a';
  const siteB = 'packages/extractors/src/sites/b';
  write(`${siteA}/helper.ts`, 'export const id = 1;\n');
  write(`${siteB}/helper.ts`, 'export const id = 2;\n');
  write(`${siteA}/entry.ts`, "import './helper.js';\nimport '../b/helper.js';\n");
  write(
    'apps/preview/src/invalid.mjs',
    "import 'node:net';\nimport '../../../packages/network-engine/src/private.js';\n",
  );
  write('packages/database/src/invalid.mjs', "import 'node:http';\n");
  write('packages/queue/src/invalid.mjs', "import 'node:fs';\n");
  write('apps/preview/src/db-bypass.mjs', "import '../../../packages/database/src/invalid.mjs';\n");
  write('packages/browser-engine/src/invalid.mjs', "import 'node:net';\n");
  write('packages/media-engine/src/invalid.mjs', "import 'node:fs';\n");
  write('packages/media-processor/src/invalid.mjs', "import 'node:http';\n");
  write('packages/download-engine/src/invalid.mjs', "import 'node:http';\n");
  const negative = runCruise(fixture);
  for (const name of ['browser-engine', 'media-engine', 'media-processor', 'download-engine'])
    assert.ok(negative.policy.some((item) => item.from === `packages/${name}/src/invalid.mjs`));
  for (const file of [
    'packages/database/src/invalid.mjs',
    'packages/queue/src/invalid.mjs',
    'apps/preview/src/db-bypass.mjs',
  ]) {
    assert.ok(
      negative.policy.some((item) => item.from === file),
      file,
    );
  }
  assert.equal(
    negative.policy.filter((item) => item.from === 'apps/preview/src/invalid.mjs').length,
    2,
  );
  console.log('PASS: preview denies raw sockets and network-engine deep import');
  const imports = negative.policy.filter((item) => item.from === `${siteA}/entry.ts`);
  assert.deepEqual(
    imports.map((item) => item.specifier),
    ['../b/helper.js'],
  );
  expectEdge(fixture, negative.report, `${siteA}/entry.ts`, './helper.js', `${siteA}/helper.ts`);
  console.log('PASS: same-site helper allowed and cross-extractor import rejected');
  for (const name of Object.keys(registryImports)) {
    const path = `packages/extractors/src/${name}.ts`;
    assert.ok(
      negative.policy.some((item) => item.from === path),
      path,
    );
  }
  console.log('PASS: registry rejects raw I/O, browser, engine and private imports');
  for (const name of Object.keys(sdkImports)) {
    const path = `packages/extractor-sdk/src/${name}.ts`;
    assert.ok(
      negative.policy.some((item) => item.from === path),
      path,
    );
  }
  console.log('PASS: SDK rejects platform, transport, browser, engine and private imports');
  for (const file of ['dns-resolver', 'http-exchange']) {
    assert.ok(negative.policy.some((item) => item.from.endsWith(`/${file}.ts`)));
  }
  console.log('PASS: rejected wrong adapter builtins and ambient network calls');
  const violations = negative.report.summary.violations;
  for (const name of [
    'no-reverse-extractors',
    'no-reverse-sdk',
    'no-circular',
    'no-unresolved',
    'no-node-core',
    'contracts-no-core',
    'core-no-contracts-source',
    'shared-no-network-engine',
    'network-engine-no-shared-source',
    'network-engine-no-raw-node',
  ]) {
    assert.ok(
      violations.some((item) => item.rule?.name === name),
      `Negative fixture did not trigger ${name}: ${JSON.stringify(violations)}`,
    );
    console.log(`PASS: rejected ${name}`);
  }
  expectEdge(
    fixture,
    negative.report,
    'packages/contracts/src/reverse.ts',
    '../../core/src/cycle-a.js',
    'packages/core/src/cycle-a.ts',
  );
  console.log('PASS: type-only reverse dependency detected');
  assert.ok(
    negative.policy.some(
      (item) =>
        item.from === 'packages/core/src/direct-dist.ts' &&
        item.specifier === '../../contracts/dist/index.js' &&
        item.to === 'packages/contracts/dist/index.js',
    ),
    'Physical import bypass not detected',
  );
  console.log('PASS: physical dist import bypass rejected');
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
console.log('Architecture verification passed.');

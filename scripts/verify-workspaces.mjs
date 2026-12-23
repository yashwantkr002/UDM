import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const rootManifest = readJson('package.json');
const lock = readJson('package-lock.json');
const workspaces = [
  { name: '@udm/preview', path: 'apps/preview' },
  { name: '@udm/browser-engine', path: 'packages/browser-engine' },
  { name: '@udm/download-engine', path: 'packages/download-engine' },
  { name: '@udm/media-engine', path: 'packages/media-engine' },
  { name: '@udm/media-processor', path: 'packages/media-processor' },
  { name: '@udm/database', path: 'packages/database' },
  { name: '@udm/queue', path: 'packages/queue' },
  { name: '@udm/contracts', path: 'packages/contracts' },
  { name: '@udm/core', path: 'packages/core' },
  { name: '@udm/extractor-sdk', path: 'packages/extractor-sdk' },
  { name: '@udm/extractors', path: 'packages/extractors' },
  { name: '@udm/network-engine', path: 'packages/network-engine' },
];

assert.equal(rootManifest.private, true, 'Root must be private');
assert.ok(rootManifest.workspaces.includes('packages/*'), 'Expected packages/* workspace');
assert.deepEqual(
  lock.packages?.['']?.workspaces,
  rootManifest.workspaces,
  'Lockfile workspace config stale',
);

for (const { name, path } of workspaces) {
  const manifest = readJson(`${path}/package.json`);
  assert.equal(manifest.name, name);
  assert.equal(manifest.private, true, `${name} must be private`);
  assert.equal(
    lock.packages?.[path]?.version,
    manifest.version,
    `${name}: missing/stale workspace lock entry`,
  );
  const link = lock.packages?.[`node_modules/${name}`];
  assert.equal(link?.link, true, `${name}: lock must link to local workspace, not registry`);
  assert.equal(
    resolve(root, link.resolved),
    resolve(root, path),
    `${name}: unexpected lock link destination`,
  );
  const installedPath = realpathSync(join(root, 'node_modules', name));
  assert.equal(
    installedPath,
    realpathSync(join(root, path)),
    `${name}: installed link does not resolve to the workspace`,
  );
  console.log(`PASS: ${name} -> ${path} (lockfile + installed link)`);
}

for (const path of ['packages/database', 'packages/queue', 'apps/preview']) {
  const manifest = readJson(`${path}/package.json`);
  assert.deepEqual(lock.packages[path].dependencies, manifest.dependencies);
  assert.deepEqual(lock.packages[path].devDependencies, manifest.devDependencies);
}
const core = readJson('packages/core/package.json');
const contracts = readJson('packages/contracts/package.json');
assert.equal(
  core.dependencies?.[contracts.name],
  contracts.version,
  'Core must declare the exact local contracts dependency',
);
assert.equal(
  lock.packages['packages/core']?.dependencies?.[contracts.name],
  contracts.version,
  'Core dependency lock stale',
);
assert.equal(contracts.dependencies?.[core.name], undefined, 'Contracts must not depend on core');
assert.equal(
  contracts.devDependencies?.[core.name],
  undefined,
  'Contracts must not have a reverse dev dependency',
);
const network = readJson('packages/network-engine/package.json');
assert.deepEqual(network.dependencies, {
  [contracts.name]: contracts.version,
  [core.name]: core.version,
});
assert.deepEqual(lock.packages['packages/network-engine']?.dependencies, network.dependencies);
const sdk = readJson('packages/extractor-sdk/package.json');
assert.deepEqual(sdk.dependencies, {
  [contracts.name]: contracts.version,
  [core.name]: core.version,
});
assert.deepEqual(lock.packages['packages/extractor-sdk']?.dependencies, sdk.dependencies);
const extractors = readJson('packages/extractors/package.json');
assert.deepEqual(extractors.dependencies, {
  [contracts.name]: contracts.version,
  [core.name]: core.version,
  [sdk.name]: sdk.version,
});
assert.deepEqual(lock.packages['packages/extractors']?.dependencies, extractors.dependencies);
for (const manifest of [contracts, core, network, sdk, extractors]) {
  for (const group of [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
  ]) {
    assert.equal(manifest[group]?.[network.name], undefined, 'Unexpected network dependency');
    assert.equal(manifest[group]?.[extractors.name], undefined, 'Unexpected registry dependency');
    if (manifest !== extractors || group !== 'dependencies') {
      assert.equal(manifest[group]?.[sdk.name], undefined, 'Unexpected SDK dependency');
    }
  }
}
console.log('PASS: extractors depend on public SDK, core and contracts only');
console.log(
  'PASS: network-engine and extractor-sdk depend on core/contracts, core depends on contracts',
);
console.log(
  'Workspace installation smoke checks passed. Source imports are checked by architecture:verify.',
);

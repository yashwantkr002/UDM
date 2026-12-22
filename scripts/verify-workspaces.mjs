import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const rootManifest = readJson('package.json');
const lock = readJson('package-lock.json');
const workspaces = [
  { name: '@udm/contracts', path: 'packages/contracts' },
  { name: '@udm/core', path: 'packages/core' },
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
console.log('PASS: declared workspace direction core -> contracts; no reverse dependency');
console.log(
  'Workspace installation smoke checks passed. Source-level import/boundary tests are a later gate.',
);

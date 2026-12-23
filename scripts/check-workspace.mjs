import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
const expected = {
  '@udm/preview': {
    directory: 'apps/preview',
    dependencies: {
      '@udm/contracts': '0.0.0',
      '@udm/core': '0.0.0',
      '@udm/database': '0.0.0',
      '@udm/browser-engine': '0.0.0',
      '@udm/media-engine': '0.0.0',
      '@udm/media-processor': '0.0.0',
      '@udm/download-engine': '0.0.0',
      '@udm/queue': '0.0.0',
      '@udm/extractors': '0.0.0',
      '@udm/network-engine': '0.0.0',
    },
  },
  '@udm/browser-engine': {
    directory: 'packages/browser-engine',
    dependencies: { '@udm/contracts': '0.0.0', '@udm/core': '0.0.0' },
  },
  '@udm/media-engine': { directory: 'packages/media-engine', dependencies: {} },
  '@udm/media-processor': {
    directory: 'packages/media-processor',
    dependencies: { '@udm/contracts': '0.0.0', '@udm/core': '0.0.0', '@udm/media-engine': '0.0.0' },
  },
  '@udm/download-engine': {
    directory: 'packages/download-engine',
    dependencies: { '@udm/contracts': '0.0.0', '@udm/core': '0.0.0', '@udm/media-engine': '0.0.0' },
  },
  '@udm/database': { directory: 'packages/database', dependencies: { '@udm/core': '0.0.0' } },
  '@udm/queue': { directory: 'packages/queue', dependencies: {} },
  '@udm/contracts': { directory: 'packages/contracts', dependencies: {} },
  '@udm/core': { directory: 'packages/core', dependencies: { '@udm/contracts': '0.0.0' } },
  '@udm/extractor-sdk': {
    directory: 'packages/extractor-sdk',
    dependencies: { '@udm/contracts': '0.0.0', '@udm/core': '0.0.0' },
  },
  '@udm/extractors': {
    directory: 'packages/extractors',
    dependencies: {
      '@udm/contracts': '0.0.0',
      '@udm/core': '0.0.0',
      '@udm/extractor-sdk': '0.0.0',
    },
  },
  '@udm/network-engine': {
    directory: 'packages/network-engine',
    dependencies: { '@udm/contracts': '0.0.0', '@udm/core': '0.0.0' },
  },
};
assert.ok(Object.hasOwn(expected, manifest.name), 'Unexpected workspace');
const policy = expected[manifest.name];
assert.equal(realpathSync(process.cwd()), realpathSync(join(root, policy.directory)));
assert.equal(manifest.private, true);
assert.equal(manifest.version, '0.0.0');
assert.equal(manifest.type, 'module');
const internal = (entries) =>
  Object.fromEntries(Object.entries(entries ?? {}).filter(([name]) => name.startsWith('@udm/')));
assert.deepEqual(
  internal(manifest.dependencies),
  policy.dependencies,
  'Unexpected internal production dependencies',
);
for (const group of ['devDependencies', 'optionalDependencies', 'peerDependencies']) {
  assert.deepEqual(internal(manifest[group]), {}, `Unexpected internal ${group}`);
}
console.log(`PASS: ${manifest.name} workspace manifest boundary`);

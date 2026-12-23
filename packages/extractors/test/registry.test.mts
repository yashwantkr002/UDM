import assert from 'node:assert/strict';
import { analyzeUrl, ExtractionScope, extractionFailure } from '@udm/core';
import { createExtractorRegistry } from '@udm/extractors';
import { test } from 'vitest';

const host = 'media.example';
const target = 'https://media.example/watch/v-1?token=secret#fragment';

function value(result) {
  assert.equal(result.ok, true, result.error?.code);
  return result.value;
}

function failure(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
  assert.equal(result.error.retryable, false);
  assert.ok(Object.isFrozen(result.error));
  assert.doesNotMatch(JSON.stringify(result), /secret|example|fragment|stack|cause/);
}

function site(id = 'alpha', path = '/watch/', domains = [host]) {
  return {
    metadata: {
      id,
      name: id,
      version: '2.0.0',
      sdkVersion: { min: '1.0.0', maxExclusive: '2.0.0' },
      supportedDomains: domains,
      capabilities: {
        static: true,
        dynamic: false,
        audio: false,
        playlist: false,
        hls: false,
        dash: false,
      },
      resourcePath: path,
      resourceType: 'video',
    },
    strategies: { static: async () => assert.fail('Matching must never execute a strategy') },
  };
}

const row = (extractorId = 'alpha', priority = 1, status = 'enabled') => ({
  extractorId,
  priority,
  status,
});
const config = (entries = [row()], revision = 1) => ({ entries, revision });
const registry = (code = [site()], initial = config()) =>
  value(createExtractorRegistry(code, initial));
const url = (input = target) => value(analyzeUrl(input));
const resolve = (view, input = target) => view.resolve(url(input));
const winner = (view, input = target) => value(resolve(view, input)).extractor.metadata.id;
const pair = () => [site(), site('beta')];

test('UDM-R1-F02-REG-001 canonical hostname, explicit aliases and no invocation', () => {
  let calls = 0;
  const registration = site('alpha', '/watch/', [host, 'alias.example']);
  registration.strategies.static = async () => {
    calls++;
    return extractionFailure('EXTRACTION_FAILED');
  };
  const snapshot = registry([registration]).reader.snapshot();
  const selection = value(resolve(snapshot, 'HTTPS://MEDIA.EXAMPLE:443/watch/v-1?token=secret'));
  assert.deepEqual(snapshot.registeredHosts, ['alias.example', host]);
  assert.equal(selection.revision, 1);
  assert.deepEqual(selection.match, { matched: true, resourceType: 'video', resourceId: 'v-1' });
  assert.equal(winner(snapshot, 'https://alias.example/watch/id'), 'alpha');
  assert.equal(value(resolve(snapshot)).extractor, selection.extractor);
  assert.equal(calls, 0);
  assert.ok(Object.isFrozen(selection) && Object.isFrozen(selection.match));
  assert.doesNotMatch(JSON.stringify(selection), /secret|fragment/);
});

test('UDM-R1-F02-REG-002 no suffix, prefix or implicit www matches', () => {
  const view = registry().reader.snapshot();
  for (const name of ['www.media.example', 'media.example.evil.example', 'xmedia.example']) {
    failure(resolve(view, target.replace(host, name)), 'UNREGISTERED_HOST');
  }
});

test('UDM-R1-F02-REG-003 reject unsupported paths on registered sites', () => {
  const view = registry().reader.snapshot();
  for (const path of ['/video.mp4', '/watch/v.mp4', '/watch/', '/watch/v%2Fid', '/other/1']) {
    failure(resolve(view, `https://media.example${path}`), 'UNSUPPORTED_SOURCE');
  }
});

test('UDM-R1-F02-REG-004 priority only applies to matching paths', () => {
  const code = [site(), site('beta', '/video/')];
  const initial = config([row('alpha', 99, 'disabled'), row('beta', 0)]);
  const view = registry(code, initial).reader.snapshot();
  assert.equal(winner(view, 'https://media.example/video/v-1'), 'beta');
  failure(resolve(view), 'EXTRACTOR_DISABLED');
});

test('UDM-R1-F02-REG-005 highest priority independent of both input orders', () => {
  const rows = [row('alpha', -2), row('beta', -1)];
  for (const code of [pair(), pair().reverse()]) {
    for (const entries of [rows, [...rows].reverse()]) {
      assert.equal(winner(registry(code, config(entries)).reader.snapshot()), 'beta');
    }
  }
});

test('UDM-R1-F02-REG-006 ambiguous top match cannot be resolved by enablement or order', () => {
  for (const status of ['enabled', 'disabled', 'maintenance']) {
    const rows = [row(), row('beta', 1, status)];
    for (const entries of [rows, [...rows].reverse()]) {
      const view = registry(pair(), config(entries)).reader.snapshot();
      failure(resolve(view), 'EXTRACTOR_AMBIGUOUS');
    }
  }
});

test('UDM-R1-F02-REG-007 later unique leader clears a lower tie', () => {
  const code = [...pair(), site('gamma')];
  const entries = [row(), row('beta'), row('gamma', 2)];
  assert.equal(winner(registry(code, config(entries)).reader.snapshot()), 'gamma');
});

test('UDM-R1-F02-REG-008 disabled winner is terminal', () => {
  const entries = [row('alpha', 2, 'disabled'), row('beta')];
  const view = registry(pair(), config(entries)).reader.snapshot();
  failure(resolve(view), 'EXTRACTOR_DISABLED');
  assert.deepEqual(view.registeredHosts, [host]);
});

test('UDM-R1-F02-REG-009 maintenance winner is terminal', () => {
  const rows = [row('alpha', 2, 'maintenance'), row('beta')];
  failure(resolve(registry(pair(), config(rows)).reader.snapshot()), 'EXTRACTOR_MAINTENANCE');
});

test('UDM-R1-F02-REG-010 duplicate ID even across disjoint hosts', () => {
  const other = site('alpha', '/other/', ['other.example']);
  failure(createExtractorRegistry([site(), other], config()), 'DUPLICATE_EXTRACTOR');
});

test('UDM-R1-F02-REG-011 rejected definition prevents all activation', () => {
  const invalid = site('beta');
  const initial = config([row(), row('beta', 1, 'disabled')]);
  invalid.metadata.sdkVersion = { min: '2.0.0', maxExclusive: '3.0.0' };
  failure(createExtractorRegistry([site(), invalid], initial), 'INCOMPATIBLE_SDK');
  invalid.metadata.version = 'bad';
  failure(createExtractorRegistry([site(), invalid], initial), 'INVALID_CATALOG');
});

test('UDM-R1-F02-REG-012 registration is explicit SDK code only', () => {
  let invoked = false;
  const match = () => {
    invoked = true;
  };
  for (const item of [
    { ...site(), match },
    { ...site(), path: 'secret.mjs' },
    { ...site(), strategies: {} },
    { ...site(), strategies: { static: 'module' } },
    null,
  ]) {
    failure(createExtractorRegistry([item], config()), 'INVALID_CATALOG');
  }
  assert.equal(invoked, false);
});

test('UDM-R1-F02-REG-013 complete one-to-one row identity', () => {
  for (const entries of [[], [row()], [row(), row()], [row(), row('other')]]) {
    failure(createExtractorRegistry(pair(), config(entries)), 'INVALID_CONFIG');
  }
  failure(createExtractorRegistry([site()], config([{ status: 'enabled' }])), 'INVALID_CONFIG');
});

test('UDM-R1-F02-REG-014 reject invalid priority, status and revision', () => {
  for (const priority of [1.5, '1', Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    failure(createExtractorRegistry([site()], config([row('alpha', priority)])), 'INVALID_CONFIG');
  }
  for (const revision of [-1, 0, 1.5, '2', Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    failure(createExtractorRegistry([site()], config([row()], revision)), 'INVALID_CONFIG');
  }
  for (const status of ['ENABLED', 'healthy', null, true]) {
    failure(createExtractorRegistry([site()], config([row('alpha', 1, status)])), 'INVALID_CONFIG');
  }
});

test('UDM-R1-F02-REG-015 health data has no administrative authority', () => {
  const { reader, manager } = registry([site()], config([row('alpha', 1, 'disabled')]));
  for (const health of ['healthy', 'unhealthy']) {
    failure(manager.replace(config([{ ...row(), health }], 2)), 'INVALID_CONFIG');
    failure(resolve(reader.snapshot()), 'EXTRACTOR_DISABLED');
  }
  assert.equal(value(manager.replace(config([row()], 2))), 2);
  assert.equal(winner(reader.snapshot()), 'alpha');
});

test('UDM-R1-F02-REG-016 immutable management and read views are distinct', () => {
  const { reader, manager } = registry();
  const view = reader.snapshot();
  assert.deepEqual(Object.keys(reader), ['snapshot']);
  assert.deepEqual(Object.keys(manager), ['replace']);
  assert.equal(view.replace, undefined);
  for (const item of [reader, manager, view, view.registeredHosts]) {
    assert.ok(Object.isFrozen(item));
  }
});

test('UDM-R1-F02-REG-017 snapshot detached from code and configuration mutations', () => {
  const code = [site()];
  const initial = config();
  const { reader, manager } = registry(code, initial);
  code[0].metadata.id = 'other';
  code[0].metadata.supportedDomains[0] = 'other.example';
  code.length = 0;
  initial.entries[0].status = 'disabled';
  initial.revision = 5;
  assert.equal(reader.snapshot().revision, 1);
  assert.equal(winner(reader.snapshot()), 'alpha');
  value(manager.replace(config([row()], 2)));
  assert.equal(winner(reader.snapshot()), 'alpha');
});

test('UDM-R1-F02-REG-018 atomic replacement preserves captured snapshots', () => {
  const initial = config([row('alpha', 2), row('beta')]);
  const { reader, manager } = registry(pair(), initial);
  const before = reader.snapshot();
  const next = config([row('alpha', 0, 'disabled'), row('beta', 4)], 5);
  assert.equal(value(manager.replace(next)), 5);
  next.entries[1].priority = -1;
  const after = reader.snapshot();
  assert.notEqual(before, after);
  assert.equal(before.revision, 1);
  assert.equal(winner(before), 'alpha');
  assert.equal(value(resolve(after)).revision, 5);
  assert.equal(winner(after), 'beta');
});

test('UDM-R1-F02-REG-019 reject stale and partial changes without publishing', () => {
  const { reader, manager } = registry(pair(), config([row('alpha', 2), row('beta')], 4));
  const before = reader.snapshot();
  for (const revision of [3, 4]) {
    failure(manager.replace(config([row(), row('beta')], revision)), 'STALE_REVISION');
  }
  const partial = config([row('alpha', 1, 'disabled'), row('unknown')], 5);
  failure(manager.replace(partial), 'INVALID_CONFIG');
  assert.equal(reader.snapshot(), before);
  assert.equal(winner(reader.snapshot()), 'alpha');
});

test('UDM-R1-F02-REG-020 hostile records reject without diagnostics or accessor calls', () => {
  let reads = 0;
  const getter = Object.defineProperty(row(), 'priority', {
    get() {
      reads++;
      return 42;
    },
  });
  const throwing = new Proxy(row(), {
    ownKeys() {
      throw new Error(target);
    },
  });
  const { manager, reader } = registry();
  for (const entries of [
    [getter],
    [throwing],
    [Object.create(row())],
    [null],
    new Array(1),
    Array(1025).fill(row()),
    {},
    null,
  ]) {
    failure(manager.replace(config(entries, 2)), 'INVALID_CONFIG');
  }
  failure(createExtractorRegistry(new Array(1), config()), 'INVALID_CATALOG');
  failure(manager.replace({ ...config(), extra: 'secret' }), 'INVALID_CONFIG');
  assert.equal(reads, 0);
  assert.equal(reader.snapshot().revision, 1);
});

test('UDM-R1-F02-REG-021 URL facts cannot change ownership', () => {
  const view = registry().reader.snapshot();
  for (const input of [
    null,
    {},
    { ...url(), requestUrl: 'bad' },
    { ...url(), requestUrl: target },
    { ...url(), hostname: 'other.example' },
    { ...url(), pathname: '/watch/fake' },
    { ...url(), requestUrl: 'https://other.example/watch/v-1' },
    { ...url(), querySuffix: '' },
    Object.defineProperty({ ...url() }, 'hostname', { get: () => 'other.example' }),
  ]) {
    failure(view.resolve(input), 'INVALID_URL');
  }
});

test('UDM-R1-F02-REG-022 nested activation cannot publish a stale revision', () => {
  const { manager, reader } = registry();
  const outer = new Proxy(config([row()], 2), {
    ownKeys(input) {
      value(manager.replace(config([row('alpha', 1, 'disabled')], 3)));
      return Reflect.ownKeys(input);
    },
  });
  failure(manager.replace(outer), 'STALE_REVISION');
  assert.equal(reader.snapshot().revision, 3);
  failure(resolve(reader.snapshot()), 'EXTRACTOR_DISABLED');
});

test('UDM-R1-F02-REG-023 empty catalog owns no hosts and cannot install code', () => {
  const { manager, reader } = registry([], config([]));
  failure(resolve(reader.snapshot()), 'UNREGISTERED_HOST');
  failure(manager.replace(config([row()], 2)), 'INVALID_CONFIG');
});

test('UDM-R1-F02-REG-024 strategy failure does not dispatch any alternate extractor', async () => {
  const calls = [];
  const code = pair();
  for (const item of code) {
    item.strategies.static = async () => {
      calls.push(item.metadata.id);
      throw new Error(target);
    };
  }
  const view = registry(code, config([row('alpha', 2), row('beta')])).reader.snapshot();
  const { extractor } = value(resolve(view));
  assert.deepEqual(calls, []);
  const parsed = url();
  const scope = new ExtractionScope(
    { extractorId: 'alpha', requestUrl: parsed.requestUrl, strategy: 'static' },
    {
      operation: {
        operationId: '12345678-1234-4abc-8abc-123456789abc',
        startedAt: new Date(0).toISOString(),
        deadlineAt: new Date(10000).toISOString(),
      },
      signal: new AbortController().signal,
      clock: { now: () => new Date(100) },
      logger: { event() {} },
      network: { request: async () => extractionFailure('NETWORK_FAILED') },
      revoke() {},
    },
  );
  failure(await extractor.extract({ url: parsed, strategy: 'static' }, scope), 'EXTRACTION_FAILED');
  assert.deepEqual(calls, ['alpha']);
  assert.equal(winner(view), 'alpha');
  assert.deepEqual(calls, ['alpha']);
});

import assert from 'node:assert/strict';
import { ok } from '@udm/contracts';
import {
  analyzeUrl,
  ExtractionScope,
  extractionFailure,
  type BrowserPort,
  type BrowserSession,
  type ExtractionContext,
  type NetworkPort,
} from '@udm/core';
import { defineExtractor, SDK_VERSION } from '@udm/extractor-sdk';
import { test } from 'vitest';

const target = 'https://site.example/watch/v-1?t=secret&t=2';
const stream = 'https://media.example/s%2Fa?k=secret&k=2';
const flags = {
  static: true,
  dynamic: false,
  hls: true,
  dash: true,
  audio: true,
  playlist: false,
};
function metadata() {
  return {
    id: 'fixture',
    name: 'Fixture',
    version: '7.10.3',
    sdkVersion: { min: '1.0.0', maxExclusive: '2.0.0' },
    supportedDomains: ['site.example'],
    capabilities: { ...flags },
    resourcePath: '/watch/',
    resourceType: 'video',
  };
}

const format = { id: 'one', role: 'muxed', source: { type: 'direct', url: stream } };
const media = { id: 'v-1', title: 'Fixture', formats: [format] };
const success = async () => ok(media);
const handlers = { static: success };

function value(result) {
  assert.equal(result.ok, true, result.error?.code);
  return result.value;
}

function failure(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
  assert.equal(result.error.retryable, false);
  assert.doesNotMatch(JSON.stringify(result), /secret|example|cause|stack/);
}

function fixture(strategy = success, mode = 'static') {
  const controller = new AbortController();
  let time = 1000;
  let revoked = 0;
  const events = [];
  const requests = [];
  const actions = [];
  const closed = Promise.withResolvers();
  const definition = metadata();
  const methods = { ...handlers, static: strategy };
  if (mode === 'dynamic') {
    definition.capabilities.dynamic = true;
    methods.static = success;
    methods.dynamic = strategy;
  }
  const extractor = value(defineExtractor(definition, methods));
  const binding = { extractorId: 'fixture', requestUrl: target, strategy: mode };
  const request = { url: value(analyzeUrl(target)), strategy: mode };
  const ports = {
    operation: {
      operationId: '12345678-1234-4abc-8abc-123456789abc',
      startedAt: new Date(0).toISOString(),
      deadlineAt: new Date(4000).toISOString(),
    },
    clock: { now: () => new Date(time) },
    signal: controller.signal,
    logger: { event: (name) => events.push(name) },
    network: {
      async request(input) {
        requests.push(input);
        return ok({ status: 200, body: new Uint8Array([42]), headers: 'secret' });
      },
    },
    browser: {
      async withSession(callback) {
        try {
          await callback({
            raw: 'secret',
            async navigate(url) {
              actions.push(url);
              return ok('secret');
            },
            async waitFor(id) {
              actions.push(id);
              return ok();
            },
            async readObservation(id) {
              if (id === 'throw') throw new Error('test');
              if (id === 'fail') return extractionFailure('BROWSER_UNAVAILABLE');
              if (id === 'oversize') return ok('x'.repeat(8193));
              return ok('observation');
            },
          });
          return ok('secret');
        } finally {
          actions.push('close');
          closed.resolve();
        }
      },
    },
    revoke() {
      revoked++;
    },
  };
  const run = () => extractor.extract(request, new ExtractionScope(binding, ports));
  return {
    ports,
    controller,
    run,
    events,
    requests,
    actions,
    closed: closed.promise,
    request,
    binding,
    extractor,
    revoked: () => revoked,
    advance: () => {
      time = 4000;
    },
  };
}

const output = (data) => fixture(async () => ok(data)).run();

test('UDM-R1-F02-SDK-001 metadata is a deep snapshot', () => {
  const input = metadata();
  const meta = value(defineExtractor(input, handlers)).metadata;
  input.supportedDomains[0] = 'other.example';
  input.capabilities.static = false;
  input.sdkVersion.min = '9.0.0';
  assert.deepEqual(meta, metadata());
  for (const item of [meta, meta.sdkVersion, meta.capabilities, meta.supportedDomains]) {
    assert.ok(Object.isFrozen(item));
  }
});

test('UDM-R1-F02-SDK-002 malformed definitions and handler mismatches', () => {
  for (const patch of [
    { id: 'bad id' },
    { name: '' },
    { version: '01.0.0' },
    { resourcePath: '/v/*' },
    { resourceType: 'playlist' },
    { priority: 4 },
    { capabilities: { ...flags, static: false } },
    { capabilities: { ...flags, hls: 'yes' } },
    { capabilities: { ...flags, dynamic: true } },
    { supportedDomains: [] },
    { supportedDomains: ['A.example'] },
    { supportedDomains: ['*.example'] },
    { supportedDomains: ['site.example', 'site.example'] },
    { supportedDomains: ['localhost'] },
    { supportedDomains: ['127.0.0.1'] },
  ]) {
    failure(defineExtractor({ ...metadata(), ...patch }, handlers), 'INVALID_EXTRACTOR');
  }
  for (const methods of [null, {}, { ...handlers, dynamic: success }]) {
    failure(defineExtractor(metadata(), methods), 'INVALID_EXTRACTOR');
  }
  for (const type of ['audio', 'playlist']) {
    const input = metadata();
    input.capabilities[type] = true;
    input.resourceType = type;
    value(defineExtractor(input, handlers));
  }
});

test('UDM-R1-F02-SDK-003 independent stable SDK range', () => {
  const define = (min, maxExclusive) =>
    defineExtractor({ ...metadata(), sdkVersion: { min, maxExclusive } }, handlers);
  assert.equal(value(define(SDK_VERSION, '1.0.1')).metadata.version, '7.10.3');
  value(define('0.10.0', '1.1.0'));
  failure(define('0.1.0', SDK_VERSION), 'INCOMPATIBLE_SDK');
  failure(define('1.0.1', '1.0.2'), 'INCOMPATIBLE_SDK');
  failure(define('1.10.0', '1.2.0'), 'INVALID_EXTRACTOR');
  failure(define('1.0.0-beta', '2.0.0'), 'INVALID_EXTRACTOR');
});

test('UDM-R1-F02-SDK-004 repeatable match without strategy access', () => {
  let calls = 0;
  const f = fixture(async () => {
    calls++;
    return ok(media);
  });
  const match = f.extractor.match(f.request.url);
  assert.deepEqual(match, { matched: true, resourceType: 'video', resourceId: 'v-1' });
  assert.ok(Object.isFrozen(match));
  assert.deepEqual(f.extractor.match(f.request.url), match);
  for (const input of [
    'https://site.example.evil.example/watch/v-1',
    'https://site.example/video/v-1',
    'https://site.example/watch/',
    'https://site.example/watch/v%2F1',
    'https://site.example/watch/v-1/next',
  ]) {
    assert.equal(f.extractor.match(value(analyzeUrl(input))).matched, false);
  }
  assert.deepEqual([calls, f.requests.length], [0, 0]);
});

test('UDM-R1-F02-SDK-005 scope, host and strategy cannot be widened', async () => {
  for (const patch of [{ extractorId: 'other' }, { requestUrl: stream }, { strategy: 'dynamic' }]) {
    const f = fixture();
    Object.assign(f.binding, patch);
    failure(await f.run(), 'POLICY_DENIED');
    assert.equal(f.revoked(), 1);
  }
  const f = fixture();
  f.request.url = value(analyzeUrl(stream));
  f.binding.requestUrl = stream;
  failure(await f.run(), 'UNSUPPORTED_SOURCE');
  f.request.url = { requestUrl: 'bad' };
  f.binding.requestUrl = 'bad';
  failure(await f.run(), 'POLICY_DENIED');
  f.request.url = value(analyzeUrl(target));
  f.binding.requestUrl = target;
  f.binding.strategy = 'dynamic';
  f.request.strategy = 'dynamic';
  failure(await f.run(), 'UNSUPPORTED_SOURCE');
  f.binding.strategy = 'constructor';
  f.request.strategy = 'constructor';
  failure(await f.run(), 'POLICY_DENIED');
});

test('UDM-R1-F02-SDK-006 scoped input and fixed telemetry', async () => {
  const f = fixture(async (request, context) => {
    assert.equal(request.match.resourceId, 'v-1');
    assert.equal(request.url.requestUrl, target);
    assert.ok(Object.isFrozen(request) && Object.isFrozen(context));
    assert.equal(context.signal.aborted, false);
    assert.equal(context.signal.reason, undefined);
    assert.equal(context.deadlineAt, f.ports.operation.deadlineAt);
    assert.equal(context.clock.now().getTime(), 1000);
    context.logger.event('started');
    context.logger.event('secret');
    context.logger.event('completed');
    return ok(media);
  });
  assert.deepEqual(value(await f.run()), media);
  assert.deepEqual(f.events, ['started', 'completed']);
  assert.equal(f.revoked(), 1);
});

test('UDM-R1-F02-SDK-007 direct and manifest candidates with observed fields only', async () => {
  const observed = {
    ...media,
    description: 'Description',
    thumbnail: stream,
    durationMs: 321,
    formats: [
      format,
      {
        id: 'two',
        role: 'video',
        source: { type: 'hls', manifest: stream },
        width: 896,
        height: 504,
        fps: 29.97,
        bitrate: 123456,
        codecs: 'avc1',
        container: 'mp4',
        expiresAt: '2027-01-01T00:00:00.000Z',
      },
      { id: 'three', role: 'audio', source: { type: 'dash', manifest: stream } },
    ],
  };
  const result = value(await output(observed));
  assert.deepEqual(result, observed);
  assert.notEqual(result.formats[0], format);
  assert.ok(Object.isFrozen(result.formats) && Object.isFrozen(result.formats[1].source));
  assert.equal(result.formats[0].height, undefined);
});

test('UDM-R1-F02-SDK-008 reject ambiguous or unbounded format lists', async () => {
  for (const formats of [[], [format, format], new Array(1), Array(257).fill(format), {}, null]) {
    failure(await output({ ...media, formats }), 'INVALID_OUTPUT');
  }
});

test('UDM-R1-F02-SDK-009 reject invalid or unsupported sources', async () => {
  for (const source of [
    { type: 'unknown' },
    { type: 'direct', url: 'file:///secret' },
    { type: 'direct', url: `${stream}#secret` },
    { type: 'direct', url: stream, manifest: stream },
    { type: 'hls', manifest: stream, url: stream },
    { type: 'dash', manifest: 'https://user@media.example/' },
    { type: 'direct', url: stream, headers: {} },
  ]) {
    failure(await output({ ...media, formats: [{ ...format, source }] }), 'INVALID_OUTPUT');
  }
  const input = metadata();
  input.capabilities.hls = false;
  const source = { type: 'hls', manifest: stream };
  const f = fixture();
  const e = value(
    defineExtractor(input, {
      static: async () => ok({ ...media, formats: [{ ...format, source }] }),
    }),
  );
  failure(await e.extract(f.request, new ExtractionScope(f.binding, f.ports)), 'INVALID_OUTPUT');
});

test('UDM-R1-F02-SDK-010 reject malformed metadata and accessor fields', async () => {
  let reads = 0;
  const getter = Object.defineProperty({}, 'title', {
    get() {
      reads++;
      return 'secret';
    },
  });
  for (const input of [null, getter, new Date(), { ...media, title: '' }, { ...media, extra: 1 }]) {
    failure(await output(input), 'INVALID_OUTPUT');
  }
  assert.equal(reads, 0);
  for (const patch of [
    { height: -1 },
    { fps: Number.NaN },
    { role: 'unknown' },
    { role: 'audio', width: 1 },
    { expiresAt: 'bad' },
    { expiresAt: '2027-01-01' },
    { quality: '1080p' },
  ]) {
    failure(await output({ ...media, formats: [{ ...format, ...patch }] }), 'INVALID_OUTPUT');
  }
});

test('UDM-R1-F02-SDK-011 malformed results, untrusted messages and thrown causes', async () => {
  for (const code of [
    'POLICY_DENIED',
    'UNSUPPORTED_SOURCE',
    'NETWORK_FAILED',
    'BROWSER_UNAVAILABLE',
    'CANCELLED',
    'DEADLINE_EXCEEDED',
    'secret',
  ]) {
    const f = fixture(async () => ({
      ok: false,
      error: { code, message: target, retryable: true },
    }));
    failure(await f.run(), code === 'secret' ? 'EXTRACTION_FAILED' : code);
  }
  for (const input of [null, {}, { ok: true, value: media, error: {} }]) {
    failure(await fixture(async () => input).run(), 'INVALID_OUTPUT');
  }
  const f = fixture(async () => {
    throw new Error(target);
  });
  failure(await f.run(), 'EXTRACTION_FAILED');
  assert.equal(f.revoked(), 1);
  failure(extractionFailure('secret'), 'EXTRACTION_FAILED');
});

test('UDM-R1-F02-SDK-012 missing ports or invalid operation budget', async () => {
  for (const patch of [
    { network: {} },
    { logger: {} },
    { revoke: null },
    { signal: {} },
    { signal: { addEventListener() {} } },
    { operation: {} },
    { clock: { now: () => new Date(Number.NaN) } },
    { operation: { startedAt: new Date(0).toISOString(), deadlineAt: '2100-01-01T00:00:00Z' } },
  ]) {
    const f = fixture();
    Object.assign(f.ports, patch);
    failure(await f.run(), 'POLICY_DENIED');
  }
});

test('UDM-R1-F02-SDK-013 cancellation and deadline checked before invocation', async () => {
  for (const abort of [true, false]) {
    let calls = 0;
    const f = fixture(async () => {
      calls++;
      return ok(media);
    });
    if (abort) f.controller.abort(target);
    else f.advance();
    failure(await f.run(), abort ? 'CANCELLED' : 'DEADLINE_EXCEEDED');
    assert.equal(calls, 0);
    assert.equal(f.revoked(), 1);
  }
});

test('UDM-R1-F02-SDK-014 abort a blocked strategy and invalidate retained methods', async () => {
  let saved: ExtractionContext;
  const pending = Promise.withResolvers();
  const f = fixture(async (_, context) => {
    saved = context;
    return pending.promise;
  });
  const result = f.run();
  f.controller.abort('secret');
  failure(await result, 'CANCELLED');
  pending.reject(new Error(target));
  assert.ok(saved.signal.aborted);
  saved.logger.event('started');
  failure(await saved.network.request({ method: 'GET', requestUrl: target }), 'POLICY_DENIED');
  assert.deepEqual([f.revoked(), f.events.length, f.requests.length], [1, 0, 0]);
});

test('UDM-R1-F02-SDK-015 real timer and clock check bound stalled and late work', async () => {
  const pending = Promise.withResolvers();
  const f = fixture(async () => pending.promise);
  f.ports.operation.deadlineAt = new Date(1010).toISOString();
  failure(await f.run(), 'DEADLINE_EXCEEDED');
  pending.resolve(ok(media));
  assert.equal(f.revoked(), 1);
  const late = fixture(async () => {
    late.advance();
    return ok(media);
  });
  failure(await late.run(), 'DEADLINE_EXCEEDED');
});

test('UDM-R1-F02-SDK-016 enforce single use and surface cleanup failure', async () => {
  const f = fixture();
  for (const malformed of [null, {}, { url: null }]) {
    const bad = fixture();
    const invalid = new ExtractionScope(bad.binding, bad.ports);
    failure(await bad.extractor.extract(malformed, invalid), 'EXTRACTION_FAILED');
    assert.equal(bad.revoked(), 1);
    failure(await bad.extractor.extract(bad.request, invalid), 'POLICY_DENIED');
    assert.equal(bad.revoked(), 1);
  }
  failure(await f.extractor.extract(f.request, null), 'EXTRACTION_FAILED');
  const scope = new ExtractionScope(f.binding, f.ports);
  f.binding.extractorId = 'changed';
  value(await f.extractor.extract(f.request, scope));
  failure(await f.extractor.extract(f.request, scope), 'POLICY_DENIED');
  assert.equal(f.revoked(), 1);
  f.binding.extractorId = 'fixture';
  f.ports.revoke = () => {
    throw new Error(target);
  };
  failure(await f.run(), 'EXTRACTION_FAILED');
});

test('UDM-R1-F02-SDK-017 narrow request and response projection', async () => {
  const f = fixture(async (_, context) => {
    const get = { method: 'GET', requestUrl: target };
    for (const input of [
      { ...get, headers: {} },
      { ...get, method: 'POST' },
      { ...get, requestUrl: 'bad' },
      { ...get, requestUrl: `${stream}#secret` },
      { ...get, proxy: target },
      { ...get, body: 'secret' },
    ]) {
      failure(await context.network.request(input), 'POLICY_DENIED');
    }
    for (const method of ['GET', 'HEAD']) {
      const response = value(await context.network.request({ ...get, method }));
      assert.deepEqual(response, { status: 200, body: new Uint8Array([42]) });
    }
    return ok(media);
  });
  value(await f.run());
  assert.deepEqual(f.requests, [
    { method: 'GET', requestUrl: target },
    { method: 'HEAD', requestUrl: target },
  ]);
});

test('UDM-R1-F02-SDK-018 contain upstream failure details and exceptions', async () => {
  for (const code of ['NETWORK_FAILED', 'POLICY_DENIED']) {
    const f = fixture(async (_, context) =>
      context.network.request({ method: 'GET', requestUrl: target }),
    );
    f.ports.network.request = async () => {
      if (code === 'NETWORK_FAILED') throw new Error(target);
      return { ok: false, error: { code, message: target, retryable: true } };
    };
    failure(await f.run(), code);
  }
});

test('UDM-R1-F02-SDK-019 dynamic requires a browser and static cannot acquire one', async () => {
  const f = fixture(success, 'dynamic');
  delete f.ports.browser;
  failure(await f.run(), 'BROWSER_UNAVAILABLE');
  const s = fixture(async (_, context) => {
    failure(await context.browser.withSession(async () => {}), 'BROWSER_UNAVAILABLE');
    return ok(media);
  });
  value(await s.run());
  assert.deepEqual(s.actions, []);
});

test('UDM-R1-F02-SDK-020 scoped navigation and readiness only', async () => {
  const f = fixture(async (_, context) => {
    const result = await context.browser.withSession(async (page) => {
      assert.deepEqual(Object.keys(page).sort(), ['navigate', 'readObservation', 'waitFor']);
      assert.ok(Object.isFrozen(page));
      failure(await page.navigate('file:///secret'), 'BROWSER_UNAVAILABLE');
      failure(await page.waitFor('script()'), 'BROWSER_UNAVAILABLE');
      assert.equal(value(await page.navigate(target)), undefined);
      assert.equal(value(await page.waitFor('player-ready')), undefined);
    });
    assert.equal(value(result), undefined);
    return ok(media);
  }, 'dynamic');
  value(await f.run());
  assert.deepEqual(f.actions, [target, 'player-ready', 'close']);
});

test('UDM-R1-F02-SDK-021 lease expires on normal exit and on thrown callback', async () => {
  const f = fixture(async (_, context) => {
    for (const throws of [false, true]) {
      let retained: BrowserSession;
      const result = await context.browser.withSession(async (page) => {
        retained = page;
        if (throws) throw new Error(target);
      });
      if (throws) failure(result, 'BROWSER_UNAVAILABLE');
      else value(result);
      failure(await retained.navigate(target), 'BROWSER_UNAVAILABLE');
    }
    return ok(media);
  }, 'dynamic');
  value(await f.run());
  assert.deepEqual(f.actions, ['close', 'close']);
});

test('UDM-R1-F02-SDK-022 active browser lease revoked on abort or timeout', async () => {
  for (const abort of [true, false]) {
    const pending = Promise.withResolvers();
    let retained: BrowserSession;
    const f = fixture(async (_, context) => {
      await context.browser.withSession(async (page) => {
        retained = page;
        await pending.promise;
      });
      return ok(media);
    }, 'dynamic');
    f.ports.operation.deadlineAt = new Date(1010).toISOString();
    const result = f.run();
    if (abort) f.controller.abort();
    failure(await result, abort ? 'CANCELLED' : 'DEADLINE_EXCEEDED');
    failure(await retained.waitFor('player'), 'BROWSER_UNAVAILABLE');
    assert.equal(f.revoked(), 1);
    await f.closed;
    assert.deepEqual(f.actions, ['close']);
    pending.resolve();
  }
});

test('UDM-R1-F02-SDK-023 deny overlapping sessions and escaped ports', async () => {
  let saved: BrowserPort;
  const f = fixture(async (_, context) => {
    saved = context.browser;
    value(
      await saved.withSession(async () => {
        failure(await saved.withSession(async () => {}), 'BROWSER_UNAVAILABLE');
      }),
    );
    return ok(media);
  }, 'dynamic');
  value(await f.run());
  failure(await saved.withSession(async () => {}), 'BROWSER_UNAVAILABLE');
  assert.deepEqual(f.actions, ['close']);
});

test('UDM-R1-F02-SDK-024 suppress late responses and redact adapter errors', async () => {
  const pending = Promise.withResolvers();
  let late: ReturnType<NetworkPort['request']>;
  let replay: Parameters<BrowserPort['withSession']>[0];
  const f = fixture(async (_, context) => {
    value(
      await context.browser.withSession(async (page) => {
        failure(await page.navigate(target), 'BROWSER_UNAVAILABLE');
        failure(await page.waitFor('ready'), 'BROWSER_UNAVAILABLE');
      }),
    );
    late = context.network.request({ method: 'GET', requestUrl: target });
    return ok(media);
  }, 'dynamic');
  f.ports.browser.withSession = async (callback) => {
    replay = callback;
    await callback({
      async navigate() {
        throw new Error(target);
      },
      async waitFor() {
        return extractionFailure('POLICY_DENIED');
      },
    });
    return ok();
  };
  f.ports.network.request = async () => pending.promise;
  value(await f.run());
  await assert.rejects(replay({}), /Invalid browser lease/);
  pending.resolve(ok({ status: 200, body: new Uint8Array() }));
  failure(await late, 'POLICY_DENIED');
  const bad = fixture(async (_, context) => {
    failure(await context.browser.withSession(async () => {}), 'BROWSER_UNAVAILABLE');
    return ok(media);
  }, 'dynamic');
  bad.ports.browser.withSession = async () => ok();
  value(await bad.run());
});

test('candidate bounded browser observations are scoped and sanitized', async () => {
  let retained: BrowserSession;
  const f = fixture(async (_, context) => {
    value(
      await context.browser.withSession(async (page) => {
        retained = page;
        assert.equal(value(await page.readObservation?.('ready')), 'observation');
        for (const id of ['bad()', 'throw', 'fail', 'oversize'])
          failure(await page.readObservation?.(id), 'BROWSER_UNAVAILABLE');
      }),
    );
    failure(await retained.readObservation?.('ready'), 'BROWSER_UNAVAILABLE');
    return ok(media);
  }, 'dynamic');
  value(await f.run());
});

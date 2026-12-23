import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { ok } from '@udm/contracts';
import { createMediaRouter, ExtractionScope, OperationContextFactory } from '@udm/core';
import { createExtractorRegistry } from '@udm/extractors';
import { test } from 'vitest';
import { controlledTransport } from '../../packages/network-engine/test/controlled-transport.mts';

const link = 'http://go.example/a';
const site = 'http://site.example';
const page = `${site}/watch/v-1?k=secret&k=2`;
const cdn = 'http://files.example';
const file = `${cdn}/clip?sig=secret`;
const request = (requestUrl) => ({ method: 'GET', requestUrl });

function value(result) {
  assert.equal(result.ok, true, result.error?.code);
  return result.value;
}

function denied(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
  assert.doesNotMatch(JSON.stringify(result), /secret|example|127\.0\.0\.1|stack/);
}

const metadata = {
  id: 'fixture',
  name: 'Fixture',
  version: '1.0.0',
  sdkVersion: { min: '1.0.0', maxExclusive: '2.0.0' },
  supportedDomains: ['site.example'],
  resourcePath: '/watch/',
  resourceType: 'video',
  capabilities: {
    static: true,
    dynamic: false,
    audio: false,
    playlist: false,
    hls: false,
    dash: false,
  },
};

const policy = {
  revision: 1,
  direct: [
    { origin: cdn, resources: [file] },
    { origin: site, resources: [page] },
  ],
  providers: [
    {
      origin: 'http://go.example',
      resources: [link],
      enabled: true,
      nextOrigins: [],
      targets: [{ origin: site, extractorId: 'fixture' }],
    },
  ],
};

async function fixture(check, status = 'enabled') {
  const events = [];
  const grants = [];
  const signals = [];
  const lookups = [];
  const wire = [];
  const mode = { redirectSite: false, invalidMedia: false };
  const controller = new AbortController();
  const server = createServer((req, res) => {
    wire.push(`${req.method} ${req.headers.host}${req.url}`);
    if (req.headers.host === 'go.example') res.writeHead(302, { location: page });
    else if (mode.redirectSite) res.writeHead(307, { location: file });
    else {
      res.end('v-1');
      return;
    }
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const clock = { now: () => new Date() };
    const ids = { next: () => '12345678-1234-4abc-8abc-123456789abc' };
    const factory = value(OperationContextFactory.create({ timeoutMs: 3500 }, clock, ids));
    const operation = value(factory.createContext());
    const common = { clock, signal: controller.signal, operation };
    const resolver = {
      async resolve(host) {
        lookups.push(host);
        return { a: { status: 'answers', addresses: ['8.8.8.8'] }, aaaa: { status: 'nodata' } };
      },
    };
    const transport = controlledTransport(server.address().port, common, resolver, grants, signals);
    const strategy = async (input, context) => {
      events.push('extract');
      const response = await context.network.request(request(input.url.requestUrl));
      if (!response.ok) return response;
      const id = new TextDecoder().decode(response.value.body);
      const source = { type: 'direct', url: mode.invalidMedia ? 'bad secret' : file };
      return ok({ id, title: 'Fixture', formats: [{ id: 'one', role: 'muxed', source }] });
    };
    const definitions = [{ metadata, strategies: { static: strategy } }];
    const entries = [{ extractorId: metadata.id, priority: 1, status }];
    const registry = value(createExtractorRegistry(definitions, { revision: 1, entries }));
    const router = value(createMediaRouter(registry.reader.snapshot(), policy));
    const ports = {
      ...common,
      openShortLink: () => transport.provider([request(link)]),
      async site({ url, guard, selection }) {
        events.push('site');
        const extractor = selection.extractor;
        const binding = {
          extractorId: extractor.metadata.id,
          requestUrl: url.requestUrl,
          strategy: 'static',
        };
        // Include the file in network policy to exercise independent route ownership.
        const adapter = transport.inspect(guard, [request(page), request(file)]);
        const logger = { event: (name) => events.push(name) };
        const scope = new ExtractionScope(binding, { ...common, ...adapter, logger });
        return extractor.extract({ url, strategy: 'static' }, scope);
      },
      async direct({ guard, url }) {
        events.push('direct');
        return transport.inspect(guard, [request(file)]).network.request(request(url.requestUrl));
      },
    };
    const run = (input) => router.dispatch(input, ports);
    await check({ run, mode, ports, events, wire, grants, signals, lookups, resolver, controller });
    assert.ok(signals.every((signal) => signal.aborted));
  } finally {
    controller.abort();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('UDM-R1-F02-FLOW-001 short link hands off once to the selected SDK strategy', async () => {
  await fixture(async ({ run, wire, events, grants, lookups, signals }) => {
    const media = value(await run(link));
    assert.equal(media.id, 'v-1');
    assert.equal(media.formats[0].source.url, file);
    assert.ok(Object.isFrozen(media.formats[0]));
    assert.deepEqual(wire, ['GET go.example/a', 'GET site.example/watch/v-1?k=secret&k=2']);
    assert.deepEqual(events, ['site', 'extract']);
    assert.deepEqual(lookups, ['go.example.', 'site.example.']);
    assert.deepEqual(grants, ['short-link', 'site-page']);
    assert.equal(signals.length, 2);
    assert.notEqual(signals[0], signals[1]);
  });
});

test('UDM-R1-F02-FLOW-002 direct resource uses only the inspection scope', async () => {
  await fixture(async ({ run, wire, grants, events }) => {
    const response = value(await run(`${file}#local`));
    assert.equal(response.status, 200);
    assert.deepEqual(wire, ['GET files.example/clip?sig=secret']);
    assert.deepEqual(grants, ['direct-inspection']);
    assert.deepEqual(events, ['direct']);
  });
});

test('UDM-R1-F02-FLOW-003 disabled owner blocks direct overlap and provider target', async () => {
  await fixture(async ({ run, wire, lookups, events }) => {
    denied(await run(page), 'EXTRACTOR_DISABLED');
    denied(await run(link), 'EXTRACTOR_DISABLED');
    assert.deepEqual(events, []);
    assert.deepEqual(lookups, ['go.example.']);
    assert.deepEqual(wire, ['GET go.example/a']);
  }, 'disabled');
});

test('UDM-R1-F02-FLOW-004 site redirect to approved file stops before second DNS', async () => {
  await fixture(async ({ run, mode, wire, lookups, events }) => {
    mode.redirectSite = true;
    denied(await run(page), 'POLICY_DENIED');
    assert.deepEqual(lookups, ['site.example.']);
    assert.deepEqual(events, ['site', 'extract']);
    assert.equal(wire.length, 1);
  });
});

test('UDM-R1-F02-FLOW-005 malformed SDK media stays terminal and redacted', async () => {
  await fixture(async ({ run, mode, wire, events }) => {
    mode.invalidMedia = true;
    denied(await run(page), 'EXTRACTION_FAILED');
    assert.deepEqual(events, ['site', 'extract']);
    assert.equal(wire.length, 1);
  });
});

test('UDM-R1-F02-FLOW-006 mixed DNS bars handoff before a connection grant', async () => {
  await fixture(async ({ run, resolver, wire, grants, events }) => {
    resolver.resolve = async () => ({
      a: { status: 'answers', addresses: ['8.8.8.8', '127.0.0.1'] },
      aaaa: { status: 'nodata' },
    });
    denied(await run(link), 'DESTINATION_DENIED');
    assert.deepEqual(grants, []);
    assert.deepEqual(events, []);
    assert.deepEqual(wire, []);
  });
});

test('UDM-R1-F02-FLOW-007 abort settles a stalled site callback and closes its guard', async () => {
  await fixture(async ({ run, controller, ports, wire }) => {
    const captured = Promise.withResolvers();
    ports.site = ({ guard }) => {
      captured.resolve(guard);
      return new Promise(() => {});
    };
    const pending = run(page);
    const guard = await captured.promise;
    controller.abort();
    denied(await pending, 'CANCELLED');
    let closed = false;
    guard.onClose(() => {
      closed = true;
    });
    assert.ok(closed);
    assert.deepEqual(wire, []);
  });
});

test('UDM-R1-F02-FLOW-008 short operation bounds a stalled direct callback', async () => {
  await fixture(async ({ run, ports, wire }) => {
    const now = Date.now();
    ports.clock = { now: () => new Date(now) };
    ports.operation = { ...ports.operation, deadlineAt: new Date(now + 50).toISOString() };
    const closed = [];
    ports.direct = ({ guard }) => {
      guard.onClose(() => {
        throw new Error('secret');
      });
      guard.onClose(() => closed.push('closed'));
      return new Promise(() => {});
    };
    denied(await run(file), 'DEADLINE_EXCEEDED');
    assert.deepEqual(closed, ['closed']);
    assert.deepEqual(wire, []);
  });
});

test('UDM-R1-F02-FLOW-009 route exit revokes pending DNS even after early success', async () => {
  await fixture(async ({ run, ports, resolver, grants, wire }) => {
    const started = Promise.withResolvers();
    const answers = Promise.withResolvers();
    resolver.resolve = (_host, signal) => {
      started.resolve(signal);
      return answers.promise;
    };
    const inspect = ports.direct;
    const requests = [];
    ports.direct = async (route) => {
      requests.push(inspect(route));
      await started.promise;
      return ok('done');
    };
    assert.equal(value(await run(file)), 'done');
    assert.ok((await started.promise).aborted);
    answers.resolve({
      a: { status: 'answers', addresses: ['8.8.8.8'] },
      aaaa: { status: 'nodata' },
    });
    denied(await requests[0], 'POLICY_DENIED');
    assert.deepEqual(grants, []);
    assert.deepEqual(wire, []);
  });
});

test('UDM-R1-F02-FLOW-010 unknown and altered signed resources never open ports', async () => {
  await fixture(async ({ run, lookups, events, signals }) => {
    denied(await run('https://unknown.example/clip.mp4'), 'UNSUPPORTED_SOURCE');
    denied(await run(`${file}&extra=1`), 'UNSUPPORTED_SOURCE');
    denied(await run(`${site}/unknown`), 'UNSUPPORTED_SOURCE');
    assert.deepEqual(lookups, []);
    assert.deepEqual(events, []);
    assert.deepEqual(signals, []);
  });
});

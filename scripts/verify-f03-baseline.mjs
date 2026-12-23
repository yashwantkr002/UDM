import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const expected = JSON.parse(read('tests/foundation/f03-catalog.json'));
const input = {
  database: read('docs/lld/DATABASE-CATALOG.md'),
  api: read('docs/lld/API-CATALOG.md'),
  lld: read('docs/lld/LLD-v1.0.md'),
};

// Independent review fixture for the locked LLD-010 graph. Never import it at runtime.
const transitions = {
  queued: ['running', 'cancelled', 'expired'],
  running: ['completed', 'failed', 'retry_wait', 'pause_requested', 'cancel_requested'],
  retry_wait: ['queued', 'failed', 'cancelled', 'expired'],
  pause_requested: ['paused', 'cancel_requested', 'failed'],
  paused: ['queued', 'cancelled', 'expired'],
  cancel_requested: ['cancelled'],
  completed: [],
  failed: [],
  cancelled: [],
  expired: [],
};

function verifyCatalog(markdown, prefix, entries, count) {
  const seen = new Map();
  const names = new Set();
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('|')) continue;
    const fields = line.split('|').map((field) => field.trim());
    const [, id, second, third] = fields;
    if (id === 'ID' || /^-+$/.test(id)) continue;
    assert.equal(fields.length, 5, `Malformed ${prefix} row`);
    assert.ok(id.startsWith(`${prefix}-`), `Unexpected ${prefix} identifier`);
    assert.ok(!seen.has(id), `Repeated ID ${id}`);
    assert.ok(third, `Missing contract for ${id}`);
    const name = prefix === 'DB' ? second : `${second} ${third.replace(/^`(.+)`$/, '$1')}`;
    assert.ok(!names.has(name), `Duplicate contract for ${id}`);
    seen.set(id, name);
    names.add(name);
  }
  assert.equal(seen.size, count, `Incomplete ${prefix} catalog`);
  assert.equal(Object.keys(entries).length, count, `Incomplete ${prefix} fixture`);
  for (let index = 1; index <= count; index++) {
    const id = `${prefix}-${String(index).padStart(3, '0')}`;
    assert.ok(Object.hasOwn(entries, id), `Missing baseline for ${id}`);
    assert.equal(seen.get(id), entries[id], `Contract changed for ${id}`);
  }
}

function verifyGraph(markdown) {
  const section = markdown.split('### Job state machine');
  assert.equal(section.length, 2, 'Expected one job state machine');
  const block = section[1].split('```')[1];
  assert.ok(block?.startsWith('text'), 'Missing job transition block');
  const graph = new Map();
  for (const line of block.trim().split(/\r?\n/).slice(1)) {
    const parts = line.split(' -> ');
    assert.equal(parts.length, 2, 'Malformed job transition');
    const [sources, targets] = parts;
    const next = targets === 'terminal (immutable)' ? [] : targets.split(' | ').sort();
    for (const state of sources.split(', ')) {
      assert.ok(!graph.has(state), `Repeated state ${state}`);
      graph.set(state, next);
    }
  }
  assert.equal(graph.size, Object.keys(transitions).length, 'Job state count changed');
  for (const [state, targets] of Object.entries(transitions)) {
    assert.deepEqual(graph.get(state), [...targets].sort(), `Transitions changed for ${state}`);
  }
}

function verify({ database, api, lld }) {
  verifyCatalog(database, 'DB', expected.tables, 32);
  verifyCatalog(api, 'API', expected.endpoints, 53);
  verifyGraph(lld);
}

verify(input);
console.log('PASS: F03 logical baseline (32 table IDs, 53 HTTP routes, 10 job states)');

function reject(key, before, after, reason) {
  const changed = input[key].replace(before, after);
  assert.notEqual(changed, input[key], 'Negative test did not mutate the fixture');
  assert.throws(() => verify({ ...input, [key]: changed }), reason);
}

reject('database', 'DB-012 |', 'DB-011 |', /Repeated ID DB-011/);
reject('database', 'job_leases |', 'other_leases |', /Contract changed for DB-012/);
reject('database', /^\| DB-032 .*$/m, '', /Incomplete DB catalog/);
reject('api', 'API-017 | POST', 'API-017 | GET', /Contract changed for API-017/);
reject('api', '/jobs/:id/pause', '/jobs/:id/resume', /Duplicate contract for API-016/);
reject('api', /^\| API-053 .*$/m, '', /Incomplete API catalog/);
reject('lld', 'running -> completed', 'running -> queued | completed', /changed for running/);
reject('lld', 'terminal (immutable)', 'queued', /changed for completed/);
reject('lld', 'cancel_requested -> cancelled', 'cancel_requested -> paused', /changed for cancel/);
console.log('PASS: nine drift checks. Database and queue qualification is pending.');

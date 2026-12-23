import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const flowSource = 'tests/integration/f02-routing.test.mts';
const decisionCounts = [6, 7, 10, 11, 12, 14, 15, 17, 19, 23, 27, 30, 30, 30, 35];
const ruleCounts = [13, 11, 14, 15, 20, 24, 25, 33, 36, 46, 56, 59, 68, 50, 60];
const pad = (value, width = 3) => String(value).padStart(width, '0');
const matrixHeader = [
  'rule_id',
  'rule',
  'component',
  'decision_group',
  'implementation_workstream',
  'verification_id',
  'verification_plan',
  'status',
  'source_files',
  'commit',
  'evidence',
];
const catalogHeader = [
  'case_id',
  'kind',
  'verification_ids',
  'decision_ids',
  'scope',
  'expected_outcome',
  'status',
  'source_file',
  'tested_commit',
  'evidence',
];

// Catalog format: one physical line per record, CSV quoting, LF or CRLF.
function csv(text, header) {
  const lines = text.replaceAll('\r\n', '\n').replace(/\n$/, '').split('\n');
  const rows = lines.map((line, index) => {
    const fields = [];
    const pattern = /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/gy;
    while (true) {
      const match = pattern.exec(line);
      assert.ok(match, `Malformed CSV line ${index + 1}`);
      fields.push(match[1] === undefined ? match[2] : match[1].replaceAll('""', '"'));
      if (match[3] === '') break;
    }
    assert.equal(pattern.lastIndex, line.length, `Trailing CSV data on line ${index + 1}`);
    assert.equal(fields.length, header.length, `Invalid CSV width on line ${index + 1}`);
    return fields;
  });
  assert.deepEqual(rows.shift(), header, 'Unexpected CSV header');
  return rows;
}

function index(records, label) {
  const result = new Map();
  for (const record of records) {
    assert.ok(record[0] && !result.has(record[0]), `Duplicate or empty ${label}: ${record[0]}`);
    result.set(record[0], record);
  }
  return result;
}

function refs(value, label, allowEmpty = false) {
  if (allowEmpty && value === '') return [];
  const ids = value.split(';');
  assert.ok(ids.every(Boolean), `Empty ${label} reference`);
  assert.equal(new Set(ids).size, ids.length, `Duplicate ${label} reference`);
  return ids;
}

function trackerBaseline(markdown) {
  const normalized = markdown.replaceAll('\r\n', '\n');
  const decisions = [...normalized.matchAll(/^\| (LLD-\d{3}-D\d{2}) \| (.*?) \| Locked \|$/gm)].map(
    (match) => [match[1], match[2]],
  );
  const rules = [...normalized.matchAll(/^\| (AR-\d{3}) \| (.*?) \| Planned \|$/gm)].map(
    (match) => [match[1], match[2]],
  );
  const expectedDecisions = decisionCounts.flatMap((count, group) =>
    Array.from({ length: count }, (_, i) => `LLD-${pad(group + 1)}-D${pad(i + 1, 2)}`),
  );
  assert.deepEqual(
    decisions.map((record) => record[0]),
    expectedDecisions,
    'Locked decision IDs changed',
  );
  assert.deepEqual(
    rules.map((record) => record[0]),
    Array.from({ length: 530 }, (_, i) => `AR-${pad(i + 1)}`),
    'Locked AR IDs or planned baseline statuses changed',
  );
  const digest = createHash('sha256')
    .update(JSON.stringify([decisions, rules]))
    .digest('hex');
  assert.equal(
    digest,
    '3b595342d554c3e2c73c932d12425b053c8964fd4384d8feed3251191532d732',
    'Locked decision/rule wording changed; review ADR before updating baseline digest',
  );
  const ruleGroups = ruleCounts.flatMap((count, group) =>
    Array.from({ length: count }, () => `LLD-${pad(group + 1)}`),
  );
  return { decisions: index(decisions, 'decision'), rules, ruleGroups };
}

function validate(baseline, matrix, catalog) {
  const matrixIndex = index(matrix, 'AR');
  assert.equal(matrixIndex.size, baseline.rules.length, 'Missing or extra traceability rows');
  const verification = new Map();
  const mappedDecisions = new Set();
  for (const [i, [id, wording]] of baseline.rules.entries()) {
    const row = matrixIndex.get(id);
    assert.ok(row, `Missing rule ${id}`);
    assert.equal(row[1], wording, `Rule wording mismatch: ${id}`);
    const group = baseline.ruleGroups[i];
    assert.ok(row[2].startsWith(`${group} `), `Wrong component: ${id}`);
    const ids = refs(row[3], 'decision');
    assert.ok(ids.length >= 2, `Missing specific decision or rule-set anchor: ${id}`);
    for (const decision of ids) {
      assert.ok(baseline.decisions.has(decision), `Unknown decision: ${decision}`);
      assert.ok(decision.startsWith(`${group}-D`), `Wrong decision group: ${id}`);
      mappedDecisions.add(decision);
    }
    assert.ok(row[4] && row[6], `Missing workstream or verification plan: ${id}`);
    assert.equal(row[5], `VER-${id}`, `Verification ID mismatch: ${id}`);
    assert.equal(row[7], 'planned', `Unreviewed rule verification promotion: ${id}`);
    assert.deepEqual(row.slice(8), ['', '', ''], `Unexpected rule-level evidence: ${id}`);
    verification.set(row[5], row);
  }

  const caseIndex = index(catalog, 'case');
  const covered = new Set();
  let planned = 0;
  let passed = 0;
  for (const row of caseIndex.values()) {
    const [id, kind, ver, decisions, scope, expected, status, source, commit, evidence] = row;
    assert.ok(scope && expected, `Missing case scope or expected outcome: ${id}`);
    const decisionIds = refs(decisions, 'case decision');
    const verIds = refs(ver, 'case verification', kind === 'decision-intent');
    for (const decision of decisionIds) {
      assert.ok(baseline.decisions.has(decision), `Unknown case decision: ${decision}`);
      covered.add(decision);
    }

    const related = new Set();
    for (const v of verIds) {
      const trace = verification.get(v);
      assert.ok(trace, `Unknown case verification: ${v}`);
      for (const d of refs(trace[3], 'mapped decision')) related.add(d);
    }

    if (kind === 'decision-intent') {
      assert.equal(verIds.length, 0, `Decision-only case has an AR: ${id}`);
      assert.equal(decisionIds.length, 1, `Decision-only case must have one decision: ${id}`);
      const d = decisionIds[0];
      assert.equal(id, `UDM-R1-D-${d.slice(4, 7)}-${d.slice(-2)}`);
      assert.ok(!mappedDecisions.has(d), `Redundant decision-only baseline case: ${id}`);
    } else {
      assert.deepEqual(
        [...decisionIds].sort(),
        [...related].sort(),
        `Case decision links disagree with traceability: ${id}`,
      );
    }

    if (kind === 'rule-intent') {
      assert.equal(verIds.length, 1, `Rule intent must target one rule: ${id}`);
      const trace = verification.get(ver);
      assert.equal(id, `UDM-R1-${trace[0]}`);
      assert.equal(expected, trace[1], `Rule intent wording drift: ${id}`);
      assert.equal(scope, trace[4], `Rule intent workstream drift: ${id}`);
    } else if (kind !== 'decision-intent') {
      assert.ok(
        (kind === 'unit' &&
          /^(?:FND-UNIT|UDM-R1-F02-URL|UDM-R1-F02-IP|UDM-R1-F02-DNS|UDM-R1-F02-SCOPE|UDM-R1-F02-GRANT|UDM-R1-F02-SDK|UDM-R1-F02-REG)-\d{3}$/.test(
            id,
          )) ||
          (kind === 'integration' && /^UDM-R1-F02-(WIRE|HTTP|ROUTE|FLOW)-\d{3}$/.test(id)) ||
          (kind === 'architecture' && /^UDM-R1-FND-ARCH-\d{3}$/.test(id)),
        `Unsupported case ID or kind: ${id}`,
      );
    }

    if (id.startsWith('UDM-R1-F02-FLOW-')) {
      assert.equal(scope, 'F02.08 controlled integration only', 'Invalid F02 integration scope');
      if (status !== 'planned') assert.equal(source, flowSource);
    }

    if (id.startsWith('UDM-R1-F02-ROUTE-')) {
      const number = Number(id.slice(-3));
      assert.ok(number >= 1 && number <= 32);
      const socket = number >= 27;
      assert.equal(
        scope,
        socket ? 'F02.07 controlled loopback only' : 'F02.07 controlled routing only',
        'Invalid F02 routing scope',
      );
      if (status !== 'planned') {
        assert.equal(
          source,
          socket
            ? 'packages/network-engine/test/http-transport.test.mts'
            : 'packages/extractors/test/routing.test.mts',
        );
      }
    }

    if (id.startsWith('UDM-R1-F02-REG-')) {
      assert.equal(kind, 'unit');
      assert.equal(scope, 'F02.06 in-memory registry only', 'Invalid F02 registry scope');
      if (status !== 'planned') {
        assert.equal(source, 'packages/extractors/test/registry.test.mts');
      }
    }

    if (id.startsWith('UDM-R1-F02-SDK-')) {
      assert.equal(kind, 'unit');
      assert.equal(scope, 'F02.05 SDK and fake ports only', 'Invalid F02 SDK scope');
      if (status !== 'planned') {
        assert.equal(source, 'packages/extractor-sdk/test/extractor.test.mts');
      }
    }

    if (id.startsWith('UDM-R1-F02-URL-')) {
      assert.equal(kind, 'unit', `Wrong URL case layer: ${id}`);
      assert.match(scope, /^F02\.02 syntax only \/ F2-URL-00[1-5]$/, 'Invalid F02 URL case scope');
      if (status !== 'planned') {
        assert.equal(
          source,
          'packages/core/test/url-analyzer.test.mts',
          `Wrong URL test source: ${id}`,
        );
      }
    }

    if (/^UDM-R1-F02-(?:IP|DNS)-/.test(id)) {
      const ip = id.startsWith('UDM-R1-F02-IP-');
      assert.equal(kind, 'unit', `Wrong address case layer: ${id}`);
      assert.equal(
        scope,
        ip ? 'F02.03a offline only / F2-NET-002' : 'F02.03a offline only / F2-NET-003',
        'Invalid F02 address case scope',
      );
      if (status !== 'planned') {
        assert.equal(
          source,
          ip
            ? 'packages/network-engine/test/address-policy.test.mts'
            : 'packages/network-engine/test/dns-answer-set.test.mts',
          `Wrong address test source: ${id}`,
        );
      }
    }

    if (id.startsWith('UDM-R1-F02-SCOPE-')) {
      assert.equal(kind, 'unit', `Wrong scope case layer: ${id}`);
      assert.equal(scope, 'F02.03b1 offline only / F2-NET-001/004', 'Invalid F02 scope case scope');
      if (status !== 'planned') {
        assert.equal(
          source,
          'packages/network-engine/test/operation-scope.test.mts',
          `Wrong scope test source: ${id}`,
        );
      }
    }

    if (id.startsWith('UDM-R1-F02-GRANT-')) {
      assert.equal(kind, 'unit', `Wrong grant case layer: ${id}`);
      assert.equal(
        scope,
        'F02.03b2 fake resolver only / F2-NET-003/004',
        'Invalid F02 grant case scope',
      );
      if (status !== 'planned') {
        assert.equal(
          source,
          'packages/network-engine/test/attempt-authority.test.mts',
          `Wrong grant test source: ${id}`,
        );
      }
    }

    if (/^UDM-R1-F02-(WIRE|HTTP)-/.test(id)) {
      const wire = id.startsWith('UDM-R1-F02-WIRE-');
      assert.equal(kind, 'integration');
      assert.equal(
        scope,
        wire ? 'F02.04 controlled DNS only' : 'F02.04 controlled transport only',
        'Invalid F02 transport scope',
      );
      if (status !== 'planned') {
        const file = wire ? 'dns-resolver' : 'http-transport';
        assert.equal(source, `packages/network-engine/test/${file}.test.mts`);
      }
    }

    if (status === 'planned') {
      assert.deepEqual([source, commit, evidence], ['', '', ''], `Unexecuted case evidence: ${id}`);
      planned++;
    } else {
      assert.equal(status, 'passed-scoped', `Invalid case status: ${id}`);
      assert.ok(
        kind === 'unit' || kind === 'architecture' || kind === 'integration',
        `Intent marked passed: ${id}`,
      );
      assert.match(commit, /^[a-f0-9]{40}$/, `Invalid tested commit: ${id}`);
      assert.match(evidence, /^https:\/\/github\.com\/yashwantkr002\/UDM\/actions\/runs\/\d+\b/);
      assert.ok(
        /^packages\/(?:contracts|core|network-engine|extractor-sdk|extractors)\/test\/[a-z-]+\.test\.mts$/.test(
          source,
        ) ||
          (source === flowSource && id.startsWith('UDM-R1-F02-FLOW-')) ||
          source === 'scripts/verify-architecture.mjs',
        `Invalid evidence source: ${id}`,
      );
      const sourceText = read(source);
      if (kind !== 'architecture') assert.ok(sourceText.includes(id), `Missing unit case: ${id}`);
      passed++;
    }
  }

  const flows = [...caseIndex.keys()].filter((id) => id.startsWith('UDM-R1-F02-FLOW-'));
  const declarations = [...read(flowSource).matchAll(/test\(\s*'(UDM-R1-F02-FLOW-\d{3}) /g)];
  const declared = declarations.map((match) => match[1]);
  assert.equal(flows.length, 10, 'Incomplete F02 integration catalog');
  assert.deepEqual(declared.sort(), flows.sort(), 'F02 integration test IDs differ from catalog');

  for (const [id] of baseline.rules) {
    assert.equal(caseIndex.get(`UDM-R1-${id}`)?.[1], 'rule-intent', `Missing rule intent: ${id}`);
  }
  for (const id of baseline.decisions.keys()) {
    assert.ok(covered.has(id), `Decision has no catalog links: ${id}`);
  }
  return {
    decisions: covered.size,
    rules: verification.size,
    cases: caseIndex.size,
    planned,
    passed,
  };
}

const baseline = trackerBaseline(read('docs/MASTER-TRACKER.md'));
const matrix = csv(read('docs/testing/TRACEABILITY-MATRIX.csv'), matrixHeader);
const catalog = csv(read('docs/testing/REGRESSION-CATALOG-v1.csv'), catalogHeader);
const counts = validate(baseline, matrix, catalog);
console.log(
  `PASS: ${counts.decisions} decisions, ${counts.rules} AR/VER IDs, ${counts.cases} catalog entries`,
);
console.log(`Scope: ${counts.planned} planned, ${counts.passed} historical scoped passes`);

function reject(label, mutate, message) {
  const changedMatrix = structuredClone(matrix);
  const changedCatalog = structuredClone(catalog);
  mutate(changedMatrix, changedCatalog);
  assert.throws(() => validate(baseline, changedMatrix, changedCatalog), message);
  console.log(`PASS: rejected ${label}`);
}

assert.throws(() => csv('a,b\n"broken,x\n', ['a', 'b']), /Malformed CSV/);
reject('duplicate AR', (m) => m.push(m[0]), /Duplicate or empty AR/);
reject('missing AR', (m) => m.pop(), /Missing or extra traceability rows/);
reject(
  'changed rule wording',
  (m) => {
    m[0][1] = 'changed';
  },
  /Rule wording mismatch/,
);
reject(
  'unknown decision',
  (m) => {
    m[0][3] = 'LLD-001-D99;LLD-001-D05';
  },
  /Unknown decision/,
);
reject(
  'wrong decision group',
  (m) => {
    m[0][3] = 'LLD-002-D01;LLD-001-D05';
  },
  /Wrong decision group/,
);
reject(
  'invalid VER link',
  (m) => {
    m[0][5] = 'VER-AR-002';
  },
  /Verification ID mismatch/,
);
reject('duplicate case', (_, c) => c.push(c[0]), /Duplicate or empty case/);
reject('missing intent', (_, c) => c.shift(), /Missing rule intent/);
reject(
  'orphan verification',
  (_, c) => {
    c[0][2] = 'VER-AR-999';
  },
  /Unknown case verification/,
);
reject(
  'missing decision-only case',
  (_, c) => {
    const index = c.findIndex((row) => row[1] === 'decision-intent');
    c.splice(index, 1);
  },
  /Decision has no catalog links/,
);
reject(
  'false rule pass',
  (m) => {
    m[0][7] = 'verified';
  },
  /Unreviewed rule verification promotion/,
);
reject(
  'false intent pass',
  (_, c) => {
    c[0][6] = 'passed-scoped';
  },
  /Intent marked passed/,
);
reject(
  'missing execution evidence',
  (_, c) => {
    const row = c.find((record) => record[6] === 'passed-scoped');
    row[8] = '';
  },
  /Invalid tested commit/,
);
reject(
  'invalid F02 URL case scope',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-URL-001');
    row[4] = 'production network verified';
  },
  /Invalid F02 URL case scope/,
);
reject(
  'invalid F02 address case scope',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-DNS-001');
    row[4] = 'operational DNS and connection verified';
  },
  /Invalid F02 address case scope/,
);
reject(
  'invalid F02 scope case scope',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-SCOPE-001');
    row[4] = 'real connection verified';
  },
  /Invalid F02 scope case scope/,
);
reject(
  'invalid F02 grant case scope',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-GRANT-001');
    row[4] = 'real DNS socket and TLS verified';
  },
  /Invalid F02 grant case scope/,
);
reject(
  'production claim in controlled transport case',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-HTTP-001');
    row[4] = 'production isolation verified';
  },
  /Invalid F02 transport scope/,
);
reject(
  'production claim in SDK case',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-SDK-001');
    row[4] = 'browser isolation verified';
  },
  /Invalid F02 SDK scope/,
);
reject(
  'live site claim in registry case',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-REG-001');
    row[4] = 'live extraction verified';
  },
  /Invalid F02 registry scope/,
);
reject(
  'live transfer claim in routing case',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-ROUTE-001');
    row[4] = 'live transfer verified';
  },
  /Invalid F02 routing scope/,
);
reject(
  'unqualified egress claim in integration case',
  (_, c) => {
    const row = c.find((record) => record[0] === 'UDM-R1-F02-FLOW-001');
    row[4] = 'production egress verified';
  },
  /Invalid F02 integration scope/,
);
reject(
  'missing F02 integration case',
  (_, c) => {
    c.splice(
      c.findIndex((record) => record[0] === 'UDM-R1-F02-FLOW-009'),
      1,
    );
  },
  /Incomplete F02 integration catalog/,
);
console.log('Traceability verification passed.');

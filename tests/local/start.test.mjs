import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const launcher = fileURLToPath(new URL('../../scripts/start-local.mjs', import.meta.url));
test('local startup explicitly selects preview or native modes without services or unsafe credential forwarding', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'udm-local-start-'));
  const stub = join(cwd, 'npm-stub.mjs');
  const config = join(cwd, 'data/local/local.env');
  try {
    writeFileSync(
      stub,
      `console.log(JSON.stringify({ script: process.argv[3], runtime: Boolean(process.env.UDM_DATABASE_URL), migration: Boolean(process.env.UDM_MIGRATION_URL), admin: Boolean(process.env.UDM_PG_ADMIN_PASSWORD) }));`,
    );
    const run = (...args) =>
      spawnSync(process.execPath, [launcher, ...args], {
        cwd,
        env: {
          ...process.env,
          npm_execpath: stub,
          UDM_DATABASE_URL: 'inherited',
          UDM_MIGRATION_URL: 'inherited',
          UDM_PG_ADMIN_PASSWORD: 'inherited',
        },
        encoding: 'utf8',
      });
    const preview = run();
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /temporary/);
    assert.match(
      preview.stdout,
      /"script":"preview","runtime":false,"migration":false,"admin":false/,
    );
    const missing = run('--durable');
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /Cannot read/);
    assert.doesNotMatch(missing.stdout, /"script":/);
    assert.equal(run('--init').status, 0);
    const initial = readFileSync(config, 'utf8');
    assert.match(initial, /UDM_LOCAL_MASTER_KEY=[A-Za-z0-9_-]{43}/);
    assert.equal(run('--init').status, 0);
    assert.equal(readFileSync(config, 'utf8'), initial);
    assert.equal(run('--durable').status, 1);
    assert.equal(run('--migrate').status, 1);
    const filled = initial.replaceAll('REPLACE_PASSWORD', 'test-only');
    writeFileSync(config, filled);
    const durable = run('--durable');
    assert.equal(durable.status, 0, durable.stderr);
    assert.match(
      durable.stdout,
      /"script":"local:durable","runtime":true,"migration":false,"admin":false/,
    );
    const migration = run('--migrate');
    assert.equal(migration.status, 0, migration.stderr);
    assert.match(
      migration.stdout,
      /"script":"local:migrate","runtime":false,"migration":true,"admin":false/,
    );
    writeFileSync(config, filled.replace('udm_migrator:', 'udm_runtime:'));
    assert.equal(run('--migrate').status, 1);
    writeFileSync(config, filled.replaceAll('127.0.0.1', 'example.org'));
    assert.equal(run('--durable').status, 1);
    assert.equal(run('--migrate').status, 1);
    assert.equal(run('--unexpected').status, 1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const config = 'data/local/local.env';
const runtimeKeys = [
  'UDM_DATABASE_URL',
  'UDM_REDIS_URL',
  'UDM_LOCAL_OWNER_ID',
  'UDM_LOCAL_MASTER_KEY',
  'UDM_LOCAL_SPOOL',
];
const privateKeys = [
  ...runtimeKeys,
  'UDM_MIGRATION_URL',
  'UDM_PG_ADMIN_PASSWORD',
  'UDM_MIGRATOR_PASSWORD',
  'UDM_RUNTIME_PASSWORD',
  'UDM_REDIS_PASSWORD',
];
class StartupError extends Error {}
function childEnv() {
  const env = { ...process.env };
  for (const key of privateKeys) delete env[key];
  return env;
}
function run(script, env = childEnv()) {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: startup is an uncached operator command, not a Turbo task.
  const npm = process.env.npm_execpath;
  if (!npm) throw new StartupError('Run using npm run local:start.');
  const result = spawnSync(process.execPath, [npm, 'run', script], { stdio: 'inherit', env });
  if (result.error)
    throw new StartupError(`Unable to launch ${script} (${result.error.code ?? 'launch error'}).`);
  if (result.status !== 0)
    throw new StartupError(
      `${script} exited (${result.status ?? result.signal ?? 'unknown'}). See the output above.`,
    );
}

function initialize() {
  mkdirSync('data/local', { recursive: true, mode: 0o700 });
  const template = {
    UDM_MIGRATION_URL: 'postgresql://udm_migrator:REPLACE_PASSWORD@127.0.0.1:5432/udm_local',
    UDM_DATABASE_URL: 'postgresql://udm_runtime:REPLACE_PASSWORD@127.0.0.1:5432/udm_local',
    UDM_REDIS_URL: 'redis://:REPLACE_PASSWORD@127.0.0.1:6379/0',
    UDM_LOCAL_OWNER_ID: randomUUID(),
    UDM_LOCAL_MASTER_KEY: randomBytes(32).toString('base64url'),
    UDM_LOCAL_SPOOL: 'data/local/spool',
  };
  try {
    writeFileSync(
      config,
      Object.entries(template)
        .map(([key, value]) => `${key}=${value}\n`)
        .join(''),
      { mode: 0o600, flag: 'wx' },
    );
    console.log(
      `Created ${config}. Fill in your native service connection passwords and ports; keep the generated owner and key private.`,
    );
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log(`Preserved existing ${config}; no configuration was replaced.`);
  }
}
function readConfig() {
  try {
    return parseEnv(readFileSync(config, 'utf8'));
  } catch {
    throw new StartupError(
      `Cannot read ${config}. Run npm run local:start -- --init and configure native services first.`,
    );
  }
}
function databaseUrl(values, key) {
  let url;
  try {
    url = new URL(values[key]);
  } catch {
    throw new StartupError(`Missing or invalid ${key} in ${config}.`);
  }
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    url.hostname !== '127.0.0.1' ||
    !url.username ||
    !url.password ||
    decodeURIComponent(url.password) === 'REPLACE_PASSWORD' ||
    !/^\/udm_[a-zA-Z0-9_]+$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw new StartupError(`${key} must name a password-protected loopback UDM database.`);
  return url;
}
function migrate(values) {
  const migration = databaseUrl(values, 'UDM_MIGRATION_URL');
  const runtime = databaseUrl(values, 'UDM_DATABASE_URL');
  if (
    migration.hostname !== runtime.hostname ||
    (migration.port || '5432') !== (runtime.port || '5432') ||
    migration.pathname !== runtime.pathname ||
    decodeURIComponent(migration.username) === decodeURIComponent(runtime.username)
  )
    throw new StartupError(
      'Migration and runtime must use the same local UDM database with distinct roles.',
    );
  run('local:migrate', { ...childEnv(), UDM_MIGRATION_URL: migration.href });
}
function durable(values) {
  databaseUrl(values, 'UDM_DATABASE_URL');
  let redis;
  try {
    redis = new URL(values.UDM_REDIS_URL);
  } catch {
    throw new StartupError(`Missing or invalid UDM_REDIS_URL in ${config}.`);
  }
  if (
    redis.protocol !== 'redis:' ||
    redis.hostname !== '127.0.0.1' ||
    !redis.password ||
    decodeURIComponent(redis.password) === 'REPLACE_PASSWORD' ||
    !/^\/(?:0|[1-9][0-9]*)$/.test(redis.pathname) ||
    redis.search ||
    redis.hash
  )
    throw new StartupError(
      'UDM_REDIS_URL must name a password-protected native loopback Redis database.',
    );
  const missing = runtimeKeys.filter((key) => !values[key]);
  if (missing.length) throw new StartupError(`Missing configuration: ${missing.join(', ')}.`);
  const env = childEnv();
  for (const key of runtimeKeys) env[key] = values[key];
  console.log(
    'UDM durable mode: native PostgreSQL and Redis must already be running. No temporary fallback.',
  );
  run('local:durable', env);
}

try {
  const args = process.argv.slice(2);
  if (args.length === 0 || (args.length === 1 && args[0] === '--preview')) {
    console.log(
      'UDM local preview (no external services). Jobs and server-side files are temporary; user-saved downloads remain.',
    );
    run('preview');
  } else if (args.length === 1 && args[0] === '--init') {
    initialize();
  } else if (args.length === 1 && args[0] === '--migrate') {
    migrate(readConfig());
  } else if (args.length === 1 && args[0] === '--durable') {
    durable(readConfig());
  } else {
    throw new StartupError(
      'Use npm run local:start [-- --preview | --init | --migrate | --durable].',
    );
  }
} catch (error) {
  console.error(
    error instanceof StartupError
      ? error.message
      : 'Local startup failed. Check the local configuration and permissions.',
  );
  process.exitCode = 1;
}

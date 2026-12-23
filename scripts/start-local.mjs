import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const config = 'data/local/local.env';
const secret = () => randomBytes(24).toString('hex');
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error || result.status !== 0) throw new Error('Local setup command failed');
}
try {
  run('docker', ['compose', 'version']);
  mkdirSync('data/local', { recursive: true, mode: 0o700 });
  const migration = secret(),
    runtime = secret(),
    redis = secret();
  const values = {
    UDM_PG_ADMIN_PASSWORD: secret(),
    UDM_MIGRATOR_PASSWORD: migration,
    UDM_RUNTIME_PASSWORD: runtime,
    UDM_REDIS_PASSWORD: redis,
    UDM_MIGRATION_URL: `postgresql://udm_migrator:${migration}@127.0.0.1:15432/udm_local`,
    UDM_DATABASE_URL: `postgresql://udm_runtime:${runtime}@127.0.0.1:15432/udm_local`,
    UDM_REDIS_URL: `redis://:${redis}@127.0.0.1:16379/0`,
    UDM_LOCAL_OWNER_ID: randomUUID(),
    UDM_LOCAL_MASTER_KEY: randomBytes(32).toString('base64url'),
    UDM_LOCAL_SPOOL: 'data/local/spool',
  };
  try {
    writeFileSync(
      config,
      Object.entries(values)
        .map(([key, value]) => `${key}=${value}\n`)
        .join(''),
      { mode: 0o600, flag: 'wx' },
    );
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const env = { ...process.env, ...parseEnv(readFileSync(config, 'utf8')) };
  const compose = ['compose', '--env-file', config, '-f', 'compose.local.yml'];
  run('docker', [...compose, 'up', '-d', '--wait'], { env });
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: startup is an uncached operator command, not a Turbo task.
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error('Run using npm run local:start');
  run(process.execPath, [npm, 'run', 'local:migrate'], { env });
  run(
    'docker',
    [
      ...compose,
      'exec',
      '-T',
      'postgres',
      'psql',
      '-X',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'postgres',
      '-d',
      'udm_local',
      '-c',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO udm_runtime; REVOKE ALL ON TABLE _prisma_migrations FROM udm_runtime;',
    ],
    { env },
  );
  for (const key of [
    'UDM_PG_ADMIN_PASSWORD',
    'UDM_MIGRATOR_PASSWORD',
    'UDM_RUNTIME_PASSWORD',
    'UDM_REDIS_PASSWORD',
    'UDM_MIGRATION_URL',
  ])
    delete env[key];
  run(process.execPath, [npm, 'run', 'local:durable'], { env });
} catch {
  console.error(
    'Local startup stopped. Check Docker Desktop (Linux containers), port availability, migration output and preserved data/local/local.env. No data or volumes were removed.',
  );
  process.exitCode = 1;
}

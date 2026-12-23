#!/usr/bin/env bash
set -euo pipefail

# Execute only a copy of this fixture. Never inherit a database URL or Docker host.
unset DATABASE_URL DIRECT_URL PROBE_MIGRATION_URL PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD
unset REDIS_URL DOCKER_HOST DOCKER_CONTEXT
test "$(node --version)" = v26.15.0
test "$(npm --version)" = 12.2.0
work=$(mktemp -d)
postgres_id=
redis_id=
cleanup() {
  local code=$?
  trap - EXIT
  set +e
  if [[ -n "$redis_id" ]]; then docker rm -fv "$redis_id" >/dev/null || code=1; fi
  if [[ -n "$postgres_id" ]]; then docker rm -fv "$postgres_id" >/dev/null || code=1; fi
  cd / || exit 1
  rm -rf -- "$work" || code=1
  exit "$code"
}
trap cleanup EXIT
cd "$(dirname "$0")"
cp -R package.json package-lock.json prisma.config.mjs schema.prisma migrations probe.mjs "$work/"
cd "$work"
npm ci --engine-strict --ignore-scripts --include=dev --include=optional --registry=https://registry.npmjs.org
npm ls --depth=0
npm ls effect mysql2 cron-parser semver
npm audit --audit-level=high --registry=https://registry.npmjs.org
prisma() {
  node node_modules/prisma/build/index.js "$@" --config prisma.config.mjs
}
export PROBE_MIGRATION_URL=postgresql://127.0.0.1:1/qualification
prisma validate
prisma generate
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { PrismaClient } from './generated/client.ts';
import { PrismaPg } from '@prisma/adapter-pg';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
for (const target of [PrismaClient, PrismaPg, Queue, Worker, Redis]) {
  assert.equal(typeof target, 'function');
}
console.log('PASS: client generation and driver imports on', process.platform, process.arch);
JS

if [[ "${1:-}" == clients ]]; then exit 0; fi
if [[ "${1:-}" != services || $(uname -s) != Linux ]]; then
  echo 'Expected clients or services (Linux with local Docker).' >&2
  exit 2
fi
# Force a local daemon for the disposable containers.
export DOCKER_HOST=unix:///var/run/docker.sock
docker info --format '{{.ServerVersion}}'
pg_image=postgres:18.7-bookworm
redis_image=redis:8.12.2-trixie
for image in "$pg_image" "$redis_image"; do
  docker pull "$image"
  docker image inspect --format '{{index .RepoDigests 0}}' "$image"
done
secret() { node -p "require('node:crypto').randomBytes(24).toString('hex')"; }
POSTGRES_PASSWORD=$(secret)
migrator_password=$(secret)
PROBE_RUNTIME_PASSWORD=$(secret)
PROBE_REDIS_PASSWORD=$(secret)
export POSTGRES_PASSWORD PROBE_RUNTIME_PASSWORD PROBE_REDIS_PASSWORD migrator_password
postgres_id=$(docker run -d -p 127.0.0.1::5432 -e POSTGRES_PASSWORD \
  -e POSTGRES_DB=qualification "$pg_image")
unset POSTGRES_PASSWORD
redis_id=$(docker run -d -p 127.0.0.1::6379 -e PROBE_REDIS_PASSWORD "$redis_image" \
  sh -ec 'printf "requirepass %s\n" "$PROBE_REDIS_PASSWORD" > /tmp/probe.conf
    exec docker-entrypoint.sh redis-server /tmp/probe.conf --appendonly yes --appendfsync always --maxmemory-policy noeviction')

wait_for_services() {
  local i
  for i in {1..60}; do
    if docker exec "$postgres_id" pg_isready -q -h 127.0.0.1 -U postgres -d qualification &&
      docker exec "$redis_id" sh -ec 'REDISCLI_AUTH="$PROBE_REDIS_PASSWORD" redis-cli ping' | grep -qx PONG; then
      PROBE_PG_PORT=$(docker port "$postgres_id" 5432/tcp | cut -d: -f2)
      PROBE_REDIS_PORT=$(docker port "$redis_id" 6379/tcp | cut -d: -f2)
      export PROBE_PG_PORT PROBE_REDIS_PORT
      return 0
    fi
    sleep 1
  done
  echo 'FAIL: disposable services did not become ready' >&2
  return 1
}
wait_for_services
docker exec -i -e migrator_password -e PROBE_RUNTIME_PASSWORD "$postgres_id" \
  psql -X -q -v ON_ERROR_STOP=1 -U postgres -d qualification <<'SQL'
\getenv migration_secret migrator_password
\getenv runtime_secret PROBE_RUNTIME_PASSWORD
CREATE ROLE probe_migrator LOGIN PASSWORD :'migration_secret';
CREATE ROLE probe_runtime LOGIN PASSWORD :'runtime_secret';
REVOKE ALL ON DATABASE qualification FROM PUBLIC;
GRANT CONNECT ON DATABASE qualification TO probe_migrator, probe_runtime;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO probe_migrator;
GRANT USAGE ON SCHEMA public TO probe_runtime;
SQL
export PROBE_MIGRATION_URL="postgresql://probe_migrator:${migrator_password}@127.0.0.1:${PROBE_PG_PORT}/qualification"
unset migrator_password
prisma migrate deploy
prisma migrate deploy
prisma migrate status
prisma migrate diff --from-config-datasource --to-schema schema.prisma --exit-code
unset PROBE_MIGRATION_URL
echo 'PASS: migration deploy, repeat deploy, status and schema diff'
code=0
node probe.mjs crash || code=$?
if [[ $code != 42 ]]; then
  echo "FAIL: expected controlled worker exit 42, got $code" >&2
  exit 1
fi
docker restart "$postgres_id" "$redis_id" >/dev/null
wait_for_services
node probe.mjs recover
docker rm -fv "$redis_id" "$postgres_id" >/dev/null
redis_id=
postgres_id=
echo 'PASS: disposable containers and anonymous volumes removed'

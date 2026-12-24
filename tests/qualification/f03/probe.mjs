import assert from 'node:assert/strict';
import { once } from 'node:events';
import { PrismaPg } from '@prisma/adapter-pg';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { PrismaClient } from './generated/client.ts';

const host = '127.0.0.1';
const id = '1c8a1111-7446-44aa-b011-100000000001';
const generation = 9007199254740993n;
const queueName = 'udm-f03-qualification';
const payload = { schemaVersion: 1, jobId: id, generation: generation.toString() };

function port(value) {
  const n = Number(value);
  assert.ok(Number.isInteger(n) && n > 1024 && n <= 65535);
  return n;
}

function database() {
  const adapter = new PrismaPg({
    host,
    port: port(process.env.PROBE_PG_PORT),
    database: 'qualification',
    user: 'probe_runtime',
    password: process.env.PROBE_RUNTIME_PASSWORD,
    connectionTimeoutMillis: 5000,
    max: 2,
  });
  return new PrismaClient({ adapter });
}

async function checkDatabase(client) {
  const [info] = await client.$queryRaw`
    SELECT current_user AS role, current_setting('server_version_num') AS version,
           has_schema_privilege(current_user, 'public', 'CREATE') AS ddl,
           has_table_privilege(current_user, '"ProbeReceipt"', 'DELETE') AS remove
  `;
  assert.equal(info.role, 'probe_runtime');
  assert.equal(info.version, '180007');
  assert.equal(info.ddl, false);
  assert.equal(info.remove, false);
  assert.equal(await client.probeReceipt.count(), 0);
  const rollback = new Error('intentional rollback');
  await assert.rejects(
    client.$transaction(async (tx) => {
      await tx.probeReceipt.create({ data: { id, generation } });
      assert.equal(await tx.probeReceipt.count(), 1);
      throw rollback;
    }),
    (error) => error === rollback,
  );
  assert.equal(await client.probeReceipt.count(), 0);
  console.log('PASS: PostgreSQL 18.7 runtime privileges and Prisma transaction rollback');
}

async function consume(mode, connection, client, queue) {
  const recovery = mode === 'recover';
  const current = await queue.getJob(id);
  if (recovery) {
    assert.equal(await current.getState(), 'active');
    assert.equal(
      (await client.probeReceipt.findUniqueOrThrow({ where: { id } })).generation,
      generation,
    );
    console.log('PASS: unacknowledged job and committed BIGINT survived service restart');
  } else {
    assert.equal(current, undefined);
    await queue.add('probe', payload, { jobId: id });
  }

  let deliveries = 0;
  const worker = new Worker(
    queueName,
    async (job) => {
      deliveries++;
      assert.equal(job.id, id);
      assert.deepEqual(job.data, payload);
      assert.equal(job.attemptsStarted, recovery ? 2 : 1);
      const saved = await client.probeReceipt.createMany({
        data: [{ id: job.data.jobId, generation: BigInt(job.data.generation) }],
        skipDuplicates: true,
      });
      assert.equal(saved.count, recovery ? 0 : 1);
      // The first process dies after the durable write and before BullMQ can acknowledge.
      if (!recovery) process.exit(42);
      return 'recovered';
    },
    {
      connection,
      autorun: false,
      lockDuration: 3000,
      stalledInterval: 1000,
      maxStalledCount: 1,
    },
  );
  try {
    const done = once(worker, 'completed');
    const failed = once(worker, 'failed').then(() => {
      throw new Error('Probe failed');
    });
    const running = worker.run();
    const [, result] = await Promise.race([done, failed, running.then(() => [])]);
    assert.equal(result, 'recovered');
    assert.equal(deliveries, 1);
    assert.equal(await (await queue.getJob(id)).getState(), 'completed');
    assert.equal(await client.probeReceipt.count(), 1);
    console.log('PASS: BullMQ redelivery, acknowledgement and one durable receipt');
  } finally {
    await worker.close(true);
  }
}

async function main(mode) {
  assert.ok(['crash', 'recover'].includes(mode));
  assert.ok(process.env.PROBE_RUNTIME_PASSWORD && process.env.PROBE_REDIS_PASSWORD);
  const client = database();
  const connection = new Redis({
    host,
    port: port(process.env.PROBE_REDIS_PORT),
    password: process.env.PROBE_REDIS_PASSWORD,
    maxRetriesPerRequest: null,
    connectTimeout: 5000,
    retryStrategy: () => null,
  });
  const queue = new Queue(queueName, { connection });
  try {
    const server = await connection.info('server');
    assert.match(server, /^redis_version:8\.12\.2\r?$/m);
    assert.deepEqual(await connection.config('GET', 'maxmemory-policy'), [
      'maxmemory-policy',
      'noeviction',
    ]);
    assert.deepEqual(await connection.config('GET', 'appendonly'), ['appendonly', 'yes']);
    if (mode === 'crash') {
      console.log('PASS: Redis 8.12.2 with noeviction and append-only persistence');
      await checkDatabase(client);
    }
    await consume(mode, connection, client, queue);
  } finally {
    await queue.close();
    connection.disconnect();
    await client.$disconnect();
  }
}

const timer = setTimeout(() => {
  console.error('FAIL: qualification timed out');
  process.exit(1);
}, 45000);
try {
  await main(process.argv[2]);
} catch {
  console.error('FAIL: disposable service qualification');
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
}

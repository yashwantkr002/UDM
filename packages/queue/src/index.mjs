import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function parseDispatch(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).length !== 5 ||
    data.schemaVersion !== 1 ||
    typeof data.jobId !== 'string' ||
    !UUID.test(data.jobId) ||
    typeof data.eventId !== 'string' ||
    !UUID.test(data.eventId) ||
    !['extracting', 'downloading', 'finalizing'].includes(data.stage) ||
    typeof data.generation !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(data.generation) ||
    BigInt(data.generation) > 9223372036854775807n
  )
    throw new Error('INVALID_DISPATCH');
  return Object.freeze({
    schemaVersion: 1,
    jobId: data.jobId,
    eventId: data.eventId,
    stage: data.stage,
    generation: data.generation,
  });
}

/** Local Redis only. Redis is a trigger: the DB validates all durable claims. */
export async function createLocalQueue({ redisUrl, ownerId, execute }) {
  const url = new URL(redisUrl);
  if (
    !['redis:', 'rediss:'].includes(url.protocol) ||
    url.hostname !== '127.0.0.1' ||
    !url.password ||
    !UUID.test(ownerId) ||
    typeof execute !== 'function'
  )
    throw new Error('INVALID_LOCAL_QUEUE_CONFIG');
  const name = `udm-local-${ownerId}`;
  const producerConnection = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    lazyConnect: true,
    connectTimeout: 5000,
  });
  const workerConnection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    connectTimeout: 5000,
  });
  producerConnection.on('error', () => {});
  workerConnection.on('error', () => {});
  let queue, worker;
  try {
    await Promise.all([producerConnection.connect(), workerConnection.connect()]);
    queue = new Queue(name, { connection: producerConnection });
    worker = new Worker(
      name,
      async (job) => {
        const data = parseDispatch(job.data);
        if (job.id !== data.eventId) throw new Error('INVALID_DISPATCH');
        await execute(data);
      },
      { connection: workerConnection, concurrency: 1, lockDuration: 30000, maxStalledCount: 1 },
    );
    worker.on('error', () => {});
    worker.on('failed', () => {});
    await Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]);
  } catch {
    if (worker) await worker.close(true).catch(() => {});
    if (queue) await queue.close().catch(() => {});
    workerConnection.disconnect();
    producerConnection.disconnect();
    throw new Error('LOCAL_QUEUE_UNAVAILABLE');
  }
  return Object.freeze({
    async publish(input) {
      const data = parseDispatch(input);
      await queue.add('dispatch', data, {
        jobId: data.eventId,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 1,
      });
    },
    async close() {
      try {
        await worker.close();
        await queue.close();
      } finally {
        producerConnection.disconnect();
        workerConnection.disconnect();
      }
    },
  });
}

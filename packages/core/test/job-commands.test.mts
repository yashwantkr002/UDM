import { describe, expect, test } from 'vitest';
import {
  createJob,
  transitionJob,
  JobCommandService,
  type CommandRecord,
  type JobCommand,
  type JobCommandEvent,
  type JobDispatch,
  type JobState,
  type NewJob,
  type TransactionOperations,
  type UnitOfWork,
} from '@udm/core';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const input: NewJob = {
  ownerId: id(1),
  jobId: id(2),
  parentId: null,
  kind: 'download',
  stages: ['downloading'],
  deadlineAt: 100_000,
  resumable: true,
};
function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw Error(String(result.error));
  return result.value;
}
const queued = unwrap(createJob(input, 0));
const running = unwrap(
  transitionJob(
    queued,
    {
      type: 'claim',
      jobId: id(2),
      stage: 'downloading',
      generation: 1n,
      attemptId: id(3),
      workerId: 'a',
      capacityReserved: true,
    },
    0,
  ),
);
const workerGuard = {
  ownerId: id(1),
  jobId: id(2),
  stage: 'downloading',
  generation: 1n,
  status: 'running',
  version: 2n,
  attemptId: id(3),
  workerId: 'a',
  fence: 1n,
} as const;
const pauseRequested = unwrap(transitionJob(running, { type: 'pause', version: 2n }, 0));
const paused = unwrap(
  transitionJob(
    pauseRequested,
    {
      type: 'paused',
      guard: { ...workerGuard, status: 'pause_requested', version: 3n },
      verifiedCheckpointId: id(9),
    },
    0,
  ),
);
const failed = unwrap(
  transitionJob(running, { type: 'failure', guard: workerGuard, transient: false }, 0),
);

/** Serial in-memory test double, with copy-on-transaction rollback. No database guarantee. */
class MemoryUow implements UnitOfWork {
  jobs = new Map<string, JobState>();
  records = new Map<string, CommandRecord>();
  events: JobCommandEvent[] = [];
  outbox: JobDispatch[] = [];
  audits: JobCommandEvent[] = [];
  trace: string[] = [];
  allowed = true;
  retryAllowed = true;
  retryOverride: Partial<NewJob> = {};
  checkpoint: string | null = id(9);
  time = 100;
  failAt: string | null = null;
  #tail: Promise<unknown> = Promise.resolve();

  constructor(job: JobState) {
    this.jobs.set(job.jobId, job);
  }

  run<T>(work: (ops: TransactionOperations) => Promise<T>): Promise<T> {
    const task = this.#tail.then(async () => {
      const jobs = new Map(this.jobs);
      const records = new Map(this.records);
      const events = [...this.events];
      const outbox = [...this.outbox];
      const audits = [...this.audits];
      const step = (name: string) => {
        this.trace.push(name);
        if (this.failAt === name) throw Error('injected failure');
      };
      const key = (owner: string, operation: string, k: string) =>
        JSON.stringify([owner, operation, k]);
      const ops: TransactionOperations = {
        authorization: {
          canControl: async (owner, job) => {
            step('authorize');
            return this.allowed && jobs.get(job)?.ownerId === owner;
          },
        },
        idempotency: {
          lockAndRead: async (owner, operation, k) => {
            step('replay');
            return records.get(key(owner, operation, k)) ?? null;
          },
          store: async (record) => {
            step('idempotency');
            records.set(key(record.ownerId, record.action, record.key), record);
          },
        },
        jobs: {
          lock: async (_owner, job) => {
            step('lock');
            return jobs.get(job) ?? null;
          },
          verifiedResumeCheckpoint: async () => {
            step('checkpoint');
            return this.checkpoint;
          },
          prepareRetry: async () => {
            step('prepare');
            return this.retryAllowed ? { ...input, ...this.retryOverride } : null;
          },
          apply: async (before, after, _record, event) => {
            step('apply');
            if (jobs.get(before.jobId)?.version !== before.version) throw Error('stale write');
            jobs.set(after.jobId, after);
            events.push(event);
          },
          createSuccessor: async (_parent, successor, _record, event) => {
            step('successor');
            jobs.set(successor.jobId, successor);
            events.push(event);
          },
        },
        outbox: {
          append: async (dispatch) => {
            step('outbox');
            outbox.push(dispatch);
          },
        },
        audit: {
          append: async (_record, event) => {
            step('audit');
            audits.push(event);
          },
        },
        now: async () => {
          step('now');
          return this.time;
        },
      };
      const answer = await work(ops);
      step('commit');
      this.jobs = jobs;
      this.records = records;
      this.events = events;
      this.outbox = outbox;
      this.audits = audits;
      return answer;
    });
    this.#tail = task.catch(() => undefined);
    return task;
  }
}
const setup = (job: JobState = running) => {
  const db = new MemoryUow(job);
  let n = 20;
  return { db, service: new JobCommandService(db, { next: () => id(n++) }) };
};
const command = (action: JobCommand['action'], job: JobState = running): JobCommand => ({
  action,
  ownerId: job.ownerId,
  jobId: job.jobId,
  key: 'key-1',
  requestFingerprint: 'canonical-body',
  expectedVersion: job.version,
});

describe('F03.03 transactional owner commands', () => {
  test('authorization precedes replay and stale version; revoked replay leaks nothing', async () => {
    const { db, service } = setup();
    const request = command('pause');
    const accepted = await service.execute(request);
    expect(accepted).toEqual({
      ok: true,
      value: { jobId: id(2), version: 3n, status: 'pause_requested' },
    });
    expect(db.trace).toEqual([
      'authorize',
      'replay',
      'lock',
      'now',
      'apply',
      'audit',
      'idempotency',
      'commit',
    ]);
    expect(await service.execute({ ...request, expectedVersion: null })).toEqual(accepted);
    expect(db.events).toHaveLength(1);
    expect(db.records.size).toBe(1);
    db.allowed = false;
    expect(await service.execute(request)).toEqual({ ok: false, error: 'NOT_AUTHORIZED' });
    expect(db.trace.at(-1)).toBe('authorize');
  });
  test('different payload or target cannot reuse a key', async () => {
    const { db, service } = setup();
    const request = command('pause');
    await service.execute(request);
    expect(await service.execute({ ...request, requestFingerprint: 'different' })).toEqual({
      ok: false,
      error: 'KEY_CONFLICT',
    });
    const second = unwrap(createJob({ ...input, jobId: id(99) }, 0));
    db.jobs.set(second.jobId, second);
    expect(await service.execute({ ...request, jobId: second.jobId })).toEqual({
      ok: false,
      error: 'KEY_CONFLICT',
    });
  });
  test('invalid requests and missing/stale preconditions make no writes', async () => {
    const { db, service } = setup();
    const request = command('cancel');
    for (const patch of [
      { ownerId: '' },
      { jobId: '' },
      { key: '' },
      { key: 'a'.repeat(129) },
      { requestFingerprint: '' },
    ]) {
      expect(await service.execute({ ...request, ...patch })).toEqual({
        ok: false,
        error: 'INVALID_COMMAND',
      });
    }
    expect(db.trace).toEqual([]);
    expect(await service.execute({ ...request, expectedVersion: null })).toEqual({
      ok: false,
      error: 'PRECONDITION_REQUIRED',
    });
    expect(await service.execute({ ...request, expectedVersion: 1n })).toEqual({
      ok: false,
      error: 'STALE_VERSION',
    });
    expect(await service.execute({ ...request, ownerId: id(88) })).toEqual({
      ok: false,
      error: 'NOT_AUTHORIZED',
    });
    expect(db.events).toEqual([]);
    expect(db.records.size).toBe(0);
  });
  test('serialized duplicate and competing commands observe committed version', async () => {
    const { db, service } = setup();
    const request = command('pause');
    const [a, b, c] = await Promise.all([
      service.execute(request),
      service.execute(request),
      service.execute({ ...command('cancel'), key: 'key-2' }),
    ]);
    expect(a).toEqual(b);
    expect(c).toEqual({ ok: false, error: 'STALE_VERSION' });
    const current = db.jobs.get(id(2)) as JobState;
    expect(
      unwrap(await service.execute({ ...command('cancel', current), key: 'key-2' })).status,
    ).toBe('cancel_requested');
    expect(db.events).toHaveLength(2);
  });
  test('resume validates durable checkpoint and appends minimal dispatch atomically', async () => {
    const { db, service } = setup(paused);
    const request = command('resume', paused);
    db.checkpoint = null;
    expect(await service.execute(request)).toEqual({ ok: false, error: 'CHECKPOINT_REQUIRED' });
    db.checkpoint = id(9);
    expect(unwrap(await service.execute(request))).toMatchObject({ status: 'queued', version: 5n });
    expect(db.outbox).toEqual([
      {
        schemaVersion: 1,
        eventId: db.events[0]?.eventId,
        jobId: id(2),
        stage: 'downloading',
        generation: '2',
      },
    ]);
    expect(db.audits).toEqual(db.events);
  });
  test('only a failed and newly authorized job creates an immutable linked successor', async () => {
    const { db, service } = setup(failed);
    const request = command('retry', failed);
    db.retryAllowed = false;
    expect(await service.execute(request)).toEqual({ ok: false, error: 'NOT_AUTHORIZED' });
    db.retryAllowed = true;
    db.retryOverride = { ownerId: id(77) };
    expect(await service.execute(request)).toEqual({ ok: false, error: 'NOT_AUTHORIZED' });
    db.retryOverride = { kind: 'inspection' };
    expect(await service.execute(request)).toEqual({ ok: false, error: 'NOT_AUTHORIZED' });
    db.retryOverride = {};
    const first = unwrap(await service.execute(request));
    expect(first.jobId).not.toBe(failed.jobId);
    expect(db.jobs.get(first.jobId)).toMatchObject({
      parentId: failed.jobId,
      version: 1n,
      generation: 1n,
      fence: 0n,
      status: 'queued',
      failures: {},
    });
    expect(db.jobs.get(failed.jobId)).toEqual(failed);
    expect(unwrap(await service.execute(request))).toEqual(first);
    expect(db.outbox).toHaveLength(1);
    const active = setup();
    expect(await active.service.execute(command('retry'))).toEqual({
      ok: false,
      error: 'INVALID_TRANSITION',
    });
    const stopped = setup({ ...failed, status: 'cancelled' });
    expect(
      await stopped.service.execute(command('retry', { ...failed, status: 'cancelled' })),
    ).toEqual({ ok: false, error: 'INVALID_TRANSITION' });
  });
  test.each(['apply', 'outbox', 'audit', 'idempotency', 'commit'])(
    'fault at %s rolls back all staged writes',
    async (fault) => {
      const { db, service } = setup(paused);
      db.failAt = fault;
      await expect(service.execute(command('resume', paused))).rejects.toThrow('injected failure');
      expect(db.jobs.get(paused.jobId)).toEqual(paused);
      expect(db.events).toEqual([]);
      expect(db.outbox).toEqual([]);
      expect(db.audits).toEqual([]);
      expect(db.records.size).toBe(0);
      db.failAt = null;
      expect(unwrap(await service.execute(command('resume', paused))).status).toBe('queued');
      expect(db.events).toHaveLength(1);
    },
  );
  test('a caller mutating input after invocation cannot change the accepted command', async () => {
    const { service } = setup();
    const request = { ...command('pause') };
    const pending = service.execute(request);
    request.action = 'cancel';
    expect(unwrap(await pending).status).toBe('pause_requested');
  });
  test('preparation with an expired deadline is rejected', async () => {
    const { db, service } = setup(failed);
    db.retryOverride = { deadlineAt: 0 };
    expect(await service.execute(command('retry', failed))).toEqual({
      ok: false,
      error: 'DEADLINE',
    });
    expect(db.jobs.size).toBe(1);
  });
});

test('invalid injected identities cannot write a command or event', async () => {
  for (const values of [
    ['bad', id(20)],
    [id(20), 'bad'],
    [id(20), id(20)],
  ]) {
    const db = new MemoryUow(running);
    const ids = { next: () => values.shift() ?? 'unexpected' };
    const service = new JobCommandService(db, ids);
    await expect(service.execute(command('pause'))).rejects.toThrow('Invalid command identity');
    expect(db.events).toHaveLength(0);
    expect(db.jobs.get(running.jobId)).toEqual(running);
  }
});

test('rejects cross-owner or cross-action replay records even from a faulty adapter', async () => {
  const { db, service } = setup();
  const request = command('pause');
  await service.execute(request);
  const key = JSON.stringify([request.ownerId, request.action, request.key]);
  const record = db.records.get(key) as CommandRecord;
  for (const change of [{ ownerId: id(99) }, { action: 'resume' as const }]) {
    db.records.set(key, { ...record, ...change });
    expect(await service.execute(request)).toEqual({ ok: false, error: 'KEY_CONFLICT' });
  }
});

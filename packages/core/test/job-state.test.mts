import { describe, expect, test } from 'vitest';
import {
  createJob,
  transitionJob,
  pendingDispatch,
  isTerminalJob,
  JOB_TIMING,
  type JobAction,
  type JobState,
  type NewJob,
  type WorkerGuard,
  type JobStatus,
} from '@udm/core';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base: NewJob = {
  ownerId: id(1),
  jobId: id(2),
  parentId: null,
  kind: 'download',
  stages: ['downloading', 'processing', 'finalizing'],
  deadlineAt: 1_000_000,
  resumable: true,
};
function good<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw Error(String(result.error));
  return result.value;
}
const fresh = (patch: Partial<NewJob> = {}) => good(createJob({ ...base, ...patch }, 0));
const run = (job: JobState, action: JobAction, now = 0) => good(transitionJob(job, action, now));
const reject = (job: JobState, action: JobAction, error: string, now = 0) =>
  expect(transitionJob(job, action, now)).toEqual({ ok: false, error });
const claimAction = (job: JobState, n = 3): Extract<JobAction, { type: 'claim' }> => ({
  type: 'claim',
  jobId: job.jobId,
  stage: job.stage,
  generation: job.generation,
  attemptId: id(n),
  workerId: 'worker-a',
  capacityReserved: true,
});
const claim = (job = fresh(), now = 0, n = 3) => run(job, claimAction(job, n), now);
function guard(job: JobState): WorkerGuard {
  if (!job.lease) throw Error('Missing lease');
  return {
    ownerId: job.ownerId,
    jobId: job.jobId,
    stage: job.stage,
    generation: job.generation,
    version: job.version,
    status: job.status,
    attemptId: job.lease.attemptId,
    workerId: job.lease.workerId,
    fence: job.fence,
  };
}
const success = (job: JobState) =>
  ({ type: 'success', guard: guard(job), verifiedResult: true }) as const;
const fail = (job: JobState, transient = true) =>
  ({ type: 'failure', guard: guard(job), transient }) as const;
const cancel = (job: JobState) => run(job, { type: 'cancel', version: job.version });
const askPause = (job: JobState) => run(job, { type: 'pause', version: job.version });
const pause = (job: JobState) =>
  run(job, { type: 'paused', guard: guard(job), verifiedCheckpointId: id(9) });
const requeue = (job: JobState) => run(job, { type: 'retry_due' }, job.retryAt ?? 0);

describe('F03.03 job state and dispatch', () => {
  test('initial state and immutable identifiers-only dispatch', () => {
    const stages: NewJob['stages'] = ['downloading', 'finalizing'];
    const job = fresh({ stages });
    expect(job).toMatchObject({
      status: 'queued',
      generation: 1n,
      version: 1n,
      fence: 0n,
      dispatchGeneration: 1n,
    });
    expect(Object.isFrozen(job)).toBe(true);
    expect(Object.isFrozen(job.stages)).toBe(true);
    expect(pendingDispatch(job, id(8))).toEqual({
      schemaVersion: 1,
      eventId: id(8),
      jobId: id(2),
      stage: 'downloading',
      generation: '1',
    });
    expect(pendingDispatch(claim(job), id(8))).toBeNull();
  });
  test.each([
    { stages: [] },
    { ownerId: 'bad' },
    { jobId: 'bad' },
    { parentId: base.jobId },
    { parentId: 'bad' },
    { kind: 'inspection', resumable: true },
    { stages: ['downloading', 'extracting'] },
    { stages: ['processing', 'downloading'] },
    { stages: ['downloading', 'downloading'] },
  ])('rejects invalid initial plans/identities %j', (patch) => {
    expect(createJob({ ...base, ...patch } as NewJob, 0)).toEqual({
      ok: false,
      error: 'INVALID_JOB',
    });
  });
  test('rejects invalid time and expired creation', () => {
    expect(createJob({ ...base, kind: 'wrong' } as unknown as NewJob, 0)).toEqual({
      ok: false,
      error: 'INVALID_JOB',
    });
    const sparse = Array<JobState['stage']>(2);
    sparse[0] = 'downloading';
    expect(createJob({ ...base, stages: sparse }, 0)).toEqual({ ok: false, error: 'INVALID_JOB' });
    expect(createJob(base, NaN)).toEqual({ ok: false, error: 'INVALID_TIME' });
    expect(createJob({ ...base, deadlineAt: Infinity }, 0)).toEqual({
      ok: false,
      error: 'INVALID_TIME',
    });
    expect(createJob(base, base.deadlineAt)).toEqual({ ok: false, error: 'DEADLINE' });
    reject(fresh(), { type: 'expire' }, 'INVALID_TIME', -1);
  });
  test('inspection preserves distinct stages', () => {
    const j = fresh({
      kind: 'inspection',
      resumable: false,
      stages: ['validating', 'extracting', 'normalizing'],
    });
    expect(j.kind).toBe('inspection');
    expect(j.stage).toBe('validating');
    reject(claim(j), { type: 'pause', version: 2n }, 'INVALID_TRANSITION');
  });
  test('one committed claim only, capacity deferral leaves dispatch intact', () => {
    const j = fresh();
    const a = claimAction(j);
    reject(j, { ...a, capacityReserved: false }, 'CAPACITY_UNAVAILABLE');
    reject(j, { ...a, jobId: id(11) }, 'STALE_DISPATCH');
    reject(j, { ...a, stage: 'processing' }, 'STALE_DISPATCH');
    reject(j, { ...a, generation: 2n }, 'STALE_DISPATCH');
    reject(j, { ...a, attemptId: 'bad' }, 'INVALID_JOB');
    reject(j, { ...a, workerId: '' }, 'INVALID_JOB');
    reject(j, a, 'DEADLINE', j.deadlineAt);
    const claimed = claim(j);
    expect(claimed).toMatchObject({
      status: 'running',
      version: 2n,
      fence: 1n,
      dispatchGeneration: null,
      lease: { expiresAt: 60_000 },
    });
    reject(claimed, a, 'STALE_DISPATCH');
  });
  test('successful handoff keeps running and advances only dispatch generation', () => {
    const a = claim();
    reject(a, { ...success(a), verifiedResult: false }, 'INVALID_TRANSITION');
    const b = run(a, success(a));
    expect(b).toMatchObject({
      status: 'running',
      stage: 'processing',
      generation: 2n,
      version: 3n,
      fence: 1n,
      lease: null,
      dispatchGeneration: 2n,
      failures: {},
    });
    reject(b, claimAction(a), 'STALE_DISPATCH');
    reject(b, success(a), 'STALE_LEASE');
    const c = claim(b, 0, 4);
    expect(c.fence).toBe(2n);
    reject(c, success(a), 'STALE_LEASE');
    const d = claim(run(c, success(c)), 0, 5);
    const done = run(d, success(d));
    expect(done).toMatchObject({ status: 'completed', lease: null, dispatchGeneration: null });
    reject(done, { type: 'cancel', version: done.version }, 'INVALID_TRANSITION');
  });
  test.each([
    'ownerId',
    'jobId',
    'stage',
    'generation',
    'version',
    'status',
    'attemptId',
    'workerId',
    'fence',
  ] as const)('worker guard rejects wrong %s', (field) => {
    const j = claim();
    const g = guard(j);
    const wrong = typeof g[field] === 'bigint' ? 99n : 'wrong';
    reject(
      j,
      { type: 'success', verifiedResult: true, guard: { ...g, [field]: wrong } },
      'STALE_LEASE',
    );
  });
  test('heartbeat caps deadline, cannot renew at equality, and keeps public version', () => {
    expect(JOB_TIMING).toEqual({
      leaseMs: 60_000,
      heartbeatMs: 15_000,
      recoveryScanMs: 30_000,
      shutdownDrainMs: 30_000,
    });
    const j = claim(fresh({ deadlineAt: 70_000 }));
    const h = run(j, { type: 'heartbeat', guard: guard(j) }, 15_000);
    expect(h.lease?.expiresAt).toBe(70_000);
    expect(h.version).toBe(j.version);
    reject(h, { type: 'heartbeat', guard: guard(h) }, 'STALE_LEASE', 70_000);
    reject(h, success(h), 'STALE_LEASE', 70_000);
    reject(h, { type: 'recover', verifiedCheckpointId: null }, 'STALE_LEASE', 69_999);
  });
  test('pause requires live resumable download and verified checkpoint', () => {
    const j = claim();
    reject(j, { type: 'pause', version: 1n }, 'STALE_VERSION');
    reject(fresh(), { type: 'pause', version: 1n }, 'INVALID_TRANSITION');
    reject(
      claim(fresh({ resumable: false })),
      { type: 'pause', version: 2n },
      'INVALID_TRANSITION',
    );
    reject(
      claim(fresh({ stages: ['processing'] })),
      { type: 'pause', version: 2n },
      'INVALID_TRANSITION',
    );
    reject(j, { type: 'pause', version: 2n }, 'INVALID_TRANSITION', 60_000);
    const gap = run(j, success(j));
    reject(gap, { type: 'pause', version: gap.version }, 'INVALID_TRANSITION');
    const p = askPause(j);
    reject(p, success(j), 'STALE_LEASE');
    reject(p, success(p), 'INVALID_TRANSITION');
    reject(
      p,
      { type: 'paused', guard: guard(p), verifiedCheckpointId: null },
      'CHECKPOINT_REQUIRED',
    );
    reject(
      j,
      { type: 'paused', guard: guard(j), verifiedCheckpointId: id(9) },
      'INVALID_TRANSITION',
    );
    const stopped = pause(p);
    expect(stopped).toMatchObject({
      status: 'paused',
      lease: null,
      checkpointId: id(9),
      failures: {},
    });
    reject(
      stopped,
      { type: 'resume', version: stopped.version, verifiedCheckpointId: 'other' },
      'CHECKPOINT_REQUIRED',
    );
    reject(
      j,
      { type: 'resume', version: j.version, verifiedCheckpointId: id(9) },
      'INVALID_TRANSITION',
    );
    reject(
      stopped,
      { type: 'resume', version: stopped.version, verifiedCheckpointId: id(9) },
      'DEADLINE',
      stopped.deadlineAt,
    );
    expect(
      run(stopped, { type: 'resume', version: stopped.version, verifiedCheckpointId: id(9) }),
    ).toMatchObject({
      status: 'queued',
      generation: 2n,
      dispatchGeneration: 2n,
      stage: 'downloading',
    });
  });
  test('cancel wins over pause and late publication; cleanup is verified', () => {
    const j = claim();
    const p = askPause(j);
    const c = cancel(p);
    expect(c.status).toBe('cancel_requested');
    reject(c, { type: 'paused', guard: guard(p), verifiedCheckpointId: id(9) }, 'STALE_LEASE');
    reject(
      c,
      { type: 'paused', guard: guard(c), verifiedCheckpointId: id(9) },
      'INVALID_TRANSITION',
    );
    reject(c, success(c), 'INVALID_TRANSITION');
    reject(c, { type: 'cancelled', guard: guard(c), cleanupVerified: false }, 'INVALID_TRANSITION');
    reject(j, { type: 'cancelled', guard: guard(j), cleanupVerified: true }, 'INVALID_TRANSITION');
    reject(c, { type: 'cancel', version: c.version }, 'INVALID_TRANSITION');
    const finished = run(c, { type: 'cancelled', guard: guard(c), cleanupVerified: true });
    expect(finished.status).toBe('cancelled');
    const single = claim(fresh({ stages: ['downloading'] }));
    const winner = run(single, success(single));
    reject(winner, { type: 'cancel', version: winner.version }, 'INVALID_TRANSITION');
  });
  test('cancel gap requires a distinct fenced cleanup claim', () => {
    const gap = run(claim(), success(claim()));
    const c = cancel(gap);
    expect(c).toMatchObject({ dispatchGeneration: null, status: 'cancel_requested', lease: null });
    const cleanup = {
      type: 'claim_cleanup',
      attemptId: id(5),
      workerId: 'recovery',
      deadlineAt: 50_000,
    } as const;
    reject(gap, cleanup, 'INVALID_TRANSITION');
    reject(c, { ...cleanup, deadlineAt: NaN }, 'DEADLINE');
    reject(c, { ...cleanup, deadlineAt: 0 }, 'DEADLINE');
    const claimed = run(c, cleanup);
    expect(claimed.lease).toMatchObject({ purpose: 'cleanup', fence: 2n });
    reject(claimed, cleanup, 'INVALID_TRANSITION');
    expect(
      run(claimed, { type: 'cancelled', guard: guard(claimed), cleanupVerified: true }).status,
    ).toBe('cancelled');
  });
  test('retries accumulate across a verified pause and resume', () => {
    const j = claim();
    const wait = run(j, fail(j));
    expect(wait).toMatchObject({
      status: 'retry_wait',
      retryAt: 5000,
      failures: { downloading: 1 },
      dispatchGeneration: null,
    });
    reject(wait, { type: 'retry_due' }, 'INVALID_TRANSITION', 4999);
    reject(fresh(), { type: 'retry_due' }, 'INVALID_TRANSITION');
    const second = claim(requeue(wait), 5000, 4);
    expect(second.fence).toBe(2n);
    const stopped = pause(askPause(second));
    const resumed = run(stopped, {
      type: 'resume',
      version: stopped.version,
      verifiedCheckpointId: id(9),
    });
    const third = claim(resumed, 5000, 5);
    const wait2 = run(third, fail(third), 5000);
    expect(wait2.retryAt).toBe(15000);
    const fourth = claim(requeue(wait2), 15000, 6);
    expect(run(fourth, fail(fourth), 15000)).toMatchObject({
      status: 'failed',
      incident: 'execution_exhausted',
      failures: { downloading: 3 },
    });
  });
  test('processing budget is two and permanent failure stops immediately', () => {
    const j = claim(fresh({ stages: ['processing'] }));
    const b = claim(requeue(run(j, fail(j))), 5000, 4);
    expect(run(b, fail(b), 5000)).toMatchObject({ status: 'failed', failures: { processing: 2 } });
    expect(run(j, fail(j, false))).toMatchObject({ status: 'failed', failures: { processing: 1 } });
    const short = claim(fresh({ deadlineAt: 4000 }));
    expect(run(short, fail(short))).toMatchObject({ status: 'failed', lease: null });
  });
  test('expiry is admissible only for queued, paused and retry wait', () => {
    const j = fresh();
    const p = pause(askPause(claim()));
    const w = run(claim(), fail(claim()));
    for (const state of [j, p, w]) {
      expect(cancel(state).status).toBe('cancelled');
      expect(run(state, { type: 'expire' }, state.deadlineAt).status).toBe('expired');
      reject(state, { type: 'expire' }, 'INVALID_TRANSITION', state.deadlineAt - 1);
    }
    reject(claim(), { type: 'expire' }, 'INVALID_TRANSITION', base.deadlineAt);
    expect(run(w, { type: 'retry_due' }, base.deadlineAt).status).toBe('expired');
    for (const terminal of ['completed', 'failed', 'cancelled', 'expired'] as JobStatus[]) {
      expect(isTerminalJob(terminal)).toBe(true);
      reject({ ...j, status: terminal }, { type: 'expire' }, 'INVALID_TRANSITION', base.deadlineAt);
    }
    expect(isTerminalJob('paused')).toBe(false);
  });
  test('expired lease recovery fences out the worker and respects recovery ceiling', () => {
    const j = claim();
    const lost = run(j, { type: 'recover', verifiedCheckpointId: null }, 60_000);
    expect(lost).toMatchObject({
      status: 'retry_wait',
      recoveries: 1,
      lease: null,
      failures: { downloading: 1 },
    });
    const b = claim(requeue(lost), 65_000, 4);
    reject(b, success(j), 'STALE_LEASE', 65_000);
    const c = { ...b, recoveries: 2 };
    expect(run(c, { type: 'recover', verifiedCheckpointId: null }, 125_000)).toMatchObject({
      status: 'failed',
      recoveries: 3,
    });
    reject(fresh(), { type: 'recover', verifiedCheckpointId: null }, 'STALE_LEASE');
  });
  test('pause recovery verifies a checkpoint or fails; cancel recovery never publishes', () => {
    const p = askPause(claim());
    const recover = { type: 'recover', verifiedCheckpointId: id(9) } as const;
    expect(run(p, recover, 60_000)).toMatchObject({
      status: 'paused',
      recoveries: 1,
      checkpointId: id(9),
    });
    expect(run(p, { ...recover, verifiedCheckpointId: null }, 60_000)).toMatchObject({
      status: 'failed',
      incident: 'checkpoint_unavailable',
    });
    expect(run({ ...p, recoveries: 2 }, recover, 60_000).status).toBe('failed');
    const c = cancel(p);
    const recovered = run(c, recover, 60_000);
    expect(recovered).toMatchObject({
      status: 'cancel_requested',
      lease: null,
      checkpointId: null,
    });
    const exhausted = run({ ...c, recoveries: 2 }, recover, 60_000);
    expect(exhausted).toMatchObject({ status: 'cancel_requested', incident: 'cleanup_exhausted' });
    reject(
      exhausted,
      { type: 'claim_cleanup', attemptId: id(9), workerId: 'b', deadlineAt: 80_000 },
      'RECOVERY_EXHAUSTED',
      60_000,
    );
    expect(run(c, fail(c, false))).toMatchObject({
      status: 'cancel_requested',
      incident: 'cleanup_exhausted',
    });
  });
  test('shutdown relinquish observes existing user intent without inventing commands', () => {
    const r = claim();
    expect(
      run(r, { type: 'relinquish', guard: guard(r), verifiedCheckpointId: null }),
    ).toMatchObject({ status: 'retry_wait', recoveries: 1 });
    const p = askPause(r);
    expect(
      run(p, { type: 'relinquish', guard: guard(p), verifiedCheckpointId: id(9) }).status,
    ).toBe('paused');
    const c = cancel(p);
    expect(run(c, { type: 'relinquish', guard: guard(c), verifiedCheckpointId: null }).status).toBe(
      'cancel_requested',
    );
  });
  test('BIGINT boundaries stop instead of overflowing durable counters', () => {
    const max = 9_223_372_036_854_775_807n;
    const j = fresh();
    reject({ ...j, version: max }, { type: 'cancel', version: max }, 'COUNTER_EXHAUSTED');
    reject({ ...j, fence: max }, claimAction(j), 'COUNTER_EXHAUSTED');
    const r = { ...claim(), generation: max };
    reject(r, success(r), 'COUNTER_EXHAUSTED');
    expect(
      pendingDispatch({ ...j, dispatchGeneration: 9_007_199_254_740_993n }, id(7))?.generation,
    ).toBe('9007199254740993');
  });
});

test('an unclaimed handoff cannot remain running beyond its deadline', () => {
  const j = claim();
  const gap = run(j, success(j));
  reject(gap, { type: 'expire' }, 'INVALID_TRANSITION', gap.deadlineAt - 1);
  expect(run(gap, { type: 'expire' }, gap.deadlineAt)).toMatchObject({
    status: 'failed',
    dispatchGeneration: null,
    incident: 'deadline_exhausted',
  });
});

test('permanent retry preflight is conditional on the same retry wait generation and version', () => {
  const j = claim();
  const waiting = run(j, fail(j));
  const action = {
    type: 'reject_retry',
    expectedVersion: waiting.version,
    expectedGeneration: waiting.generation,
  } as const;
  reject(j, action, 'INVALID_TRANSITION');
  reject(waiting, { ...action, expectedVersion: 1n }, 'STALE_VERSION');
  reject(waiting, { ...action, expectedGeneration: 2n }, 'STALE_VERSION');
  expect(run(waiting, action)).toMatchObject({
    status: 'failed',
    failures: { downloading: 1 },
    incident: 'execution_permanent',
  });
});

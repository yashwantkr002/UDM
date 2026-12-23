import { err, ok, type Result } from '@udm/contracts';

export type JobKind = 'inspection' | 'download';
export type JobStatus =
  | 'queued'
  | 'running'
  | 'retry_wait'
  | 'pause_requested'
  | 'paused'
  | 'cancel_requested'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

const inspectionStages = [
  'validating',
  'resolving_extractor',
  'extracting',
  'normalizing',
  'finalizing',
] as const;
const downloadStages = [
  'preparing_download',
  'downloading',
  'processing',
  'verifying',
  'finalizing',
] as const;
export type JobStage = (typeof inspectionStages)[number] | (typeof downloadStages)[number];

export interface JobIdentity {
  readonly ownerId: string;
  readonly jobId: string;
  readonly kind: JobKind;
}
export interface JobLease {
  readonly attemptId: string;
  readonly workerId: string;
  readonly fence: bigint;
  readonly purpose: 'execution' | 'cleanup';
  readonly expiresAt: number;
  readonly deadlineAt: number;
}
export interface JobState extends JobIdentity {
  readonly parentId: string | null;
  readonly stages: readonly JobStage[];
  readonly stageIndex: number;
  readonly stage: JobStage;
  readonly status: JobStatus;
  readonly version: bigint;
  readonly generation: bigint;
  readonly fence: bigint;
  readonly dispatchGeneration: bigint | null;
  readonly lease: JobLease | null;
  readonly deadlineAt: number;
  readonly resumable: boolean;
  readonly checkpointId: string | null;
  readonly failures: Readonly<Partial<Record<JobStage, number>>>;
  readonly recoveries: number;
  readonly retryAt: number | null;
  readonly incident:
    | 'execution_exhausted'
    | 'cleanup_exhausted'
    | 'execution_permanent'
    | 'deadline_exhausted'
    | 'checkpoint_unavailable'
    | null;
}
export interface NewJob extends JobIdentity {
  readonly parentId: string | null;
  // A trusted orchestration plan, not the public download-plan DTO (CR-004).
  readonly stages: readonly JobStage[];
  readonly deadlineAt: number;
  readonly resumable: boolean;
}
export type JobError =
  | 'INVALID_JOB'
  | 'INVALID_TIME'
  | 'STALE_VERSION'
  | 'STALE_DISPATCH'
  | 'STALE_LEASE'
  | 'DEADLINE'
  | 'INVALID_TRANSITION'
  | 'CAPACITY_UNAVAILABLE'
  | 'CHECKPOINT_REQUIRED'
  | 'COUNTER_EXHAUSTED'
  | 'RECOVERY_EXHAUSTED';

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isJobId = (value: string): boolean => uuidV4.test(value);
const maxCounter = 9_223_372_036_854_775_807n;
export const JOB_TIMING = Object.freeze({
  leaseMs: 60_000,
  heartbeatMs: 15_000,
  recoveryScanMs: 30_000,
  shutdownDrainMs: 30_000,
});
const validTime = (ms: number) =>
  Number.isSafeInteger(ms) && ms >= 0 && ms <= 8_640_000_000_000_000;
export const isTerminalJob = (status: JobStatus): boolean =>
  status === 'completed' || status === 'failed' || status === 'cancelled' || status === 'expired';

export function createJob(input: NewJob, now: number): Result<JobState, JobError> {
  if (!validTime(now) || !validTime(input.deadlineAt)) return err('INVALID_TIME');
  if (input.deadlineAt <= now) return err('DEADLINE');
  const order: readonly JobStage[] =
    input.kind === 'inspection' ? inspectionStages : downloadStages;
  const first = input.stages[0];
  if (
    !first ||
    (input.kind !== 'inspection' && input.kind !== 'download') ||
    !isJobId(input.jobId) ||
    !isJobId(input.ownerId) ||
    input.parentId === input.jobId ||
    (input.parentId !== null && !isJobId(input.parentId)) ||
    (input.kind === 'inspection' && input.resumable) ||
    Array.from(input.stages).some(
      (stage, i) =>
        order.indexOf(stage) < 0 ||
        (i > 0 && order.indexOf(stage) <= order.indexOf(input.stages[i - 1] as JobStage)),
    )
  ) {
    return err('INVALID_JOB');
  }
  return ok(
    Object.freeze({
      jobId: input.jobId,
      ownerId: input.ownerId,
      kind: input.kind,
      parentId: input.parentId,
      deadlineAt: input.deadlineAt,
      resumable: input.resumable,
      stages: Object.freeze([...input.stages]),
      stageIndex: 0,
      stage: first,
      status: 'queued',
      version: 1n,
      generation: 1n,
      fence: 0n,
      dispatchGeneration: 1n,
      lease: null,
      checkpointId: null,
      failures: Object.freeze({}),
      recoveries: 0,
      retryAt: null,
      incident: null,
    }),
  );
}

export interface WorkerGuard {
  readonly ownerId: string;
  readonly jobId: string;
  readonly stage: JobStage;
  readonly generation: bigint;
  readonly version: bigint;
  readonly status: JobStatus;
  readonly attemptId: string;
  readonly workerId: string;
  readonly fence: bigint;
}
export type OwnerAction = 'pause' | 'resume' | 'cancel' | 'retry';
export type JobAction =
  | {
      readonly type: 'claim';
      readonly jobId: string;
      readonly stage: JobStage;
      readonly generation: bigint;
      readonly attemptId: string;
      readonly workerId: string;
      readonly capacityReserved: boolean;
    }
  | {
      readonly type: 'claim_cleanup';
      readonly attemptId: string;
      readonly workerId: string;
      readonly deadlineAt: number;
    }
  | { readonly type: 'pause' | 'cancel'; readonly version: bigint }
  | {
      readonly type: 'resume';
      readonly version: bigint;
      readonly verifiedCheckpointId: string | null;
    }
  | { readonly type: 'heartbeat'; readonly guard: WorkerGuard }
  | { readonly type: 'success'; readonly guard: WorkerGuard; readonly verifiedResult: boolean }
  | {
      readonly type: 'paused';
      readonly guard: WorkerGuard;
      readonly verifiedCheckpointId: string | null;
    }
  | { readonly type: 'cancelled'; readonly guard: WorkerGuard; readonly cleanupVerified: boolean }
  | { readonly type: 'failure'; readonly guard: WorkerGuard; readonly transient: boolean }
  | {
      readonly type: 'relinquish';
      readonly guard: WorkerGuard;
      readonly verifiedCheckpointId: string | null;
    }
  | { readonly type: 'recover'; readonly verifiedCheckpointId: string | null }
  | {
      readonly type: 'reject_retry';
      readonly expectedVersion: bigint;
      readonly expectedGeneration: bigint;
    }
  | { readonly type: 'retry_due' | 'expire' };

type Change = Result<JobState, JobError>;

// Pure aggregate functions. Persistence must apply a guarded compare-and-set under
// the job lock, close attempts, manage reservations and append events atomically.
function change(job: JobState, delta: Partial<JobState>): Change {
  if (job.version >= maxCounter) return err('COUNTER_EXHAUSTED');
  return ok(Object.freeze({ ...job, ...delta, version: job.version + 1n }));
}
function schedule(job: JobState, delta: Partial<JobState>): Change {
  if (job.generation >= maxCounter) return err('COUNTER_EXHAUSTED');
  const generation = job.generation + 1n;
  return change(job, {
    ...delta,
    generation,
    dispatchGeneration: generation,
    lease: null,
    retryAt: null,
  });
}
function close(job: JobState, status: JobStatus, delta: Partial<JobState> = {}): Change {
  return change(job, { ...delta, status, lease: null, dispatchGeneration: null, retryAt: null });
}
function guarded(job: JobState, guard: WorkerGuard, now: number): boolean {
  const lease = job.lease;
  return (
    lease !== null &&
    lease.expiresAt > now &&
    job.ownerId === guard.ownerId &&
    job.jobId === guard.jobId &&
    job.stage === guard.stage &&
    job.generation === guard.generation &&
    job.version === guard.version &&
    job.status === guard.status &&
    lease.attemptId === guard.attemptId &&
    lease.workerId === guard.workerId &&
    lease.fence === guard.fence &&
    job.fence === guard.fence
  );
}
function leaseClaim(
  job: JobState,
  now: number,
  attemptId: string,
  workerId: string,
  purpose: JobLease['purpose'],
  deadlineAt: number,
): Change {
  if (!isJobId(attemptId) || !workerId) return err('INVALID_JOB');
  if (job.fence >= maxCounter) return err('COUNTER_EXHAUSTED');
  const fence = job.fence + 1n;
  return change(job, {
    status: purpose === 'cleanup' ? 'cancel_requested' : 'running',
    fence,
    dispatchGeneration: null,
    lease: Object.freeze({
      attemptId,
      workerId,
      purpose,
      fence,
      deadlineAt,
      expiresAt: Math.min(deadlineAt, now + JOB_TIMING.leaseMs),
    }),
  });
}

function claim(job: JobState, action: Extract<JobAction, { type: 'claim' }>, now: number): Change {
  if (
    (job.status !== 'queued' && job.status !== 'running') ||
    job.lease ||
    job.dispatchGeneration !== job.generation ||
    job.generation !== action.generation ||
    job.jobId !== action.jobId ||
    job.stage !== action.stage
  )
    return err('STALE_DISPATCH');
  if (now >= job.deadlineAt) return err('DEADLINE');
  if (!action.capacityReserved) return err('CAPACITY_UNAVAILABLE');
  return leaseClaim(job, now, action.attemptId, action.workerId, 'execution', job.deadlineAt);
}

function ownerCommand(
  job: JobState,
  action: Extract<JobAction, { version: bigint }>,
  now: number,
): Change {
  if (action.version !== job.version) return err('STALE_VERSION');
  switch (action.type) {
    case 'pause':
      if (
        job.status !== 'running' ||
        job.kind !== 'download' ||
        job.stage !== 'downloading' ||
        !job.resumable ||
        !job.lease ||
        job.lease.expiresAt <= now
      )
        return err('INVALID_TRANSITION');
      return change(job, { status: 'pause_requested' });
    case 'resume':
      if (job.status !== 'paused') return err('INVALID_TRANSITION');
      if (now >= job.deadlineAt) return err('DEADLINE');
      if (!job.checkpointId || action.verifiedCheckpointId !== job.checkpointId)
        return err('CHECKPOINT_REQUIRED');
      return schedule(job, { status: 'queued' });
    case 'cancel':
      if (job.status === 'queued' || job.status === 'retry_wait' || job.status === 'paused')
        return close(job, 'cancelled');
      if (job.status === 'running' || job.status === 'pause_requested')
        return change(job, { status: 'cancel_requested', dispatchGeneration: null });
      return err('INVALID_TRANSITION');
  }
}
function failed(job: JobState, now: number, transient: boolean, recovery: boolean): Change {
  const count = (job.failures[job.stage] ?? 0) + 1;
  const recoveries = job.recoveries + (recovery ? 1 : 0);
  const failures = Object.freeze({ ...job.failures, [job.stage]: count });
  const limit = job.stage === 'processing' ? 2 : 3;
  const retryAt = now + Math.min(300_000, 5_000 * 2 ** (count - 1));
  const exhausted = count >= limit || recoveries >= 3;
  const delta = { failures, recoveries };
  if (job.status === 'cancel_requested') {
    return close(job, 'cancel_requested', {
      ...delta,
      incident: exhausted || !transient ? 'cleanup_exhausted' : null,
    });
  }
  if (job.status === 'running' && transient && !exhausted && retryAt < job.deadlineAt) {
    return change(job, {
      ...delta,
      status: 'retry_wait',
      lease: null,
      dispatchGeneration: null,
      retryAt,
    });
  }
  return close(job, 'failed', {
    ...delta,
    incident: !transient
      ? 'execution_permanent'
      : exhausted
        ? 'execution_exhausted'
        : job.status === 'pause_requested'
          ? 'checkpoint_unavailable'
          : 'deadline_exhausted',
  });
}

function abandon(job: JobState, checkpoint: string | null, now: number): Change {
  if (job.status === 'pause_requested' && checkpoint) {
    // Recovery consumed an abandoned try, but a verified checkpoint takes
    // precedence over execution retry. The durable adapter validates its identity.
    const count = (job.failures[job.stage] ?? 0) + 1;
    const recoveries = job.recoveries + 1;
    const delta = { failures: Object.freeze({ ...job.failures, [job.stage]: count }), recoveries };
    if (count >= 3 || recoveries >= 3)
      return close(job, 'failed', { ...delta, incident: 'execution_exhausted' });
    return close(job, 'paused', { ...delta, checkpointId: checkpoint });
  }
  return failed(job, now, true, true);
}

function workerAction(
  job: JobState,
  action: Extract<JobAction, { guard: WorkerGuard }>,
  now: number,
): Change {
  if (!guarded(job, action.guard, now) || !job.lease) return err('STALE_LEASE');
  switch (action.type) {
    case 'heartbeat':
      return ok(
        Object.freeze({
          ...job,
          lease: Object.freeze({
            ...job.lease,
            expiresAt: Math.min(job.lease.deadlineAt, now + JOB_TIMING.leaseMs),
          }),
        }),
      );
    case 'success': {
      if (job.status !== 'running' || !action.verifiedResult) return err('INVALID_TRANSITION');
      const next = job.stages[job.stageIndex + 1];
      if (!next) return close(job, 'completed');
      return schedule(job, { stage: next, stageIndex: job.stageIndex + 1, checkpointId: null });
    }
    case 'paused':
      if (job.status !== 'pause_requested') return err('INVALID_TRANSITION');
      if (!action.verifiedCheckpointId) return err('CHECKPOINT_REQUIRED');
      return close(job, 'paused', { checkpointId: action.verifiedCheckpointId });
    case 'cancelled':
      if (job.status !== 'cancel_requested' || !action.cleanupVerified)
        return err('INVALID_TRANSITION');
      return close(job, 'cancelled');
    case 'failure':
      return failed(job, now, action.transient, false);
    case 'relinquish':
      return abandon(job, action.verifiedCheckpointId, now);
  }
}

/** Time is the trusted transaction guard instant, supplied by the adapter. */
export function transitionJob(job: JobState, action: JobAction, now: number): Change {
  if (!validTime(now)) return err('INVALID_TIME');
  if (isTerminalJob(job.status)) return err('INVALID_TRANSITION');
  switch (action.type) {
    case 'claim':
      return claim(job, action, now);
    case 'claim_cleanup':
      if (job.status !== 'cancel_requested' || job.lease) return err('INVALID_TRANSITION');
      if (job.incident === 'cleanup_exhausted' || job.recoveries >= 3)
        return err('RECOVERY_EXHAUSTED');
      if (!validTime(action.deadlineAt) || action.deadlineAt <= now) return err('DEADLINE');
      return leaseClaim(job, now, action.attemptId, action.workerId, 'cleanup', action.deadlineAt);
    case 'pause':
    case 'resume':
    case 'cancel':
      return ownerCommand(job, action, now);
    case 'heartbeat':
    case 'success':
    case 'paused':
    case 'cancelled':
    case 'failure':
    case 'relinquish':
      return workerAction(job, action, now);
    case 'recover':
      if (!job.lease || job.lease.expiresAt > now) return err('STALE_LEASE');
      return abandon(job, action.verifiedCheckpointId, now);
    case 'retry_due':
      if (job.status !== 'retry_wait' || job.retryAt === null || job.retryAt > now)
        return err('INVALID_TRANSITION');
      if (now >= job.deadlineAt) return close(job, 'expired');
      return schedule(job, { status: 'queued' });
    case 'reject_retry':
      if (job.status !== 'retry_wait') return err('INVALID_TRANSITION');
      if (job.version !== action.expectedVersion || job.generation !== action.expectedGeneration)
        return err('STALE_VERSION');
      return close(job, 'failed', { incident: 'execution_permanent' });
    case 'expire':
      if (
        now >= job.deadlineAt &&
        job.status === 'running' &&
        !job.lease &&
        job.dispatchGeneration !== null
      ) {
        return close(job, 'failed', { incident: 'deadline_exhausted' });
      }
      if (
        now < job.deadlineAt ||
        (job.status !== 'queued' && job.status !== 'retry_wait' && job.status !== 'paused')
      )
        return err('INVALID_TRANSITION');
      return close(job, 'expired');
  }
}

/** Identifiers only. Publication may be repeated for the same durable event. */
export interface JobDispatch {
  readonly schemaVersion: 1;
  readonly eventId: string;
  readonly jobId: string;
  readonly stage: JobStage;
  readonly generation: string;
}
export function pendingDispatch(job: JobState, eventId: string): JobDispatch | null {
  if (job.dispatchGeneration === null) return null;
  return Object.freeze({
    schemaVersion: 1,
    eventId,
    jobId: job.jobId,
    stage: job.stage,
    generation: job.dispatchGeneration.toString(),
  });
}

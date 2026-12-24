import { randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../dist/generated/client.ts';
import { analyzeUrl, createJob, isTerminalJob, pendingDispatch, transitionJob } from '@udm/core';
import { createEnvelopeCodec } from './envelopes.mjs';

export class LocalDatabaseError extends Error {
  constructor(code, status = 409) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
const fail = (code, status) => {
  throw new LocalDatabaseError(code, status);
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HEX = /^[0-9a-f]{64}$/;
const MAX_BYTES = 2147483648;
const OUTSTANDING = 20n;
const CHECKPOINT_INTERVAL = 4194304;
const STORAGE = 2147483648n; // bounded durable installation storage quota
const TTL = 15 * 60_000;
const DEADLINE = 15 * 60_000;
const ASSET_TTL = 24 * 60 * 60_000;
const LIMITS = { admission: OUTSTANDING, execution: 1n, storage_bytes: STORAGE };
const date = (n) => new Date(n);
const id = () => randomUUID();
const millis = (t) => t?.getTime() ?? null;
const value = (r) => (r.ok ? r.value : fail(typeof r.error === 'string' ? r.error : r.error.code));
const dbNull = Prisma.DbNull;
const uuid = (v) => typeof v === 'string' && UUID.test(v);
const cleanCode = (v) =>
  typeof v === 'string' && /^[A-Z_]{1,64}$/.test(v) ? v : 'OPERATION_FAILED';

function state(row) {
  return Object.freeze({
    jobId: row.id,
    ownerId: row.ownerId,
    kind: row.kind,
    parentId: null,
    stages: row.stages,
    stageIndex: row.stageIndex,
    stage: row.stage,
    status: row.status,
    version: row.version,
    generation: row.generation,
    fence: row.fence,
    dispatchGeneration: row.dispatchGeneration,
    deadlineAt: millis(row.deadlineAt),
    resumable: row.kind === 'download',
    checkpointId: row.checkpointId ?? null,
    failures: row.failures,
    recoveries: row.recoveries,
    retryAt: millis(row.retryAt),
    incident: row.incident,
    lease: row.lease
      ? {
          attemptId: row.lease.attemptId,
          workerId: row.lease.workerId,
          fence: row.lease.fence,
          expiresAt: millis(row.lease.expiresAt),
          deadlineAt: millis(row.lease.deadlineAt),
          purpose: 'execution',
        }
      : null,
  });
}
function columns(job) {
  return {
    status: job.status,
    stage: job.stage,
    stageIndex: job.stageIndex,
    version: job.version,
    generation: job.generation,
    fence: job.fence,
    dispatchGeneration: job.dispatchGeneration,
    failures: job.failures,
    recoveries: job.recoveries,
    retryAt: job.retryAt === null ? null : date(job.retryAt),
    incident: job.incident,
    checkpointId: isTerminalJob(job.status) ? null : job.checkpointId,
  };
}
const guard = (job) => ({
  ownerId: job.ownerId,
  jobId: job.jobId,
  stage: job.stage,
  generation: job.generation,
  version: job.version,
  status: job.status,
  attemptId: job.lease.attemptId,
  workerId: job.lease.workerId,
  fence: job.fence,
});
const publicState = (job, row = {}) => ({
  id: job.jobId,
  type: job.kind,
  status: job.status,
  stage: job.stage,
  version: job.version.toString(),
  createdAt: millis(row.createdAt),
  label: row.label ?? (job.kind === 'inspection' ? 'Inspect media' : 'MP4 download'),
  error: row.error ?? null,
  inspection: null,
  asset: null,
  transfer: null,
});

function checkedCandidate(result) {
  if (
    !result ||
    !['demo', 'direct', 'site'].includes(result.route) ||
    typeof result.title !== 'string' ||
    result.title.length > 128 ||
    !Array.isArray(result.formats) ||
    result.formats.length < 1 ||
    result.formats.length > 256
  )
    fail('INVALID_MEDIA');
  const formats = result.formats.map((f) => {
    const parsed = analyzeUrl(f.source);
    if (
      !parsed.ok ||
      parsed.value.requestUrl !== f.source ||
      !['demo', 'direct', 'site'].includes(f.kind) ||
      f.kind !== result.route ||
      !Number.isSafeInteger(f.bytes) ||
      f.bytes < 1 ||
      f.bytes > MAX_BYTES ||
      !HEX.test(f.digest) ||
      typeof f.label !== 'string' ||
      !/^(Original|[1-9][0-9]{1,3}p)$/.test(f.label) ||
      !(
        (f.width === null && f.height === null) ||
        (Number.isSafeInteger(f.width) &&
          f.width > 0 &&
          Number.isSafeInteger(f.height) &&
          f.height > 0)
      )
    )
      fail('INVALID_MEDIA');
    return {
      source: f.source,
      kind: f.kind,
      label: f.label,
      width: f.width,
      height: f.height,
      bytes: f.bytes,
      digest: f.digest,
    };
  });
  return { title: result.title, route: result.route, formats };
}

/** Single-installation candidate; all writes scoped to a verified owner. No raw DB handle exported. */
export function createLocalDatabase({ connectionString, ownerId, masterKey }) {
  const uri = new URL(connectionString);
  if (
    !['postgresql:', 'postgres:'].includes(uri.protocol) ||
    uri.hostname !== '127.0.0.1' ||
    !uri.password ||
    !uri.pathname.startsWith('/udm_') ||
    uri.query ||
    uri.search ||
    uri.hash
  )
    fail('INVALID_LOCAL_DATABASE', 400);
  if (!uuid(ownerId)) fail('INVALID_LOCAL_OWNER', 400);
  const codec = createEnvelopeCodec(masterKey, ownerId);
  const adapter = new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
  const db = new PrismaClient({ adapter });
  const workerId = id();
  let registered = false;

  // ESRCH alone proves the PID no longer exists in this local OS context.
  // Permission failures and PID reuse keep the old run fenced/charged.
  function processAbsent(pid) {
    try {
      process.kill(pid, 0);
      return false;
    } catch (e) {
      return e.code === 'ESRCH';
    }
  }
  async function activeWorker(tx) {
    return tx.localWorkerRun.findFirst({ where: { ownerId, retiredAt: null } });
  }
  async function requireWorker(tx) {
    const active = await activeWorker(tx);
    if (active?.id !== workerId || !registered) fail('WORKER_NOT_REGISTERED');
  }
  function checkedCheckpoint(cp, artifact, plan) {
    if (
      !cp ||
      cp.planId !== plan.id ||
      cp.revision !== plan.revision.toString() ||
      cp.expectedDigest !== artifact.digest ||
      cp.expectedBytes !== Number(artifact.bytes) ||
      !Number.isSafeInteger(cp.offset) ||
      cp.offset < CHECKPOINT_INTERVAL ||
      cp.offset >= Number(artifact.bytes) ||
      cp.offset % CHECKPOINT_INTERVAL !== 0 ||
      typeof cp.etag !== 'string' ||
      !/^"[\x21\x23-\x7e]{1,128}"$/.test(cp.etag) ||
      typeof cp.prefixDigest !== 'string' ||
      !HEX.test(cp.prefixDigest)
    )
      fail('INVALID_CHECKPOINT');
    return { offset: cp.offset, etag: cp.etag, prefixDigest: cp.prefixDigest };
  }

  function verifiedCheckpoint(artifact, plan, instant) {
    if (
      !artifact?.checkpointEnvelope ||
      !plan?.envelope ||
      millis(plan.expiresAt) <= instant ||
      artifact.bytes !== plan.expectedBytes ||
      artifact.digest !== plan.digest
    )
      return null;
    try {
      return checkedCheckpoint(
        codec.open(artifact.id, 'checkpoint', artifact.checkpointEnvelope),
        artifact,
        plan,
      );
    } catch {
      return null;
    }
  }
  async function currentCheckpoint(tx, r, before, instant) {
    if (!before.lease || before.stage !== 'downloading') return null;
    const artifact = await tx.artifact.findFirst({
      where: {
        ownerId,
        jobId: r.id,
        attemptId: before.lease.attemptId,
        fence: before.fence,
        status: 'staged',
        storageReservation: { status: 'held' },
      },
    });
    return verifiedCheckpoint(artifact, r.plan, instant) ? artifact : null;
  }

  async function clock(tx) {
    const [r] = await tx.$queryRaw`SELECT clock_timestamp() AS instant`;
    return r.instant.getTime();
  }
  async function owner(tx) {
    const rows =
      await tx.$queryRaw`SELECT id, kind, status, key_check FROM owners WHERE id = ${ownerId}::uuid FOR UPDATE`;
    const r = rows[0];
    if (
      r?.kind !== 'local_device' ||
      r.status !== 'active' ||
      !timingSafeEqual(Buffer.from(r.key_check), Buffer.from(codec.keyCheck))
    )
      fail('OWNER_NOT_AUTHORIZED', 403);
  }
  async function transaction(work) {
    // Retry only explicit transaction-aborted conflicts. Ambiguous commit is not
    // inferred to be rollback: callers can replay the same durable receipt/key.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await db.$transaction(
          async (tx) => {
            await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
            await tx.$executeRaw`SET LOCAL statement_timeout = '10s'`;
            await owner(tx);
            return work(tx);
          },
          { isolationLevel: 'ReadCommitted', maxWait: 5000, timeout: 15000 },
        );
      } catch (e) {
        if (e.code !== 'P2034' || attempt === 2) throw e;
      }
    }
  }
  async function row(tx, jobId) {
    if (!uuid(jobId)) fail('NOT_FOUND', 404);
    const rows =
      await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${jobId}::uuid AND owner_id = ${ownerId}::uuid FOR UPDATE`;
    if (!rows.length) fail('NOT_FOUND', 404);
    return tx.job.findUniqueOrThrow({ where: { id: jobId }, include: { lease: true, plan: true } });
  }
  async function reservation(tx, resource, jobId, quantity, attemptId = null, fence = null) {
    const scopes =
      await tx.$queryRaw`SELECT id, limit_quantity FROM resource_capacity_scopes WHERE owner_id = ${ownerId}::uuid AND resource = ${resource} FOR UPDATE`;
    const scope = scopes[0];
    if (!scope || quantity <= 0n) fail('CAPACITY_UNAVAILABLE', 429);
    const total = await tx.reservation.aggregate({
      where: { scopeId: scope.id, status: { in: ['held', 'reclaim_pending'] } },
      _sum: { quantity: true },
    });
    if ((total._sum.quantity ?? 0n) + quantity > scope.limit_quantity)
      fail('CAPACITY_UNAVAILABLE', 429);
    return tx.reservation.create({
      data: {
        id: id(),
        ownerId,
        jobId,
        scopeId: scope.id,
        quantity,
        attemptId,
        fence,
        status: 'held',
      },
    });
  }
  async function release(tx, jobId, resource, instant, attemptId) {
    // All capacity operations take the owner lock before scope locks. Local
    // slice uses exactly one installation; release serializes with reserve.
    const scopes =
      await tx.$queryRaw`SELECT id FROM resource_capacity_scopes WHERE owner_id = ${ownerId}::uuid AND resource = ${resource} FOR UPDATE`;
    if (!scopes.length) fail('CAPACITY_UNAVAILABLE');
    await tx.reservation.updateMany({
      where: {
        jobId,
        ownerId,
        scopeId: scopes[0].id,
        ...(attemptId ? { attemptId } : {}),
        status: { in: ['held', 'reclaim_pending'] },
      },
      data: { status: 'released', releasedAt: date(instant) },
    });
  }
  async function event(tx, next, type, instant) {
    await tx.jobEvent.create({
      data: {
        id: id(),
        ownerId,
        jobId: next.jobId,
        version: next.version,
        type,
        status: next.status,
        at: date(instant),
      },
    });
    const dispatch = pendingDispatch(next, id());
    if (dispatch) {
      // A control event may preserve the same pending handoff; reuse its identity.
      await tx.outboxEvent.upsert({
        where: {
          jobId_stage_generation: {
            jobId: next.jobId,
            stage: dispatch.stage,
            generation: next.generation,
          },
        },
        create: {
          id: dispatch.eventId,
          ownerId,
          jobId: next.jobId,
          stage: dispatch.stage,
          generation: next.generation,
          availableAt: date(instant),
        },
        update: {},
      });
    }
  }
  async function persist(tx, before, next, type, instant, extra = {}) {
    const changed = await tx.job.updateMany({
      where: {
        id: before.jobId,
        ownerId,
        version: before.version,
        generation: before.generation,
        fence: before.fence,
      },
      data: {
        ...columns(next),
        ...extra,
        ...(isTerminalJob(next.status) ? { inputEnvelope: dbNull, stageEnvelope: dbNull } : {}),
      },
    });
    if (changed.count !== 1) fail('STALE_VERSION');
    if (isTerminalJob(next.status)) {
      await release(tx, before.jobId, 'admission', instant);
      await tx.downloadPlan.updateMany({
        where: { jobId: before.jobId, ownerId },
        data: { envelope: dbNull },
      });
    }
    await event(tx, next, type, instant);
  }
  async function closeAttempt(tx, before, status, instant) {
    if (!before.lease) return;
    await tx.jobAttempt.update({
      where: { id: before.lease.attemptId },
      data: { status, finishedAt: date(instant) },
    });
    await tx.jobLease.delete({ where: { jobId: before.jobId } });
    await release(tx, before.jobId, 'execution', instant, before.lease.attemptId);
  }
  async function claimState(tx, before, instant, cleanup = false) {
    const attemptId = id();
    const next = value(
      transitionJob(
        before,
        cleanup
          ? { type: 'claim_cleanup', attemptId, workerId, deadlineAt: instant + 10000 }
          : {
              type: 'claim',
              jobId: before.jobId,
              stage: before.stage,
              generation: before.generation,
              attemptId,
              workerId,
              capacityReserved: true,
            },
        instant,
      ),
    );
    await tx.jobAttempt.create({
      data: {
        id: attemptId,
        ownerId,
        jobId: before.jobId,
        generation: next.generation,
        fence: next.fence,
        stage: next.stage,
        workerId,
        status: 'running',
        startedAt: date(instant),
      },
    });
    await reservation(tx, 'execution', before.jobId, 1n, attemptId, next.fence);
    await tx.jobLease.create({
      data: {
        jobId: before.jobId,
        ownerId,
        attemptId,
        generation: next.generation,
        fence: next.fence,
        workerId,
        expiresAt: date(next.lease.expiresAt),
        deadlineAt: date(next.lease.deadlineAt),
      },
    });
    await persist(tx, before, next, 'claimed', instant);
    return next;
  }

  async function admit(kind, payload, requestKey) {
    if (typeof requestKey !== 'string' || !/^[A-Za-z0-9-]{16,128}$/.test(requestKey))
      fail('IDEMPOTENCY_REQUIRED', 400);
    const fingerprint = codec.fingerprint([kind, payload]);
    return transaction(async (tx) => {
      const previous = await tx.idempotencyRecord.findUnique({
        where: { ownerId_operation_key: { ownerId, operation: kind, key: requestKey } },
      });
      if (previous) {
        if (previous.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT');
        return previous.receipt;
      }
      let chosen;
      if (kind === 'download') {
        if (!uuid(payload.inspectionId) || !uuid(payload.optionId)) fail('INVALID_SELECTION', 400);
        chosen = await tx.downloadOption.findFirst({
          where: {
            id: payload.optionId,
            ownerId,
            media: { inspection: { jobId: payload.inspectionId, job: { status: 'completed' } } },
          },
          include: {
            format: { include: { source: true } },
            media: { include: { inspection: true } },
          },
        });
        if (!chosen) fail('SELECTION_EXPIRED');
      }
      const instant = await clock(tx),
        jobId = id();
      let deadline = instant + DEADLINE,
        selection;
      if (chosen) {
        const source = chosen.format.source;
        if (!source?.envelope) fail('SELECTION_EXPIRED');
        deadline = Math.min(
          deadline,
          millis(chosen.expiresAt),
          millis(source.expiresAt),
          millis(chosen.media.inspection.expiresAt),
        );
        if (deadline <= instant) fail('SELECTION_EXPIRED');
        const protectedSource = codec.open(source.id, 'source', source.envelope);
        selection = {
          ...protectedSource,
          kind: source.kind,
          digest: source.digest,
          bytes: Number(chosen.format.bytes),
        };
      }
      const next = value(
        createJob(
          {
            ownerId,
            jobId,
            kind,
            parentId: null,
            stages: [kind === 'inspection' ? 'extracting' : 'downloading', 'finalizing'],
            resumable: kind === 'download',
            deadlineAt: deadline,
          },
          instant,
        ),
      );
      const created = await tx.job.create({
        data: {
          id: jobId,
          ownerId,
          kind,
          ...columns(next),
          stages: next.stages,
          deadlineAt: date(deadline),
          label: chosen ? `${chosen.format.label} MP4` : 'Inspect media',
          createdAt: date(instant),
          ...(chosen
            ? { inspectionId: chosen.inspectionId, optionId: chosen.id }
            : {
                inputEnvelope: codec.seal(jobId, 'input', payload),
                inputExpiresAt: date(Math.min(deadline, instant + TTL)),
              }),
        },
      });
      await reservation(tx, 'admission', jobId, 1n);
      if (selection) {
        const planId = id();
        await tx.downloadPlan.create({
          data: {
            id: planId,
            jobId,
            ownerId,
            inspectionId: chosen.inspectionId,
            optionId: chosen.id,
            envelope: codec.seal(planId, 'plan', selection),
            expectedBytes: BigInt(selection.bytes),
            digest: selection.digest,
            expiresAt: date(deadline),
          },
        });
      }
      const receipt = publicState(next, created);
      await tx.idempotencyRecord.create({
        data: { id: id(), ownerId, operation: kind, key: requestKey, fingerprint, jobId, receipt },
      });
      await event(tx, next, 'accepted', instant);
      return receipt;
    });
  }

  async function completeInspection(tx, job, candidate, instant) {
    const data = checkedCandidate(candidate);
    const inspectionId = id(),
      mediaId = id(),
      expiresAt = date(instant + TTL);
    await tx.sourceInspection.create({
      data: {
        id: inspectionId,
        ownerId,
        jobId: job.jobId,
        jobKind: 'inspection',
        route: data.route,
        createdAt: date(instant),
        expiresAt,
      },
    });
    await tx.mediaItem.create({ data: { id: mediaId, ownerId, inspectionId, title: data.title } });
    for (const f of data.formats) {
      const formatId = id(),
        sourceId = id();
      await tx.mediaFormat.create({
        data: {
          id: formatId,
          ownerId,
          mediaId,
          label: f.label,
          width: f.width,
          height: f.height,
          bytes: BigInt(f.bytes),
        },
      });
      await tx.mediaSource.create({
        data: {
          id: sourceId,
          ownerId,
          mediaId,
          formatId,
          kind: f.kind,
          envelope: codec.seal(sourceId, 'source', { source: f.source }),
          digest: f.digest,
          expiresAt,
        },
      });
      await tx.downloadOption.create({
        data: { id: id(), ownerId, inspectionId, mediaId, formatId, expiresAt },
      });
    }
  }

  return Object.freeze({
    async initialize() {
      // Provision only this configured installation. A mismatched key cannot
      // bind to an existing owner or recreate scopes with elevated limits.
      await db.owner.upsert({
        where: { id: ownerId },
        create: { id: ownerId, kind: 'local_device', status: 'active', keyCheck: codec.keyCheck },
        update: {},
      });
      await transaction(async (tx) => {
        for (const [resource, limitQuantity] of Object.entries(LIMITS)) {
          const scope = await tx.capacityScope.upsert({
            where: { ownerId_resource: { ownerId, resource } },
            create: { id: id(), ownerId, resource, limitQuantity },
            update: {},
          });
          if (scope.limitQuantity !== limitQuantity) fail('CAPACITY_CONFIGURATION_CHANGED');
        }
      });
    },
    // Trusted local composition only; no HTTP route for registering or retiring workers.
    async registerWorker(scopeKey) {
      if (typeof scopeKey !== 'string' || !HEX.test(scopeKey) || registered)
        fail('INVALID_WORKER_SCOPE');
      await transaction(async (tx) => {
        const previous = await tx.localWorkerRun.findFirst({ where: { ownerId } });
        if (previous && previous.scopeKey !== scopeKey) fail('WORKER_SCOPE_CHANGED');
        const active = await activeWorker(tx);
        if (active) {
          if (!processAbsent(active.processId)) fail('LOCAL_WORKER_ACTIVE');
          await tx.localWorkerRun.update({
            where: { id: active.id },
            data: { retiredAt: date(await clock(tx)) },
          });
        }
        await tx.localWorkerRun.create({
          data: {
            id: workerId,
            ownerId,
            scopeKey,
            processId: process.pid,
            createdAt: date(await clock(tx)),
          },
        });
      });
      registered = true;
    },
    async retireWorker() {
      if (!registered) return;
      await transaction(async (tx) => {
        await requireWorker(tx);
        const live = await tx.jobLease.count({ where: { ownerId, workerId } });
        if (live) fail('LOCAL_WORKER_ACTIVE');
        await tx.localWorkerRun.update({
          where: { id: workerId },
          data: { retiredAt: date(await clock(tx)) },
        });
      });
      registered = false;
    },
    async heartbeat(claim) {
      return transaction(async (tx) => {
        await requireWorker(tx);
        const r = await row(tx, claim.guard.jobId);
        const before = state(r),
          instant = await clock(tx);
        if (claim.guard.workerId !== workerId || before.status !== 'running') return false;
        const next = transitionJob(before, { type: 'heartbeat', guard: claim.guard }, instant);
        if (!next.ok) return false;
        await tx.jobLease.update({
          where: { jobId: r.id },
          data: { expiresAt: date(next.value.lease.expiresAt) },
        });
        return true;
      });
    },
    async saveCheckpoint(claim, checkpoint) {
      return transaction(async (tx) => {
        await requireWorker(tx);
        const r = await row(tx, claim.guard.jobId);
        const before = state(r),
          g = claim.guard,
          instant = await clock(tx);
        if (
          !before.lease ||
          before.stage !== 'downloading' ||
          before.status !== 'running' ||
          before.lease.workerId !== workerId ||
          g.workerId !== workerId ||
          g.ownerId !== ownerId ||
          g.attemptId !== before.lease.attemptId ||
          g.fence !== before.fence ||
          g.version !== before.version ||
          g.generation !== before.generation ||
          instant >= before.lease.expiresAt ||
          !r.plan?.envelope ||
          millis(r.plan.expiresAt) <= instant
        )
          fail('STALE_LEASE');
        const a = await tx.artifact.findFirst({
          where: {
            id: claim.artifact.id,
            ownerId,
            jobId: r.id,
            attemptId: g.attemptId,
            fence: g.fence,
            status: 'staged',
            storageReservation: { status: 'held' },
          },
        });
        if (!a || a.digest !== r.plan.digest || a.bytes !== r.plan.expectedBytes)
          fail('ARTIFACT_UNAVAILABLE');
        const plan = r.plan;
        const selection = codec.open(plan.id, 'plan', plan.envelope);
        if (
          !['direct', 'site'].includes(selection.kind) ||
          selection.bytes <= 8388608 ||
          selection.bytes !== Number(a.bytes) ||
          selection.digest !== a.digest
        )
          fail('INVALID_CHECKPOINT');
        const cp = {
          ...checkpoint,
          planId: plan.id,
          revision: plan.revision.toString(),
          expectedBytes: Number(a.bytes),
          expectedDigest: a.digest,
        };
        const saved = checkedCheckpoint(cp, a, plan);
        const prior = a.checkpointEnvelope
          ? checkedCheckpoint(codec.open(a.id, 'checkpoint', a.checkpointEnvelope), a, plan)
          : null;
        if (
          saved.offset !== (prior?.offset ?? 0) + CHECKPOINT_INTERVAL ||
          (prior && saved.etag !== prior.etag)
        )
          fail('INVALID_CHECKPOINT');
        await tx.artifact.update({
          where: { id: a.id },
          data: { checkpointEnvelope: codec.seal(a.id, 'checkpoint', cp) },
        });
      });
    },
    inspect(url, key) {
      const parsed = analyzeUrl(url);
      if (!parsed.ok) fail('INVALID_URL', 400);
      return admit('inspection', { url }, key);
    },
    download(inspectionId, optionId, key) {
      return admit('download', { inspectionId, optionId }, key);
    },
    async list() {
      return transaction(async (tx) => {
        const instant = await clock(tx);
        const rows = await tx.job.findMany({
          where: { ownerId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 80,
          include: {
            lease: true,
            plan: true,
            artifacts: {
              where: {
                status: { in: ['staged', 'verified'] },
                storageReservation: { status: 'held' },
              },
              orderBy: { fence: 'desc' },
              take: 1,
            },
            snapshot: {
              include: { media: { include: { options: { include: { format: true } } } } },
            },
            output: { include: { artifact: true } },
          },
        });
        return rows.map((r) => {
          const result = publicState(state(r), r);
          if (r.kind === 'download' && r.plan && !isTerminalJob(r.status)) {
            const artifact = r.artifacts[0];
            const checkpoint = verifiedCheckpoint(artifact, r.plan, instant);
            const committed =
              artifact?.status === 'verified' ? Number(artifact.bytes) : (checkpoint?.offset ?? 0);
            result.transfer = {
              bytes: committed,
              total: Number(r.plan.expectedBytes),
              canPause:
                r.status === 'running' &&
                r.stage === 'downloading' &&
                !!checkpoint &&
                !!r.lease &&
                artifact.attemptId === r.lease.attemptId &&
                artifact.fence === r.fence,
            };
          }
          if (r.snapshot && millis(r.snapshot.expiresAt) > instant && r.status === 'completed') {
            const media = r.snapshot.media[0];
            if (media)
              result.inspection = {
                title: media.title,
                route: r.snapshot.route,
                expiresAt: millis(r.snapshot.expiresAt),
                options: media.options
                  .filter((o) => millis(o.expiresAt) > instant)
                  .map((o) => ({
                    id: o.id,
                    label: o.format.label,
                    width: o.format.width,
                    height: o.format.height,
                    bytes: Number(o.format.bytes),
                  })),
              };
          }
          if (
            r.output?.available &&
            r.output.artifact.status === 'verified' &&
            millis(r.output.expiresAt) > instant
          ) {
            result.asset = {
              bytes: Number(r.output.artifact.bytes),
              sha256: r.output.artifact.digest,
              expiresAt: millis(r.output.expiresAt),
            };
          }
          return result;
        });
      });
    },
    async takeDispatches() {
      return transaction(async (tx) => {
        const instant = await clock(tx);
        const events =
          await tx.$queryRaw`SELECT o.id, o.job_id AS "jobId", o.stage, o.generation FROM outbox_events o
          JOIN jobs j ON j.id=o.job_id AND j.owner_id=o.owner_id
          WHERE o.owner_id=${ownerId}::uuid AND o.available_at <= ${date(instant)}
            AND j.dispatch_generation=o.generation AND j.stage=o.stage AND j.status IN ('queued','running')
          ORDER BY o.available_at,o.id LIMIT 20 FOR UPDATE OF o SKIP LOCKED`;
        for (const e of events)
          await tx.outboxEvent.update({
            where: { id: e.id },
            data: { availableAt: date(instant + 3000) },
          });
        return events.map((e) => ({
          schemaVersion: 1,
          eventId: e.id,
          jobId: e.jobId,
          stage: e.stage,
          generation: e.generation.toString(),
        }));
      });
    },
    published(eventId) {
      return transaction(async (tx) => {
        await tx.outboxEvent.updateMany({
          where: { id: eventId, ownerId },
          data: { publishedAt: date(await clock(tx)) },
        });
      });
    },
    async claim(message) {
      try {
        return await transaction(async (tx) => {
          const currentWorker = await activeWorker(tx);
          if (currentWorker || registered) await requireWorker(tx);
          else if (await tx.localWorkerRun.count({ where: { ownerId } })) return null;
          const r = await row(tx, message.jobId),
            before = state(r);
          const dispatch = await tx.outboxEvent.findFirst({
            where: {
              id: message.eventId,
              ownerId,
              jobId: before.jobId,
              stage: message.stage,
              generation: BigInt(message.generation),
            },
          });
          if (
            !dispatch ||
            before.dispatchGeneration?.toString() !== message.generation ||
            before.stage !== message.stage ||
            before.lease ||
            !['queued', 'running'].includes(before.status)
          )
            return null;
          const instant = await clock(tx);
          if (instant >= before.deadlineAt) {
            const next = value(transitionJob(before, { type: 'expire' }, instant));
            await persist(tx, before, next, 'expired', instant);
            return null;
          }
          const next = await claimState(tx, before, instant);
          let work;
          if (next.kind === 'inspection') {
            work =
              next.stage === 'extracting'
                ? { url: codec.open(r.id, 'input', r.inputEnvelope).url }
                : { candidate: checkedCandidate(codec.open(r.id, 'stage', r.stageEnvelope)) };
          } else if (next.stage === 'downloading') {
            if (!r.plan?.envelope || millis(r.plan.expiresAt) <= instant) fail('SELECTION_EXPIRED');
            const selection = codec.open(r.plan.id, 'plan', r.plan.envelope);
            const prior =
              registered &&
              (await tx.artifact.findFirst({
                where: {
                  ownerId,
                  jobId: r.id,
                  status: 'staged',
                  checkpointEnvelope: { not: dbNull },
                  attempt: { status: { in: ['abandoned', 'paused', 'retryable'] } },
                  ...(r.checkpointId ? { id: r.checkpointId } : {}),
                  storageReservation: { status: 'held' },
                },
                include: { attempt: true },
                orderBy: { fence: 'desc' },
              }));
            if (prior) {
              const ceased =
                prior.attempt.status === 'abandoned'
                  ? await tx.localWorkerRun.findFirst({
                      where: { id: prior.attempt.workerId, ownerId, retiredAt: { not: null } },
                    })
                  : prior.attempt.finishedAt &&
                    ['paused', 'retryable'].includes(prior.attempt.status);
              if (!ceased || prior.bytes !== r.plan.expectedBytes || prior.digest !== r.plan.digest)
                fail('INVALID_CHECKPOINT');
              const checkpoint = checkedCheckpoint(
                codec.open(prior.id, 'checkpoint', prior.checkpointEnvelope),
                prior,
                r.plan,
              );
              // The old run is proven stopped. Rebind the existing charged storage
              // reservation; the composite artifact FK cascades the new attempt/fence.
              await tx.reservation.update({
                where: { id: prior.storageReservationId },
                data: { attemptId: next.lease.attemptId, fence: next.fence },
              });
              const adopted = await tx.artifact.findFirst({
                where: {
                  id: prior.id,
                  ownerId,
                  jobId: r.id,
                  attemptId: next.lease.attemptId,
                  fence: next.fence,
                  status: 'staged',
                },
              });
              if (!adopted) fail('ARTIFACT_UNAVAILABLE');
              work = {
                selection,
                checkpoint,
                artifact: { id: adopted.id, bytes: Number(adopted.bytes), digest: adopted.digest },
              };
            } else {
              if (r.checkpointId) fail('INVALID_CHECKPOINT');
              const held = await reservation(
                tx,
                'storage_bytes',
                r.id,
                r.plan.expectedBytes,
                next.lease.attemptId,
                next.fence,
              );
              const artifact = await tx.artifact.create({
                data: {
                  id: id(),
                  ownerId,
                  jobId: r.id,
                  attemptId: next.lease.attemptId,
                  fence: next.fence,
                  status: 'staged',
                  bytes: r.plan.expectedBytes,
                  digest: r.plan.digest,
                  storageReservationId: held.id,
                },
              });
              work = {
                selection,
                artifact: {
                  id: artifact.id,
                  bytes: Number(artifact.bytes),
                  digest: artifact.digest,
                },
              };
            }
          } else {
            const a = await tx.artifact.findFirst({
              where: { jobId: r.id, ownerId, status: 'verified' },
              orderBy: { fence: 'desc' },
            });
            if (!a) fail('ARTIFACT_UNAVAILABLE');
            work = { artifact: { id: a.id, bytes: Number(a.bytes), digest: a.digest } };
          }
          return {
            kind: next.kind,
            stage: next.stage,
            guard: guard(next),
            deadlineAt: next.deadlineAt,
            leaseExpiresAt: next.lease.expiresAt,
            ...work,
          };
        });
      } catch (e) {
        if (
          e instanceof LocalDatabaseError &&
          ['CAPACITY_UNAVAILABLE', 'NOT_FOUND'].includes(e.code)
        )
          return null;
        throw e;
      }
    },
    async finish(claim, outcome) {
      return transaction(async (tx) => {
        const r = await row(tx, claim.guard.jobId),
          before = state(r),
          instant = await clock(tx);
        const g = claim.guard;
        if (g.workerId !== workerId) return false;
        if (
          !before.lease ||
          g.attemptId !== before.lease.attemptId ||
          g.workerId !== before.lease.workerId ||
          g.generation !== before.generation ||
          g.fence !== before.fence ||
          g.stage !== before.stage ||
          g.ownerId !== ownerId
        ) {
          // Only this actual finished worker may release its *old* reclaiming execution charge.
          const old = await tx.jobAttempt.findFirst({
            where: {
              id: g.attemptId,
              ownerId,
              jobId: r.id,
              workerId: g.workerId,
              generation: g.generation,
              fence: g.fence,
              status: 'abandoned',
            },
          });
          if (old) {
            await release(tx, r.id, 'execution', instant, old.id);
            await tx.artifact.updateMany({
              where: { jobId: r.id, attemptId: old.id, ownerId, status: 'staged' },
              data: { status: 'deleting' },
            });
            await tx.reservation.updateMany({
              where: {
                attemptId: old.id,
                ownerId,
                status: 'reclaim_pending',
                scope: { resource: 'storage_bytes' },
              },
              data: { status: 'held' },
            });
          }
          return false;
        }
        if (instant >= before.lease.expiresAt) {
          const recovered = value(
            transitionJob(before, { type: 'recover', verifiedCheckpointId: null }, instant),
          );
          await closeAttempt(tx, before, 'abandoned', instant);
          await tx.artifact.updateMany({
            where: { jobId: r.id, attemptId: g.attemptId, ownerId, status: 'staged' },
            data: { status: 'deleting' },
          });
          await persist(tx, before, recovered, 'lease_lost', instant, { error: 'LEASE_LOST' });
          if (recovered.status === 'retry_wait') {
            const terminal = value(
              transitionJob(
                recovered,
                {
                  type: 'reject_retry',
                  expectedVersion: recovered.version,
                  expectedGeneration: recovered.generation,
                },
                instant,
              ),
            );
            await persist(tx, recovered, terminal, 'retry_disabled', instant);
          }
          return false;
        }
        if (before.status === 'cancel_requested') {
          const next = value(
            transitionJob(
              before,
              { type: 'cancelled', guard: guard(before), cleanupVerified: true },
              instant,
            ),
          );
          await closeAttempt(tx, before, 'cancelled', instant);
          await persist(tx, before, next, 'cancelled', instant, { error: 'CANCELLED' });
          return false;
        }
        if (before.status === 'pause_requested') {
          // The service acknowledges only after its producer and file handle have closed.
          const a = await currentCheckpoint(tx, r, before, instant);
          const next = value(
            transitionJob(
              before,
              a
                ? { type: 'paused', guard: guard(before), verifiedCheckpointId: a.id }
                : { type: 'failure', guard: guard(before), transient: false },
              instant,
            ),
          );
          await closeAttempt(tx, before, a ? 'paused' : 'failed', instant);
          await persist(tx, before, next, a ? 'paused' : 'pause_failed', instant, {
            error: a ? null : 'CHECKPOINT_REQUIRED',
          });
          return false;
        }
        if (before.version !== g.version || before.status !== g.status) return false;
        if (!outcome.ok) {
          const transient =
            before.kind === 'download' &&
            before.stage === 'downloading' &&
            ['NETWORK_FAILED', 'DNS_FAILED'].includes(outcome.error);
          const next = value(
            transitionJob(before, { type: 'failure', guard: g, transient }, instant),
          );
          const a =
            next.status === 'retry_wait' ? await currentCheckpoint(tx, r, before, instant) : null;
          await closeAttempt(tx, before, a ? 'retryable' : 'failed', instant);
          if (next.status === 'retry_wait' && !a)
            await tx.artifact.updateMany({
              where: { ownerId, jobId: r.id, attemptId: g.attemptId, status: 'staged' },
              data: { status: 'deleting', checkpointEnvelope: dbNull },
            });
          await persist(
            tx,
            before,
            next,
            next.status === 'retry_wait' ? 'retry_scheduled' : 'failed',
            instant,
            {
              error: cleanCode(outcome.error),
              checkpointId: a?.id ?? null,
            },
          );
          return false;
        }
        const next = value(
          transitionJob(before, { type: 'success', guard: g, verifiedResult: true }, instant),
        );
        const extra = {};
        if (before.kind === 'inspection' && before.stage === 'extracting') {
          extra.stageEnvelope = codec.seal(r.id, 'stage', checkedCandidate(outcome.candidate));
          extra.inputEnvelope = dbNull;
        } else if (before.kind === 'inspection') {
          await completeInspection(tx, before, codec.open(r.id, 'stage', r.stageEnvelope), instant);
        } else if (before.stage === 'downloading') {
          const a = await tx.artifact.updateMany({
            where: {
              id: claim.artifact.id,
              ownerId,
              jobId: r.id,
              attemptId: g.attemptId,
              fence: g.fence,
              status: 'staged',
            },
            data: { status: 'verified', checkpointEnvelope: dbNull },
          });
          if (a.count !== 1) fail('ARTIFACT_UNAVAILABLE');
        } else {
          const a = await tx.artifact.findFirst({
            where: { id: claim.artifact.id, ownerId, jobId: r.id, status: 'verified' },
          });
          if (!a) fail('ARTIFACT_UNAVAILABLE');
          await tx.outputAsset.create({
            data: {
              jobId: r.id,
              ownerId,
              artifactId: a.id,
              available: true,
              expiresAt: date(instant + ASSET_TTL),
            },
          });
        }
        await closeAttempt(tx, before, 'completed', instant);
        await persist(tx, before, next, 'stage_completed', instant, extra);
        return true;
      });
    },
    async transferControl(jobId, action, version) {
      if (
        !['pause', 'resume'].includes(action) ||
        typeof version !== 'string' ||
        !/^[1-9][0-9]{0,18}$/.test(version)
      )
        fail('INVALID_CONTROL', 400);
      return transaction(async (tx) => {
        const r = await row(tx, jobId),
          before = state(r),
          instant = await clock(tx);
        if (before.version !== BigInt(version)) fail('STALE_VERSION');
        let command;
        if (action === 'pause') {
          if (!(await currentCheckpoint(tx, r, before, instant))) fail('CHECKPOINT_REQUIRED');
          command = { type: 'pause', version: before.version };
        } else {
          const a =
            before.checkpointId &&
            (await tx.artifact.findFirst({
              where: {
                id: before.checkpointId,
                ownerId,
                jobId,
                status: 'staged',
                attempt: { status: 'paused', finishedAt: { not: null } },
                storageReservation: { status: 'held' },
              },
            }));
          if (!verifiedCheckpoint(a, r.plan, instant)) fail('CHECKPOINT_REQUIRED');
          command = { type: 'resume', version: before.version, verifiedCheckpointId: a.id };
        }
        const next = value(transitionJob(before, command, instant));
        await persist(tx, before, next, action, instant, { error: null });
        return publicState(next, r);
      });
    },
    async cancel(jobId) {
      return transaction(async (tx) => {
        const r = await row(tx, jobId),
          before = state(r),
          instant = await clock(tx);
        const next = value(
          transitionJob(before, { type: 'cancel', version: before.version }, instant),
        );
        await persist(tx, before, next, 'cancel_requested', instant);
        return publicState(next, r);
      });
    },
    async sweep() {
      return transaction(async (tx) => {
        const instant = await clock(tx);
        if (await activeWorker(tx)) await requireWorker(tx);
        const retired = registered
          ? await tx.$queryRaw`SELECT w.id FROM local_worker_runs w
            WHERE w.owner_id = ${ownerId}::uuid AND w.retired_at IS NOT NULL
              AND EXISTS (
                SELECT 1 FROM job_attempts a
                WHERE a.owner_id = w.owner_id AND a.worker_id = w.id
                  AND (EXISTS (SELECT 1 FROM job_leases l WHERE l.attempt_id = a.id)
                    OR EXISTS (SELECT 1 FROM resource_reservations r
                      WHERE r.attempt_id = a.id AND r.status = 'reclaim_pending')
                    OR EXISTS (SELECT 1 FROM artifacts f
                      WHERE f.attempt_id = a.id AND f.status = 'staged'))
              )`
          : [];
        if (registered) await requireWorker(tx);
        const retiredIds = new Set(retired.map((w) => w.id));
        const rows = await tx.job.findMany({
          where: {
            ownerId,
            OR: [
              {
                deadlineAt: { lte: date(instant) },
                status: { in: ['queued', 'running', 'retry_wait', 'paused'] },
              },
              { lease: { expiresAt: { lte: date(instant) } } },
              { lease: { workerId: { in: [...retiredIds] } } },
              { status: 'retry_wait', retryAt: { lte: date(instant) } },
              { status: 'cancel_requested', lease: null },
            ],
          },
          include: { lease: true },
          take: 20,
          orderBy: { id: 'asc' },
        });
        for (const r of rows) {
          const current = await row(tx, r.id);
          const before = state(current);
          const ceased = before.lease && retiredIds.has(before.lease.workerId);
          if (before.lease && (ceased || before.lease.expiresAt <= instant)) {
            const recovered = transitionJob(
              before,
              before.lease.expiresAt <= instant
                ? { type: 'recover', verifiedCheckpointId: null }
                : { type: 'relinquish', guard: guard(before), verifiedCheckpointId: null },
              instant,
            );
            if (!recovered.ok) continue;
            if (ceased) {
              await closeAttempt(tx, before, 'abandoned', instant);
              // Only a checkpoint belonging to an immutable live plan remains staged.
              // All other old partials become reclaimable with their storage charge held.
              const checkpoint =
                recovered.value.status === 'retry_wait' &&
                before.stage === 'downloading' &&
                current.plan?.envelope &&
                millis(current.plan.expiresAt) > instant
                  ? await tx.artifact.findFirst({
                      where: {
                        ownerId,
                        jobId: r.id,
                        attemptId: before.lease.attemptId,
                        fence: before.fence,
                        status: 'staged',
                        checkpointEnvelope: { not: dbNull },
                        storageReservation: { status: 'held' },
                      },
                    })
                  : null;
              let keep = null;
              if (checkpoint) {
                try {
                  if (
                    checkpoint.bytes === current.plan.expectedBytes &&
                    checkpoint.digest === current.plan.digest
                  ) {
                    checkedCheckpoint(
                      codec.open(checkpoint.id, 'checkpoint', checkpoint.checkpointEnvelope),
                      checkpoint,
                      current.plan,
                    );
                    keep = checkpoint.id;
                  }
                } catch {
                  /* corrupt checkpoint cannot be adopted */
                }
              }
              await tx.artifact.updateMany({
                where: {
                  ownerId,
                  jobId: r.id,
                  attemptId: before.lease.attemptId,
                  status: 'staged',
                  ...(keep ? { id: { not: keep } } : {}),
                },
                data: { status: 'deleting', checkpointEnvelope: dbNull },
              });
            } else {
              await tx.jobAttempt.update({
                where: { id: before.lease.attemptId },
                data: { status: 'abandoned', finishedAt: date(instant) },
              });
              await tx.jobLease.delete({ where: { jobId: r.id } });
              // Never adopt an unknown or potentially live worker's staged file.
              await tx.reservation.updateMany({
                where: { attemptId: before.lease.attemptId, ownerId, status: 'held' },
                data: { status: 'reclaim_pending' },
              });
            }
            await persist(tx, before, recovered.value, 'lease_lost', instant, {
              error: 'LEASE_LOST',
            });
            if (!ceased && recovered.value.status === 'retry_wait') {
              const terminal = value(
                transitionJob(
                  recovered.value,
                  {
                    type: 'reject_retry',
                    expectedVersion: recovered.value.version,
                    expectedGeneration: recovered.value.generation,
                  },
                  instant,
                ),
              );
              await persist(tx, recovered.value, terminal, 'retry_disabled', instant);
            }
          } else if (!before.lease && before.status === 'retry_wait' && before.retryAt <= instant) {
            const next = value(transitionJob(before, { type: 'retry_due' }, instant));
            await persist(tx, before, next, 'retry_due', instant, { error: null });
          } else if (!before.lease && before.status === 'cancel_requested') {
            // No active execution at a handoff; cancel_requested requires a
            // cleanup lease. If an abandoned attempt remains charged, defer.
            const pending = await tx.reservation.count({
              where: { jobId: r.id, ownerId, status: 'reclaim_pending' },
            });
            const executionHeld = await tx.reservation.count({
              where: {
                ownerId,
                status: { in: ['held', 'reclaim_pending'] },
                scope: { resource: 'execution' },
              },
            });
            if (pending === 0 && executionHeld === 0) {
              const claimed = await claimState(tx, before, instant, true);
              const terminal = value(
                transitionJob(
                  claimed,
                  { type: 'cancelled', guard: guard(claimed), cleanupVerified: true },
                  instant,
                ),
              );
              await closeAttempt(tx, claimed, 'cancelled', instant);
              await persist(tx, claimed, terminal, 'cancelled', instant);
            }
          } else if (!before.lease && instant >= before.deadlineAt) {
            const next = transitionJob(before, { type: 'expire' }, instant);
            if (next.ok) await persist(tx, before, next.value, 'expired', instant);
          }
        }
        // A previously expired run may only become provably stopped on a later
        // startup. Reclaim its terminal resources then, never while it is live.
        if (retiredIds.size) {
          const abandoned = await tx.jobAttempt.findMany({
            where: {
              ownerId,
              workerId: { in: [...retiredIds] },
              status: 'abandoned',
              reservations: { some: { status: 'reclaim_pending' } },
            },
            take: 20,
          });
          for (const attempt of abandoned) {
            await release(tx, attempt.jobId, 'execution', instant, attempt.id);
            await tx.artifact.updateMany({
              where: { ownerId, jobId: attempt.jobId, attemptId: attempt.id, status: 'staged' },
              data: { status: 'deleting', checkpointEnvelope: dbNull },
            });
            await tx.reservation.updateMany({
              where: {
                ownerId,
                attemptId: attempt.id,
                status: 'reclaim_pending',
                scope: { resource: 'storage_bytes' },
              },
              data: { status: 'held' },
            });
          }
        }
        await tx.mediaSource.updateMany({
          where: { ownerId, expiresAt: { lte: date(instant) }, envelope: { not: dbNull } },
          data: { envelope: dbNull },
        });
        await tx.outputAsset.updateMany({
          where: { ownerId, available: true, expiresAt: { lte: date(instant) } },
          data: { available: false },
        });
        const artifacts = await tx.artifact.findMany({
          where: {
            ownerId,
            status: { in: ['staged', 'verified', 'deleting'] },
            storageReservation: { status: 'held' },
            OR: [
              { output: { available: false } },
              {
                job: { status: { in: ['failed', 'cancelled', 'expired'] } },
                output: null,
                attempt: {
                  status: { in: ['failed', 'cancelled', 'completed', 'paused', 'retryable'] },
                },
              },
              { status: 'deleting' },
              {
                job: { status: { in: ['failed', 'cancelled', 'expired'] } },
                output: null,
                attempt: { status: 'abandoned', workerId: { in: [...retiredIds] } },
              },
            ],
          },
          take: 20,
        });
        for (const a of artifacts)
          await tx.artifact.update({ where: { id: a.id }, data: { status: 'deleting' } });
        return artifacts.map((a) => a.id);
      });
    },
    async markDeleted(artifactId) {
      return transaction(async (tx) => {
        const a = await tx.artifact.findFirst({
          where: { id: artifactId, ownerId, status: 'deleting' },
        });
        if (!a) return;
        await tx.$queryRaw`SELECT id FROM resource_capacity_scopes WHERE owner_id = ${ownerId}::uuid AND resource = 'storage_bytes' FOR UPDATE`;
        await tx.artifact.update({
          where: { id: a.id },
          data: { status: 'deleted', checkpointEnvelope: dbNull },
        });
        await tx.reservation.updateMany({
          where: {
            id: a.storageReservationId,
            ownerId,
            status: { in: ['held', 'reclaim_pending'] },
          },
          data: { status: 'released', releasedAt: date(await clock(tx)) },
        });
      });
    },
    asset(jobId) {
      return transaction(async (tx) => {
        const instant = await clock(tx);
        const a = await tx.outputAsset.findFirst({
          where: {
            jobId,
            ownerId,
            available: true,
            expiresAt: { gt: date(instant) },
            artifact: { status: 'verified' },
            job: { status: 'completed' },
          },
          include: { artifact: true },
        });
        if (!a) fail('NOT_FOUND', 404);
        return { id: a.artifact.id, bytes: Number(a.artifact.bytes), digest: a.artifact.digest };
      });
    },
    remove(jobId) {
      return transaction(async (tx) => {
        const result = await tx.outputAsset.updateMany({
          where: { jobId, ownerId, available: true },
          data: { available: false },
        });
        if (!result.count) fail('NOT_FOUND', 404);
      });
    },
    close: () => db.$disconnect(),
  });
}

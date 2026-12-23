import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createJob, isTerminalJob, transitionJob } from '@udm/core';
import { MAX_MEDIA_BYTES } from '@udm/media-engine';

export class PreviewError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const HISTORY_LIMIT = 80;
const ADMISSION_LIMIT = 20;
const BYTE_LIMIT = MAX_MEDIA_BYTES;
const TTL = 15 * 60_000;
const ASSET_TTL = 24 * 60 * 60_000;

function value(result) {
  if (!result.ok)
    throw new PreviewError(
      typeof result.error === 'string' ? result.error : result.error.code,
      409,
    );
  return result.value;
}

export function createJobService(media) {
  const ownerId = randomUUID();
  const key = randomBytes(32);
  const jobs = new Map();
  const receipts = new Map();
  const assets = new Map();
  let reserved = 0;
  let active = false;
  let stopped = false;

  const now = () => Date.now();
  function prune() {
    for (const [id, asset] of assets) {
      if (now() >= asset.expiresAt) {
        assets.delete(id);
      }
    }
    for (const job of jobs.values()) {
      if (job.snapshot && now() >= job.snapshot.expiresAt) job.snapshot = null;
    }
    if (jobs.size < HISTORY_LIMIT) return;
    for (const [id, job] of jobs) {
      if (jobs.size < HISTORY_LIMIT) break;
      if (isTerminalJob(job.state.status) && !assets.has(id) && !job.snapshot) {
        jobs.delete(id);
        receipts.delete(job.requestKey);
      }
    }
  }
  const guard = (j) => ({
    jobId: j.state.jobId,
    ownerId,
    stage: j.state.stage,
    generation: j.state.generation,
    version: j.state.version,
    status: j.state.status,
    attemptId: j.state.lease.attemptId,
    workerId: j.state.lease.workerId,
    fence: j.state.lease.fence,
  });
  const change = (job, action) => {
    job.state = value(transitionJob(job.state, action, now()));
  };
  const claim = (job) =>
    change(job, {
      type: 'claim',
      jobId: job.state.jobId,
      stage: job.state.stage,
      generation: job.state.generation,
      attemptId: randomUUID(),
      workerId: 'preview-local',
      capacityReserved: true,
    });

  function snapshot(job) {
    return {
      id: job.state.jobId,
      type: job.state.kind,
      status: job.state.status,
      stage: job.state.stage,
      version: job.state.version.toString(),
      createdAt: job.createdAt,
      error: job.error,
      inspection: job.snapshot
        ? {
            title: job.snapshot.title,
            route: job.snapshot.route,
            expiresAt: job.snapshot.expiresAt,
            options: job.snapshot.options.map(({ id, label, width, height, bytes }) => ({
              id,
              label,
              width,
              height,
              bytes,
            })),
          }
        : null,
      asset: assets.has(job.state.jobId)
        ? {
            bytes: assets.get(job.state.jobId).buffer.length,
            sha256: assets.get(job.state.jobId).digest,
            expiresAt: assets.get(job.state.jobId).expiresAt,
          }
        : null,
      label: job.label,
    };
  }

  async function run(job) {
    try {
      if (now() >= job.state.deadlineAt) {
        change(job, { type: 'expire' });
        return;
      }
      claim(job);
      const operation = {
        operationId: randomUUID(),
        startedAt: new Date().toISOString(),
        deadlineAt: new Date(job.state.deadlineAt).toISOString(),
      };
      let output;
      if (job.state.kind === 'inspection') {
        output = value(await media.inspect(job.input, operation, job.controller.signal));
      } else {
        if (now() >= job.selection.expiresAt) throw new PreviewError('SELECTION_EXPIRED');
        const occupied = Array.from(assets.values()).reduce((sum, a) => sum + a.buffer.length, 0);
        if (occupied + job.selection.bytes > BYTE_LIMIT) throw new PreviewError('STORAGE_LIMIT');
        reserved = job.selection.bytes;
        output = value(await media.download(job.selection, operation, job.controller.signal));
      }
      if (job.state.status === 'cancel_requested' || stopped) {
        throw new PreviewError('CANCELLED');
      }
      const prepared =
        job.state.kind === 'inspection'
          ? {
              title: output.title,
              route: output.route,
              expiresAt: now() + TTL,
              options: output.formats.map((format) =>
                Object.freeze({ ...format, id: randomUUID() }),
              ),
            }
          : { buffer: output, digest: job.selection.digest, expiresAt: now() + ASSET_TTL };
      change(job, { type: 'success', guard: guard(job), verifiedResult: true });
      claim(job);
      change(job, { type: 'success', guard: guard(job), verifiedResult: true });
      // Single event-loop commit: never publish data if the final guard failed.
      if (job.state.kind === 'inspection') job.snapshot = prepared;
      else assets.set(job.state.jobId, prepared);
    } catch (error) {
      job.error = error instanceof PreviewError ? error.code : 'OPERATION_FAILED';
      if (job.state.lease) {
        const action =
          job.state.status === 'cancel_requested'
            ? { type: 'cancelled', guard: guard(job), cleanupVerified: true }
            : { type: 'failure', guard: guard(job), transient: false };
        const result = transitionJob(job.state, action, now());
        if (result.ok) job.state = result.value;
        else {
          // A lease expired at the deadline; recover using the domain's terminal/retirement path.
          const recovered = transitionJob(
            job.state,
            { type: 'recover', verifiedCheckpointId: null },
            now(),
          );
          if (recovered.ok) job.state = recovered.value;
          if (job.state.status === 'retry_wait') {
            const rejected = transitionJob(
              job.state,
              {
                type: 'reject_retry',
                expectedVersion: job.state.version,
                expectedGeneration: job.state.generation,
              },
              now(),
            );
            if (rejected.ok) job.state = rejected.value;
          }
          if (job.state.status === 'cancel_requested' && !job.state.lease) {
            const cleanup = transitionJob(
              job.state,
              {
                type: 'claim_cleanup',
                attemptId: randomUUID(),
                workerId: 'preview-local',
                deadlineAt: now() + 10_000,
              },
              now(),
            );
            if (cleanup.ok) {
              job.state = cleanup.value;
              const cancelled = transitionJob(
                job.state,
                {
                  type: 'cancelled',
                  guard: guard(job),
                  cleanupVerified: true,
                },
                now(),
              );
              if (cancelled.ok) job.state = cancelled.value;
            }
          }
        }
      } else if (!isTerminalJob(job.state.status) && now() >= job.state.deadlineAt) {
        const expired = transitionJob(job.state, { type: 'expire' }, now());
        if (expired.ok) job.state = expired.value;
      }
    } finally {
      reserved = 0;
      job.input = null;
      job.selection = null;
    }
  }
  async function pump() {
    if (active || stopped) return;
    active = true;
    try {
      for (const job of jobs.values()) {
        if (stopped) break;
        if (job.state.status === 'queued') {
          prune();
          await run(job);
        }
      }
    } finally {
      active = false;
    }
  }
  const find = (id) => {
    const job = jobs.get(id);
    if (!job) throw new PreviewError('NOT_FOUND', 404);
    return job;
  };

  function admit(kind, payload, requestKey) {
    if (stopped) throw new PreviewError('UNAVAILABLE', 503);
    if (typeof requestKey !== 'string' || !/^[A-Za-z0-9-]{16,128}$/.test(requestKey)) {
      throw new PreviewError('IDEMPOTENCY_REQUIRED');
    }
    prune();
    const fingerprint = createHmac('sha256', key)
      .update(JSON.stringify([kind, payload]))
      .digest('hex');
    const prior = receipts.get(requestKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new PreviewError('IDEMPOTENCY_CONFLICT', 409);
      return snapshot(find(prior.id));
    }
    if (
      jobs.size >= HISTORY_LIMIT ||
      Array.from(jobs.values()).filter((j) => !isTerminalJob(j.state.status)).length >=
        ADMISSION_LIMIT
    ) {
      throw new PreviewError('ADMISSION_LIMIT', 429);
    }
    let selection = null;
    if (kind === 'download') {
      const source = find(payload.inspectionId);
      const options = source.snapshot;
      const chosen = options?.options.find((item) => item.id === payload.optionId);
      if (!chosen || now() >= options.expiresAt) throw new PreviewError('SELECTION_EXPIRED', 409);
      if (chosen.bytes > BYTE_LIMIT) throw new PreviewError('STORAGE_LIMIT', 409);
      selection = Object.freeze({ ...chosen, expiresAt: options.expiresAt });
    }
    const id = randomUUID();
    const state = value(
      createJob(
        {
          ownerId,
          jobId: id,
          kind,
          parentId: null,
          deadlineAt: now() + 45_000,
          resumable: false,
          stages: [kind === 'inspection' ? 'extracting' : 'downloading', 'finalizing'],
        },
        now(),
      ),
    );
    const job = {
      state,
      createdAt: now(),
      requestKey,
      error: null,
      snapshot: null,
      selection,
      input: kind === 'inspection' ? payload.url : null,
      controller: new AbortController(),
      label: kind === 'inspection' ? 'Inspect media' : `${selection.label} MP4`,
    };
    jobs.set(id, job);
    receipts.set(requestKey, { id, fingerprint });
    setImmediate(() => {
      void pump();
    });
    return snapshot(job);
  }

  return Object.freeze({
    get reservedBytes() {
      return reserved;
    },
    inspect(url, requestKey) {
      if (typeof url !== 'string' || url.length > 8192 || !url.length)
        throw new PreviewError('INVALID_URL');
      return admit('inspection', { url }, requestKey);
    },
    download(inspectionId, optionId, requestKey) {
      if (typeof inspectionId !== 'string' || typeof optionId !== 'string')
        throw new PreviewError('INVALID_SELECTION');
      return admit('download', { inspectionId, optionId }, requestKey);
    },
    list() {
      prune();
      return Array.from(jobs.values(), snapshot).reverse();
    },
    cancel(id) {
      const job = find(id);
      change(job, { type: 'cancel', version: job.state.version });
      job.controller.abort();
      if (isTerminalJob(job.state.status)) {
        job.input = null;
        job.selection = null;
      }
      return snapshot(job);
    },
    asset(id) {
      prune();
      const asset = assets.get(id);
      if (!asset) throw new PreviewError('NOT_FOUND', 404);
      return asset;
    },
    remove(id) {
      if (!assets.delete(id)) throw new PreviewError('NOT_FOUND', 404);
    },
    stop() {
      stopped = true;
      for (const job of jobs.values()) {
        if (['queued', 'running'].includes(job.state.status)) {
          try {
            change(job, { type: 'cancel', version: job.state.version });
          } catch {}
        }
        job.controller.abort();
      }
      assets.clear();
    },
  });
}

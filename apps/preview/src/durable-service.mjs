import { randomUUID } from 'node:crypto';
import { createLocalDatabase, LocalDatabaseError } from '@udm/database';
import { createLocalQueue } from '@udm/queue';
import { PreviewError } from './jobs.mjs';
import { createSpool } from './spool.mjs';

const safeError = (e) =>
  e instanceof LocalDatabaseError
    ? new PreviewError(e.code, e.status)
    : new PreviewError('DURABLE_OPERATION_FAILED', 503);
const translate =
  (fn) =>
  async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      throw safeError(e);
    }
  };

export async function createDurableService({
  connectionString,
  redisUrl,
  ownerId,
  masterKey,
  directory,
  media,
}) {
  const uri = new URL(connectionString);
  if (
    !['postgresql:', 'postgres:'].includes(uri.protocol) ||
    uri.hostname !== '127.0.0.1' ||
    !uri.password ||
    !uri.pathname.startsWith('/udm_') ||
    uri.search ||
    uri.hash
  )
    throw new Error('Expected explicit local candidate database URL');
  const spool = await createSpool(directory);
  const db = createLocalDatabase({ connectionString, ownerId, masterKey });
  let queue,
    interval,
    busy = false,
    stopped = false,
    currentTick,
    closing;
  const active = new Map();
  async function execute(message) {
    const work = await db.claim(message);
    if (!work) return;
    const controller = new AbortController();
    active.set(work.guard.jobId, controller);
    const timer = setTimeout(
      () => controller.abort(),
      Math.max(1, work.deadlineAt - Date.now() - 1000),
    );
    let heartbeat;
    const beat = setInterval(() => {
      if (heartbeat || controller.signal.aborted) return;
      heartbeat = db
        .heartbeat(work)
        .then(
          (ok) => {
            if (!ok) controller.abort();
          },
          () => controller.abort(),
        )
        .finally(() => {
          heartbeat = undefined;
        });
    }, 15000);
    const operation = {
      operationId: randomUUID(),
      startedAt: new Date().toISOString(),
      deadlineAt: new Date(work.deadlineAt).toISOString(),
    };
    let result;
    try {
      if (work.kind === 'inspection' && work.stage === 'extracting') {
        const extraction = await media.inspect(work.url, operation, controller.signal);
        result = extraction.ok
          ? { ok: true, candidate: extraction.value }
          : { ok: false, error: extraction.error.code };
      } else if (work.kind === 'download' && work.stage === 'downloading') {
        const download = await spool.writeChunks(
          work.artifact,
          async (append, resume) => {
            if (media.downloadTo)
              return media.downloadTo(work.selection, operation, controller.signal, append, resume);
            if (resume) return { ok: false, error: { code: 'POLICY_DENIED' } };
            const legacy = await media.download(work.selection, operation, controller.signal);
            if (legacy.ok && !controller.signal.aborted) await append(legacy.value, 0);
            return controller.signal.aborted ? { ok: false, error: { code: 'CANCELLED' } } : legacy;
          },
          {
            checkpoint: work.checkpoint,
            saveCheckpoint: (checkpoint) => db.saveCheckpoint(work, checkpoint),
          },
        );
        result = download.ok ? { ok: true } : { ok: false, error: download.error.code };
      } else {
        if (work.kind === 'download') await spool.verify(work.artifact);
        result = { ok: true };
      }
      if (controller.signal.aborted) result = { ok: false, error: 'CANCELLED' };
    } catch {
      result = { ok: false, error: 'OPERATION_FAILED' };
    } finally {
      clearTimeout(timer);
      clearInterval(beat);
      await heartbeat;
      active.delete(work.guard.jobId);
    }
    // Do not catch an ambiguous DB commit as a failed media operation.
    await db.finish(work, result);
  }
  async function tick() {
    if (busy || stopped) return;
    busy = true;
    try {
      for (const artifactId of await db.sweep()) {
        try {
          await spool.remove(artifactId);
          await db.markDeleted(artifactId);
        } catch {
          /* keep charge, retry */
        }
      }
      for (const dispatch of await db.takeDispatches()) {
        try {
          await queue.publish(dispatch);
          await db.published(dispatch.eventId);
        } catch {
          /* durable dispatch remains due for reissue */
        }
      }
    } catch {
      /* bounded poll retry; no raw database or URLs in diagnostics */
    } finally {
      busy = false;
    }
  }
  try {
    await db.initialize();
    await db.registerWorker(spool.scopeKey);
    queue = await createLocalQueue({ redisUrl, ownerId, execute });
    const trigger = () => {
      if (!busy && !stopped) currentTick = tick();
    };
    interval = setInterval(trigger, 500);
    trigger();
  } catch (e) {
    await db.close();
    throw e;
  }
  return Object.freeze({
    storageMode: 'durable',
    inspect: translate(db.inspect),
    download: translate(db.download),
    list: translate(db.list),
    cancel: translate(async (id) => {
      const result = await db.cancel(id);
      active.get(id)?.abort();
      return result;
    }),
    transferControl: translate(async (id, action, version) => {
      const result = await db.transferControl(id, action, version);
      if (action === 'pause') active.get(id)?.abort();
      return result;
    }),
    asset: translate(async (id) => {
      if (stopped) throw new PreviewError('DURABLE_OPERATION_FAILED', 503);
      const first = await db.asset(id);
      if (stopped) throw new PreviewError('DURABLE_OPERATION_FAILED', 503);
      const asset = await spool.openVerified(first);
      try {
        const current = await db.asset(id);
        if (
          first.id !== current.id ||
          first.digest !== current.digest ||
          first.bytes !== current.bytes
        )
          throw new LocalDatabaseError('NOT_FOUND', 404);
        return asset;
      } catch (e) {
        await asset.close();
        throw e;
      }
    }),
    remove: translate(db.remove),
    stop() {
      if (closing) return closing;
      stopped = true;
      clearInterval(interval);
      for (const controller of active.values()) controller.abort();
      closing = (async () => {
        try {
          await currentTick;
          await queue.close();
          if (spool.idle()) await db.retireWorker();
        } finally {
          await db.close();
        }
      })();
      return closing;
    },
  });
}

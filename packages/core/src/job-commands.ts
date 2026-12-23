import { err, ok, type Result } from '@udm/contracts';
import type { IdGenerator } from './operation-context.js';
import {
  createJob,
  isJobId,
  pendingDispatch,
  transitionJob,
  type JobDispatch,
  type JobError,
  type JobState,
  type JobStatus,
  type NewJob,
  type OwnerAction,
} from './job-state.js';

/** Internal authorized principal identity; transport and authentication arrive later. */
export interface JobCommand {
  readonly ownerId: string;
  readonly jobId: string;
  readonly action: OwnerAction;
  readonly key: string;
  /** Trusted canonical payload identity. The HTTP canonicalizer remains CR-012. */
  readonly requestFingerprint: string;
  readonly expectedVersion: bigint | null;
}
export interface CommandReceipt {
  readonly jobId: string;
  readonly version: bigint;
  readonly status: JobStatus;
}
export interface CommandRecord {
  readonly commandId: string;
  readonly ownerId: string;
  readonly targetId: string;
  readonly action: OwnerAction;
  readonly key: string;
  readonly requestFingerprint: string;
  readonly generation: bigint;
  readonly receipt: CommandReceipt;
}
export interface JobCommandEvent {
  readonly schemaVersion: 1;
  readonly eventId: string;
  readonly commandId: string;
  readonly jobId: string;
  readonly version: bigint;
  readonly status: JobStatus;
  readonly action: OwnerAction;
  readonly at: number;
}
export type JobCommandError =
  JobError | 'NOT_AUTHORIZED' | 'KEY_CONFLICT' | 'PRECONDITION_REQUIRED' | 'INVALID_COMMAND';

/**
 * Short-lived transaction-bound application operations. Implementations exclusively
 * own their tables and enforce the ADR-008 lock order. No external IO is permitted
 * inside a transaction. Every rejected write must throw and roll back the whole unit.
 */
export interface TransactionOperations {
  readonly authorization: {
    /** Checks current principal/ownership before idempotency access, under the owner guard. */
    canControl(ownerId: string, jobId: string): Promise<boolean>;
  };
  readonly idempotency: {
    /** Serializes the owner + action + key identity even when no record exists. */
    lockAndRead(ownerId: string, action: OwnerAction, key: string): Promise<CommandRecord | null>;
    store(record: CommandRecord): Promise<void>;
  };
  readonly jobs: {
    lock(ownerId: string, jobId: string): Promise<JobState | null>;
    /** Current authorized source/capability and checkpoint identity, with no network IO. */
    verifiedResumeCheckpoint(job: JobState): Promise<string | null>;
    /** Reauthorize the selection and resolve the new operation deadline. */
    prepareRetry(job: JobState): Promise<Omit<NewJob, 'jobId' | 'parentId'> | null>;
    /**
     * Conditional mutation under the same job lock. Throw on a failed predicate.
     * Owns command, attempt/lease reconciliation, required reservation release and history.
     */
    apply(
      before: JobState,
      after: JobState,
      record: CommandRecord,
      event: JobCommandEvent,
    ): Promise<void>;
    /** Creates a new authorized successor and records the command and event. */
    createSuccessor(
      parent: JobState,
      successor: JobState,
      record: CommandRecord,
      event: JobCommandEvent,
    ): Promise<void>;
  };
  readonly outbox: {
    append(dispatch: JobDispatch): Promise<void>;
  };
  readonly audit: {
    append(record: CommandRecord, event: JobCommandEvent): Promise<void>;
  };
  /** Database guard instant after the relevant locks have been acquired. */
  now(): Promise<number>;
}
export interface UnitOfWork {
  /**
   * Operations expire at scope exit; a result is visible only after commit.
   * Adapter handles rollback, at most three total transaction attempts inside the
   * original deadline, and a fresh durable lookup after an ambiguous commit.
   * No nested transactions or queue publication.
   */
  run<T>(work: (operations: TransactionOperations) => Promise<T>): Promise<T>;
}

function receipt(job: JobState): CommandReceipt {
  return Object.freeze({ jobId: job.jobId, version: job.version, status: job.status });
}

class CommandRejection extends Error {
  readonly code: JobCommandError;
  constructor(code: JobCommandError) {
    super(code);
    this.code = code;
  }
}
function reject(code: JobCommandError): never {
  throw new CommandRejection(code);
}

/** Owner command orchestration. Engines cannot invoke a database or broker here. */
export class JobCommandService {
  readonly #uow: UnitOfWork;
  readonly #ids: IdGenerator;

  constructor(uow: UnitOfWork, ids: IdGenerator) {
    this.#uow = uow;
    this.#ids = ids;
  }

  async execute(input: JobCommand): Promise<Result<CommandReceipt, JobCommandError>> {
    // Snapshot primitive values before crossing any async boundary.
    const command = Object.freeze({ ...input });
    if (
      !command.ownerId ||
      !command.jobId ||
      !command.key ||
      command.key.length > 128 ||
      !command.requestFingerprint
    ) {
      return err('INVALID_COMMAND');
    }
    try {
      return await this.#uow.run(async (tx) => {
        if (!(await tx.authorization.canControl(command.ownerId, command.jobId)))
          return reject('NOT_AUTHORIZED');
        const previous = await tx.idempotency.lockAndRead(
          command.ownerId,
          command.action,
          command.key,
        );
        if (previous) {
          if (
            previous.ownerId !== command.ownerId ||
            previous.action !== command.action ||
            previous.targetId !== command.jobId ||
            previous.requestFingerprint !== command.requestFingerprint
          )
            return reject('KEY_CONFLICT');
          return ok(previous.receipt);
        }
        if (command.expectedVersion === null) return reject('PRECONDITION_REQUIRED');
        const before = await tx.jobs.lock(command.ownerId, command.jobId);
        if (!before || before.ownerId !== command.ownerId || before.jobId !== command.jobId)
          return reject('NOT_AUTHORIZED');
        if (before.version !== command.expectedVersion) return reject('STALE_VERSION');
        // Read all durable prerequisites before the time guard.
        const checkpoint =
          command.action === 'resume' ? await tx.jobs.verifiedResumeCheckpoint(before) : null;
        const preparation =
          command.action === 'retry' && before.status === 'failed'
            ? await tx.jobs.prepareRetry(before)
            : null;
        const now = await tx.now();
        let next: Result<JobState, JobCommandError>;
        if (command.action === 'retry') {
          if (before.status !== 'failed') return reject('INVALID_TRANSITION');
          if (
            !preparation ||
            preparation.ownerId !== before.ownerId ||
            preparation.kind !== before.kind
          )
            return reject('NOT_AUTHORIZED');
          next = createJob(
            { ...preparation, parentId: before.jobId, jobId: this.#ids.next() },
            now,
          );
        } else {
          next = transitionJob(
            before,
            command.action === 'resume'
              ? { type: 'resume', version: before.version, verifiedCheckpointId: checkpoint }
              : { type: command.action, version: before.version },
            now,
          );
        }
        if (!next.ok) return reject(next.error);
        const after = next.value;
        const commandId = this.#ids.next();
        const eventId = this.#ids.next();
        if (!isJobId(commandId) || !isJobId(eventId) || commandId === eventId)
          throw new TypeError('Invalid command identity');
        const result = receipt(after);
        const record: CommandRecord = Object.freeze({
          commandId,
          ownerId: before.ownerId,
          targetId: before.jobId,
          action: command.action,
          key: command.key,
          requestFingerprint: command.requestFingerprint,
          generation: before.generation,
          receipt: result,
        });
        const event: JobCommandEvent = Object.freeze({
          schemaVersion: 1,
          eventId,
          commandId,
          jobId: after.jobId,
          version: after.version,
          status: after.status,
          action: command.action,
          at: now,
        });
        if (command.action === 'retry') await tx.jobs.createSuccessor(before, after, record, event);
        else await tx.jobs.apply(before, after, record, event);
        // No new dispatch for pause or cancel. Resume and a successor have a new identity.
        const dispatch = pendingDispatch(after, eventId);
        if (dispatch) await tx.outbox.append(dispatch);
        await tx.audit.append(record, event);
        await tx.idempotency.store(record);
        return ok(result);
      });
    } catch (error) {
      // Domain rejections are surfaced only after the transaction aborted.
      // Other exceptions are infrastructure failures and must remain failures.
      if (error instanceof CommandRejection) return err(error.code);
      throw error;
    }
  }
}

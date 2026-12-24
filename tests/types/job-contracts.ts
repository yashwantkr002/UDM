import type {
  JobDispatch,
  JobState,
  JobCommand,
  TransactionOperations,
  UnitOfWork,
} from '@udm/core';

export function version(job: JobState): bigint {
  // @ts-expect-error Aggregate mutation must use the state machine.
  job.version = 1n;
  return job.version;
}

export function dispatchGeneration(dispatch: JobDispatch): string {
  // @ts-expect-error Queue contract excludes sensitive source data.
  dispatch.url;
  return dispatch.generation;
}

export function executeWithin(uow: UnitOfWork, command: JobCommand): Promise<boolean> {
  return uow.run(async (tx: TransactionOperations) => {
    // @ts-expect-error No raw SQL or transaction client.
    tx.prisma;
    // @ts-expect-error No queue connection or nested transaction.
    tx.queue;
    return tx.authorization.canControl(command.ownerId, command.jobId);
  });
}

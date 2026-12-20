import {
  createDocumentClient,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import type { WorkflowPointerInput } from './wf-validate-input';

export type PersistAction =
  | 'COMMIT_PLAN'
  | 'STAGE_OPTIONS'
  | 'RECORD_INFEASIBLE'
  | 'RECORD_ERROR';

export interface PersistResultInput extends WorkflowPointerInput {
  readonly action: PersistAction;
  readonly validation?: {
    readonly feasible?: boolean;
    readonly diagnostics?: readonly string[];
  };
  readonly solve?: {
    readonly feasible?: boolean;
    readonly diagnostics?: readonly string[];
  };
  readonly repair?: {
    readonly feasible?: boolean;
    readonly diagnostics?: readonly string[];
  };
  readonly evaluation?: {
    readonly valid?: boolean;
    readonly hardViolationCount?: number;
    readonly diagnostics?: readonly string[];
  };
  readonly error?: {
    readonly Error?: string;
    readonly Cause?: string;
  };
}

export interface PersistResultOutput {
  readonly action: PersistAction;
  readonly committed: boolean;
  readonly conflict?: boolean;
  readonly planVersion?: number;
  readonly idempotentReplay?: boolean;
}

export function createWfPersistResultHandler(getRepo: () => ShaadiSimRepository) {
  return async (input: PersistResultInput): Promise<PersistResultOutput> => {
    const startedAt = Date.now();
    const repo = getRepo();

    if (input.action === 'STAGE_OPTIONS') {
      const [candidate, evalItem] = await Promise.all([
        repo.getStagingCandidate(input.weddingId, input.executionId),
        repo.getStagingEvaluation(input.weddingId, input.executionId),
      ]);

      if (!candidate || !evalItem || !evalItem.evaluation.valid) {
        await repo.markExecutionTerminal({
          weddingId: input.weddingId,
          executionId: input.executionId,
          status: 'FAILED',
          failureCategory: 'INFEASIBLE',
          error: 'No valid repair alternatives were staged for selection.',
        });
        return { action: 'STAGE_OPTIONS', committed: false };
      }

      await repo.markExecutionAwaitingSelection(
        input.weddingId,
        input.executionId,
      );

      console.info(
        JSON.stringify({
          event: 'WF_PERSIST_RESULT',
          action: 'STAGE_OPTIONS',
          weddingId: input.weddingId,
          executionId: input.executionId,
          persistenceOutcome: 'AWAITING_SELECTION',
          optionCount: candidate.options?.length ?? 0,
          durationMs: Date.now() - startedAt,
        }),
      );

      return { action: 'STAGE_OPTIONS', committed: false };
    }

    if (input.action === 'COMMIT_PLAN') {
      await repo.updateExecutionStep(
        input.weddingId,
        input.executionId,
        'PERSISTING_PLAN',
      );

      const [candidate, evalItem] = await Promise.all([
        repo.getStagingCandidate(input.weddingId, input.executionId),
        repo.getStagingEvaluation(input.weddingId, input.executionId),
      ]);

      if (!candidate || !evalItem) {
        throw new Error(
          `Staging candidate or evaluation missing for execution "${input.executionId}".`,
        );
      }

      if (!evalItem.evaluation.valid || evalItem.evaluation.hardViolationCount > 0) {
        await repo.markExecutionTerminal({
          weddingId: input.weddingId,
          executionId: input.executionId,
          status: 'FAILED',
          failureCategory: 'INFEASIBLE',
          error: 'Candidate failed final hard-constraint verification before commit.',
          violations: evalItem.evaluation.violations,
        });
        return { action: 'COMMIT_PLAN', committed: false };
      }

      const committed = await repo.commitPlanTransaction({
        weddingId: input.weddingId,
        ownerId: input.ownerId,
        executionId: input.executionId,
        workflowType: input.workflowType,
        expectedBaseVersion: input.expectedBaseVersion,
        expectedWeddingRevision: input.expectedWeddingRevision,
        plan: candidate.plan,
        evaluation: evalItem.evaluation,
        diff: candidate.diff,
        existingMovedCount: candidate.existingMovedCount,
        options: candidate.options,
        updatedGuests: candidate.updatedGuests,
      });

      if (!committed.committed) {
        console.info(
          JSON.stringify({
            event: 'WF_PERSIST_RESULT',
            action: 'COMMIT_PLAN',
            weddingId: input.weddingId,
            executionId: input.executionId,
            persistenceOutcome: 'CONFLICT',
            failureCategory: 'STALE_BASE_VERSION',
            durationMs: Date.now() - startedAt,
          }),
        );
        return {
          action: 'COMMIT_PLAN',
          committed: false,
          conflict: true,
        };
      }

      console.info(
        JSON.stringify({
          event: 'WF_PERSIST_RESULT',
          action: 'COMMIT_PLAN',
          weddingId: input.weddingId,
          executionId: input.executionId,
          persistenceOutcome: committed.idempotentReplay ? 'IDEMPOTENT_REPLAY' : 'COMMITTED',
          planVersion: committed.planVersion,
          durationMs: Date.now() - startedAt,
        }),
      );

      return {
        action: 'COMMIT_PLAN',
        committed: true,
        planVersion: committed.planVersion,
        idempotentReplay: committed.idempotentReplay,
      };
    }

    if (input.action === 'RECORD_INFEASIBLE') {
      const evalItem = await repo.getStagingEvaluation(
        input.weddingId,
        input.executionId,
      );
      const diagnostics = [
        ...(input.validation?.diagnostics ?? []),
        ...(input.solve?.diagnostics ?? []),
        ...(input.repair?.diagnostics ?? []),
        ...(input.evaluation?.diagnostics ?? []),
      ];

      await repo.markExecutionTerminal({
        weddingId: input.weddingId,
        executionId: input.executionId,
        status: 'FAILED',
        failureCategory: 'INFEASIBLE',
        error:
          diagnostics[0] ??
          'The seating constraints could not be satisfied simultaneously.',
        diagnostics: diagnostics.length > 0 ? diagnostics : undefined,
        violations: evalItem?.evaluation.violations,
      });

      console.info(
        JSON.stringify({
          event: 'WF_PERSIST_RESULT',
          action: 'RECORD_INFEASIBLE',
          weddingId: input.weddingId,
          executionId: input.executionId,
          persistenceOutcome: 'RECORDED_INFEASIBLE',
          failureCategory: 'INFEASIBLE',
          durationMs: Date.now() - startedAt,
        }),
      );

      return {
        action: 'RECORD_INFEASIBLE',
        committed: false,
      };
    }

    // RECORD_ERROR
    const errCode = input.error?.Error ?? 'WorkflowTaskError';
    const errCause = input.error?.Cause ?? 'An unexpected workflow error occurred.';
    const sanitized = `${errCode}: ${errCause}`.slice(0, 500);

    await repo.markExecutionTerminal({
      weddingId: input.weddingId,
      executionId: input.executionId,
      status: 'FAILED',
      failureCategory: 'SYSTEM_ERROR',
      error: sanitized,
    });

    console.info(
      JSON.stringify({
        event: 'WF_PERSIST_RESULT',
        action: 'RECORD_ERROR',
        weddingId: input.weddingId,
        executionId: input.executionId,
        persistenceOutcome: 'RECORDED_ERROR',
        failureCategory: 'SYSTEM_ERROR',
        errorCode: errCode,
        durationMs: Date.now() - startedAt,
      }),
    );

    return {
      action: 'RECORD_ERROR',
      committed: false,
    };
  };
}

let cachedRepo: ShaadiSimRepository | null = null;

export const handler = createWfPersistResultHandler(() => {
  const tableName = process.env.TABLE_NAME;
  if (!tableName) throw new Error('TABLE_NAME is not set.');
  cachedRepo ??= new ShaadiSimRepository(createDocumentClient(), tableName);
  return cachedRepo;
});

import { solveSeating } from '../../../shared/solver';
import {
  createDocumentClient,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import type { WorkflowPointerInput } from './wf-validate-input';

export interface SolveSeatingOutput {
  readonly feasible: boolean;
  readonly diagnostics: readonly string[];
  readonly iterations: number;
  readonly candidateStored: boolean;
}

export function createWfSolveSeatingHandler(getRepo: () => ShaadiSimRepository) {
  return async (input: WorkflowPointerInput): Promise<SolveSeatingOutput> => {
    const repo = getRepo();
    await repo.updateExecutionStep(
      input.weddingId,
      input.executionId,
      'SOLVING_SEATING',
    );

    const [meta, guestsItem] = await Promise.all([
      repo.getWeddingMeta(input.weddingId, true),
      repo.getWeddingGuests(input.weddingId, true),
    ]);

    if (!meta || !guestsItem) {
      return {
        feasible: false,
        diagnostics: ['Wedding metadata or guest roster is missing.'],
        iterations: 0,
        candidateStored: false,
      };
    }

    const result = solveSeating(
      guestsItem.guests,
      meta.tables,
      meta.zones,
      input.seed,
      input.atHour,
      input.expectedBaseVersion + 1,
    );

    if (!result.feasible || !result.plan) {
      return {
        feasible: false,
        diagnostics: result.feasibility.diagnostics,
        iterations: result.iterations,
        candidateStored: false,
      };
    }

    // Idempotent overwrite to execution-scoped staging key (avoids 256 KiB SFN payload cap)
    await repo.putStagingCandidate(
      {
        executionId: input.executionId,
        plan: result.plan,
      },
      input.weddingId,
    );

    return {
      feasible: true,
      diagnostics: [],
      iterations: result.iterations,
      candidateStored: true,
    };
  };
}

let cachedRepo: ShaadiSimRepository | null = null;

export const handler = createWfSolveSeatingHandler(() => {
  const tableName = process.env.TABLE_NAME;
  if (!tableName) throw new Error('TABLE_NAME is not set.');
  cachedRepo ??= new ShaadiSimRepository(createDocumentClient(), tableName);
  return cachedRepo;
});

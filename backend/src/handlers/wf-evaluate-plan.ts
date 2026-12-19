import { evaluatePlan } from '../../../shared/solver';
import {
  createDocumentClient,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import type { WorkflowPointerInput } from './wf-validate-input';

export interface EvaluatePlanInput extends WorkflowPointerInput {
  readonly solve?: { readonly feasible: boolean; readonly diagnostics?: readonly string[] };
  readonly repair?: { readonly feasible: boolean; readonly diagnostics?: readonly string[] };
}

export interface EvaluatePlanOutput {
  readonly valid: boolean;
  readonly hardViolationCount: number;
  readonly score: number;
  readonly diagnostics: readonly string[];
}

export function createWfEvaluatePlanHandler(getRepo: () => ShaadiSimRepository) {
  return async (input: EvaluatePlanInput): Promise<EvaluatePlanOutput> => {
    const repo = getRepo();
    await repo.updateExecutionStep(
      input.weddingId,
      input.executionId,
      'EVALUATING_PLAN',
    );

    const priorFeasible =
      (input.solve ? input.solve.feasible : true) &&
      (input.repair ? input.repair.feasible : true);

    if (!priorFeasible) {
      const diagnostics = [
        ...(input.solve?.diagnostics ?? []),
        ...(input.repair?.diagnostics ?? []),
      ];
      return {
        valid: false,
        hardViolationCount: 1,
        score: 0,
        diagnostics:
          diagnostics.length > 0
            ? diagnostics
            : ['Solver could not produce a feasible seating candidate.'],
      };
    }

    const [meta, guestsItem, candidate] = await Promise.all([
      repo.getWeddingMeta(input.weddingId, true),
      repo.getWeddingGuests(input.weddingId, true),
      repo.getStagingCandidate(input.weddingId, input.executionId),
    ]);

    if (!meta || !guestsItem || !candidate) {
      return {
        valid: false,
        hardViolationCount: 1,
        score: 0,
        diagnostics: ['Candidate seating plan could not be loaded for evaluation.'],
      };
    }

    const targetGuests = candidate.updatedGuests ?? guestsItem.guests;
    const evaluation = evaluatePlan(
      candidate.plan,
      targetGuests,
      meta.tables,
      meta.zones,
      input.atHour,
    );

    await repo.putStagingEvaluation(
      input.weddingId,
      input.executionId,
      evaluation,
    );

    return {
      valid: evaluation.valid,
      hardViolationCount: evaluation.hardViolationCount,
      score: evaluation.score,
      diagnostics: evaluation.violations.map((v) => v.message),
    };
  };
}

let cachedRepo: ShaadiSimRepository | null = null;

export const handler = createWfEvaluatePlanHandler(() => {
  const tableName = process.env.TABLE_NAME;
  if (!tableName) throw new Error('TABLE_NAME is not set.');
  cachedRepo ??= new ShaadiSimRepository(createDocumentClient(), tableName);
  return cachedRepo;
});

import { evaluatePlan } from '../../../shared/solver';
import {
  createDocumentClient,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import type { SolveSeatingOutput } from './wf-solve-seating';
import type { WorkflowPointerInput } from './wf-validate-input';

export interface EvaluatePlanInput extends WorkflowPointerInput {
  readonly candidates?: readonly SolveSeatingOutput[];
  readonly solve?: { readonly feasible: boolean; readonly diagnostics?: readonly string[] };
  readonly repair?: { readonly feasible: boolean; readonly diagnostics?: readonly string[] };
}

export interface EvaluatePlanOutput {
  readonly valid: boolean;
  readonly hardViolationCount: number;
  readonly score: number;
  readonly winningSeed?: number;
  readonly candidateCount?: number;
  readonly feasibleCandidateCount?: number;
  readonly diagnostics: readonly string[];
}

/**
 * Deterministic candidate ranking matching Stage 3 `CANDIDATE_RANKING_RULE`:
 * feasible & 0 hard violations -> fewest hard violations -> highest score ->
 * highest warmth -> highest togetherness -> lowest seed.
 */
function rankSolveOutputs(
  candidates: readonly SolveSeatingOutput[],
): readonly SolveSeatingOutput[] {
  return [...candidates].sort((a, b) => {
    const aValid = a.feasible && a.candidateStored && a.hardViolationCount === 0 ? 1 : 0;
    const bValid = b.feasible && b.candidateStored && b.hardViolationCount === 0 ? 1 : 0;
    if (aValid !== bValid) return bValid - aValid;
    if (a.hardViolationCount !== b.hardViolationCount) {
      return a.hardViolationCount - b.hardViolationCount;
    }
    if (a.score !== b.score) return b.score - a.score;
    const aWarmth = a.subscores?.warmth ?? 0;
    const bWarmth = b.subscores?.warmth ?? 0;
    if (aWarmth !== bWarmth) return bWarmth - aWarmth;
    const aTogether = a.subscores?.togetherness ?? 0;
    const bTogether = b.subscores?.togetherness ?? 0;
    if (aTogether !== bTogether) return bTogether - aTogether;
    return a.seed - b.seed;
  });
}

export function createWfEvaluatePlanHandler(getRepo: () => ShaadiSimRepository) {
  return async (input: EvaluatePlanInput): Promise<EvaluatePlanOutput> => {
    const startedAt = Date.now();
    const repo = getRepo();
    await repo.updateExecutionStep(
      input.weddingId,
      input.executionId,
      'EVALUATING_AND_RANKING_PLAN',
    );

    const hasParallelCandidates =
      Array.isArray(input.candidates) && input.candidates.length > 0;

    if (hasParallelCandidates) {
      const candidates = input.candidates ?? [];
      const ranked = rankSolveOutputs(candidates);
      const feasibleCandidates = ranked.filter(
        (c) => c.feasible && c.candidateStored && c.hardViolationCount === 0,
      );
      const winner = feasibleCandidates[0];

      if (!winner) {
        const diagnostics = candidates.flatMap((c) => c.diagnostics);
        console.info(
          JSON.stringify({
            event: 'WF_EVALUATE_AND_RANK',
            weddingId: input.weddingId,
            executionId: input.executionId,
            candidateCount: candidates.length,
            feasibleCandidateCount: 0,
            valid: false,
            durationMs: Date.now() - startedAt,
          }),
        );
        return {
          valid: false,
          hardViolationCount: 1,
          score: 0,
          candidateCount: candidates.length,
          feasibleCandidateCount: 0,
          diagnostics:
            diagnostics.length > 0
              ? diagnostics
              : ['None of the parallel solver candidates satisfied all hard constraints.'],
        };
      }

      const [meta, guestsItem, winnerStaging] = await Promise.all([
        repo.getWeddingMeta(input.weddingId, true),
        repo.getWeddingGuests(input.weddingId, true),
        repo.getStagingCandidate(
          input.weddingId,
          input.executionId,
          winner.candidateKey,
        ),
      ]);

      if (!meta || !guestsItem || !winnerStaging) {
        return {
          valid: false,
          hardViolationCount: 1,
          score: 0,
          candidateCount: candidates.length,
          feasibleCandidateCount: feasibleCandidates.length,
          diagnostics: ['Winning candidate seating plan could not be loaded for independent evaluation.'],
        };
      }

      // Independent post-solve verification using shared/solver/evaluate.ts
      const evaluation = evaluatePlan(
        winnerStaging.plan,
        guestsItem.guests,
        meta.tables,
        meta.zones,
        input.atHour,
      );

      // Promote winning plan to canonical execution staging key for WfPersistResultFunction
      await Promise.all([
        repo.putStagingCandidate(
          {
            executionId: input.executionId,
            plan: winnerStaging.plan,
          },
          input.weddingId,
        ),
        repo.putStagingEvaluation(
          input.weddingId,
          input.executionId,
          evaluation,
        ),
      ]);

      console.info(
        JSON.stringify({
          event: 'WF_EVALUATE_AND_RANK',
          weddingId: input.weddingId,
          executionId: input.executionId,
          candidateCount: candidates.length,
          feasibleCandidateCount: feasibleCandidates.length,
          winningSeed: winner.seed,
          score: evaluation.score,
          valid: evaluation.valid,
          hardViolationCount: evaluation.hardViolationCount,
          durationMs: Date.now() - startedAt,
        }),
      );

      return {
        valid: evaluation.valid,
        hardViolationCount: evaluation.hardViolationCount,
        score: evaluation.score,
        winningSeed: winner.seed,
        candidateCount: candidates.length,
        feasibleCandidateCount: feasibleCandidates.length,
        diagnostics: evaluation.violations.map((v) => v.message),
      };
    }

    // Legacy single-candidate / Late RSVP path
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

    console.info(
      JSON.stringify({
        event: 'WF_EVALUATE_PLAN',
        workflowType: input.workflowType,
        weddingId: input.weddingId,
        executionId: input.executionId,
        score: evaluation.score,
        valid: evaluation.valid,
        hardViolationCount: evaluation.hardViolationCount,
        durationMs: Date.now() - startedAt,
      }),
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

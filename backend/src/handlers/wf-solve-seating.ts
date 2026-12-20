import type { EvaluationSubscores } from '../../../shared/domain/types';
import { generateCandidatePlan } from '../../../shared/solver';
import {
  createDocumentClient,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import type { WorkflowPointerInput } from './wf-validate-input';

export interface SolveSeatingInput extends WorkflowPointerInput {
  /** Explicit per-branch seed supplied by Step Functions Map state. */
  readonly candidateSeed?: number;
}

export interface SolveSeatingOutput {
  readonly seed: number;
  readonly feasible: boolean;
  readonly status: string;
  readonly score: number;
  readonly hardViolationCount: number;
  readonly subscores: EvaluationSubscores | null;
  readonly diagnostics: readonly string[];
  readonly iterations: number;
  readonly runtimeMs: number;
  readonly candidateStored: boolean;
  readonly candidateKey?: string;
}

export function createWfSolveSeatingHandler(getRepo: () => ShaadiSimRepository) {
  return async (input: SolveSeatingInput): Promise<SolveSeatingOutput> => {
    const startedAt = Date.now();
    const repo = getRepo();
    const activeSeed =
      input.candidateSeed !== undefined ? input.candidateSeed : input.seed;
    const candidateKey =
      input.candidateSeed !== undefined ? String(activeSeed) : undefined;

    await repo.updateExecutionStep(
      input.weddingId,
      input.executionId,
      'SOLVING_CANDIDATES',
    );

    const [meta, guestsItem] = await Promise.all([
      repo.getWeddingMeta(input.weddingId, true),
      repo.getWeddingGuests(input.weddingId, true),
    ]);

    if (!meta || !guestsItem) {
      return {
        seed: activeSeed,
        feasible: false,
        status: 'structural_conflict',
        score: 0,
        hardViolationCount: 1,
        subscores: null,
        diagnostics: ['Wedding metadata or guest roster is missing.'],
        iterations: 0,
        runtimeMs: Date.now() - startedAt,
        candidateStored: false,
      };
    }

    const candidate = generateCandidatePlan(
      guestsItem.guests,
      meta.tables,
      meta.zones,
      activeSeed,
      input.atHour,
      input.expectedBaseVersion + 1,
    );

    if (!candidate.feasible || !candidate.plan) {
      console.info(
        JSON.stringify({
          event: 'WF_SOLVE_CANDIDATE',
          weddingId: input.weddingId,
          executionId: input.executionId,
          seed: activeSeed,
          feasible: false,
          status: candidate.status,
          iterations: candidate.searchStats.movesAccepted,
          durationMs: Date.now() - startedAt,
        }),
      );
      return {
        seed: activeSeed,
        feasible: false,
        status: candidate.status,
        score: 0,
        hardViolationCount: candidate.hardViolationCount,
        subscores: null,
        diagnostics: candidate.feasibility.diagnostics,
        iterations: candidate.searchStats.movesAccepted,
        runtimeMs: candidate.searchStats.runtimeMs,
        candidateStored: false,
      };
    }

    // Idempotent overwrite to execution+seed-scoped staging key (avoids 256 KiB SFN cap)
    await repo.putStagingCandidate(
      {
        executionId: input.executionId,
        plan: candidate.plan,
      },
      input.weddingId,
      candidateKey,
    );

    console.info(
      JSON.stringify({
        event: 'WF_SOLVE_CANDIDATE',
        weddingId: input.weddingId,
        executionId: input.executionId,
        seed: activeSeed,
        feasible: true,
        score: candidate.score,
        hardViolationCount: candidate.hardViolationCount,
        iterations: candidate.searchStats.movesAccepted,
        durationMs: Date.now() - startedAt,
      }),
    );

    return {
      seed: activeSeed,
      feasible: true,
      status: candidate.status,
      score: candidate.score,
      hardViolationCount: candidate.hardViolationCount,
      subscores: candidate.subscores,
      diagnostics: [],
      iterations: candidate.searchStats.movesAccepted,
      runtimeMs: candidate.searchStats.runtimeMs,
      candidateStored: true,
      candidateKey,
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

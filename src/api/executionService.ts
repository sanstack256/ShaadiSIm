import type {
  EvaluationResult,
  Guest,
  HallZone,
  LateRsvpDelta,
  MoveRecord,
  RepairOption,
  SeatingPlan,
  SeatingTable,
} from '../domain/types';
import {
  evaluatePlan,
  repairLateRsvp,
  solveSeating,
} from '../../shared/solver';
import { apiClient, type ApiClient } from './client';

export type ExecutionMode = 'local-preview' | 'aws-authoritative';

export interface AutoSeatExecutionOutcome {
  readonly mode: ExecutionMode;
  readonly feasible: boolean;
  readonly plan: SeatingPlan | null;
  readonly evaluation: EvaluationResult | null;
  readonly diagnostics: readonly string[];
  readonly executionId?: string;
  readonly executionArn?: string;
}

export interface LateRsvpExecutionOutcome {
  readonly mode: ExecutionMode;
  readonly feasible: boolean;
  readonly plan: SeatingPlan | null;
  readonly evaluation: EvaluationResult | null;
  readonly diff: readonly MoveRecord[];
  readonly existingMovedCount: number;
  readonly options: readonly RepairOption[];
  readonly diagnostics: readonly string[];
  readonly executionId?: string;
  readonly executionArn?: string;
}

export interface SeatingExecutionService {
  readonly mode: ExecutionMode;
  runAutoSeat(params: {
    weddingId: string;
    guests: readonly Guest[];
    tables: readonly SeatingTable[];
    zones: readonly HallZone[];
    seed: number;
    atHour?: number;
    idempotencyKey?: string;
  }): Promise<AutoSeatExecutionOutcome>;
  runLateRsvp(params: {
    weddingId: string;
    currentPlan: SeatingPlan;
    existingGuests: readonly Guest[];
    delta: LateRsvpDelta;
    tables: readonly SeatingTable[];
    zones: readonly HallZone[];
    seed: number;
    atHour?: number;
    idempotencyKey?: string;
  }): Promise<LateRsvpExecutionOutcome>;
  evaluateLocal(
    plan: SeatingPlan,
    guests: readonly Guest[],
    tables: readonly SeatingTable[],
    zones: readonly HallZone[],
    atHour?: number,
  ): EvaluationResult;
}

function generateIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
}

async function pollExecutionUntilTerminal(
  client: ApiClient,
  weddingId: string,
  executionId: string,
  pollIntervalMs = 450,
  maxPolls = 60,
) {
  for (let attempt = 0; attempt < maxPolls; attempt += 1) {
    const status = await client.getExecution(weddingId, executionId);
    if (
      status.status === 'SUCCEEDED' ||
      status.status === 'FAILED' ||
      status.status === 'CONFLICT'
    ) {
      return status;
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }
  throw new Error(`Timed out waiting for execution "${executionId}" to complete.`);
}

export function createLocalExecutionService(): SeatingExecutionService {
  return {
    mode: 'local-preview',
    async runAutoSeat({ guests, tables, zones, seed, atHour = 20 }) {
      const solved = solveSeating(guests, tables, zones, seed, atHour, 1);
      return {
        mode: 'local-preview',
        feasible: solved.feasible,
        plan: solved.plan,
        evaluation: solved.evaluation,
        diagnostics: solved.feasibility.diagnostics,
      };
    },
    async runLateRsvp({
      currentPlan,
      existingGuests,
      delta,
      tables,
      zones,
      seed,
      atHour = 20,
    }) {
      const repaired = repairLateRsvp(
        currentPlan,
        delta,
        existingGuests,
        tables,
        zones,
        seed,
        atHour,
      );
      return {
        mode: 'local-preview',
        feasible: repaired.feasible,
        plan: repaired.bestOption?.plan ?? null,
        evaluation: repaired.bestOption?.evaluation ?? null,
        diff: repaired.bestOption?.movedGuests ?? [],
        existingMovedCount: repaired.bestOption?.existingMovedCount ?? 0,
        options: repaired.options,
        diagnostics: repaired.feasibility.diagnostics,
      };
    },
    evaluateLocal: (plan, guests, tables, zones, atHour = 20) =>
      evaluatePlan(plan, guests, tables, zones, atHour),
  };
}

export function createAwsExecutionService(
  client: ApiClient = apiClient,
  pollIntervalMs = 450,
): SeatingExecutionService {
  return {
    mode: 'aws-authoritative',
    async runAutoSeat({
      weddingId,
      seed,
      atHour = 20,
      idempotencyKey = generateIdempotencyKey('autoseat'),
    }) {
      const started = await client.startAutoSeat(
        weddingId,
        { seed, atHour },
        idempotencyKey,
      );
      const finalStatus = await pollExecutionUntilTerminal(
        client,
        weddingId,
        started.executionId,
        pollIntervalMs,
      );

      if (finalStatus.status === 'SUCCEEDED' && finalStatus.plan) {
        return {
          mode: 'aws-authoritative',
          feasible: true,
          plan: finalStatus.plan,
          evaluation: finalStatus.evaluation ?? null,
          diagnostics: [],
          executionId: finalStatus.executionId,
          executionArn: finalStatus.executionArn,
        };
      }

      return {
        mode: 'aws-authoritative',
        feasible: false,
        plan: null,
        evaluation: null,
        diagnostics: finalStatus.diagnostics ?? [
          finalStatus.error ?? 'Auto-seat workflow did not succeed.',
        ],
        executionId: finalStatus.executionId,
        executionArn: finalStatus.executionArn,
      };
    },
    async runLateRsvp({
      weddingId,
      currentPlan,
      delta,
      seed,
      atHour = 20,
      idempotencyKey = generateIdempotencyKey('latersvp'),
    }) {
      const started = await client.startLateRsvp(
        weddingId,
        {
          baseVersion: currentPlan.version,
          addGuests: delta.addGuests,
          removeGuestIds: delta.removeGuestIds,
          seed,
          atHour,
        },
        idempotencyKey,
      );
      const finalStatus = await pollExecutionUntilTerminal(
        client,
        weddingId,
        started.executionId,
        pollIntervalMs,
      );

      if (finalStatus.status === 'SUCCEEDED' && finalStatus.plan) {
        return {
          mode: 'aws-authoritative',
          feasible: true,
          plan: finalStatus.plan,
          evaluation: finalStatus.evaluation ?? null,
          diff: finalStatus.diff ?? [],
          existingMovedCount: finalStatus.existingMovedCount ?? 0,
          options: finalStatus.options ?? [],
          diagnostics: [],
          executionId: finalStatus.executionId,
          executionArn: finalStatus.executionArn,
        };
      }

      return {
        mode: 'aws-authoritative',
        feasible: false,
        plan: null,
        evaluation: null,
        diff: [],
        existingMovedCount: 0,
        options: [],
        diagnostics: finalStatus.diagnostics ?? [
          finalStatus.error ?? 'Late RSVP repair workflow did not succeed.',
        ],
        executionId: finalStatus.executionId,
        executionArn: finalStatus.executionArn,
      };
    },
    evaluateLocal: (plan, guests, tables, zones, atHour = 20) =>
      evaluatePlan(plan, guests, tables, zones, atHour),
  };
}

export function createExecutionService(
  client: ApiClient = apiClient,
): SeatingExecutionService {
  return client.isConfigured
    ? createAwsExecutionService(client)
    : createLocalExecutionService();
}

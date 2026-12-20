import { repairLateRsvp } from '../../../shared/solver';
import {
  createDocumentClient,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import type { WorkflowPointerInput } from './wf-validate-input';

export interface RepairRsvpOutput {
  readonly feasible: boolean;
  readonly diagnostics: readonly string[];
  readonly existingMovedCount: number;
  readonly optionCount: number;
  readonly candidateStored: boolean;
}

export function createWfRepairRsvpHandler(getRepo: () => ShaadiSimRepository) {
  return async (input: WorkflowPointerInput): Promise<RepairRsvpOutput> => {
    const startedAt = Date.now();
    const repo = getRepo();
    await repo.updateExecutionStep(
      input.weddingId,
      input.executionId,
      'REPAIRING_LATE_RSVP',
    );

    const [meta, guestsItem, execItem, basePlanItem] = await Promise.all([
      repo.getWeddingMeta(input.weddingId, true),
      repo.getWeddingGuests(input.weddingId, true),
      repo.getExecutionRecord(input.weddingId, input.executionId, true),
      repo.getPlanVersion(input.weddingId, input.expectedBaseVersion),
    ]);

    if (!meta || !guestsItem || !execItem?.delta || !basePlanItem) {
      return {
        feasible: false,
        diagnostics: ['Missing wedding, base plan, or late RSVP delta.'],
        existingMovedCount: 0,
        optionCount: 0,
        candidateStored: false,
      };
    }

    const repair = repairLateRsvp(
      basePlanItem.plan,
      execItem.delta,
      guestsItem.guests,
      meta.tables,
      meta.zones,
      input.seed,
      input.atHour,
    );

    if (!repair.feasible || !repair.bestOption) {
      console.info(
        JSON.stringify({
          event: 'WF_REPAIR_LATE_RSVP',
          weddingId: input.weddingId,
          executionId: input.executionId,
          feasible: false,
          status: repair.status,
          optionCount: 0,
          durationMs: Date.now() - startedAt,
        }),
      );
      return {
        feasible: false,
        diagnostics: repair.feasibility.diagnostics,
        existingMovedCount: 0,
        optionCount: 0,
        candidateStored: false,
      };
    }

    const removed = new Set(execItem.delta.removeGuestIds ?? []);
    const existingFiltered = guestsItem.guests.filter((g) => !removed.has(g.id));
    const existingIds = new Set(existingFiltered.map((g) => g.id));
    const updatedGuests = [
      ...existingFiltered,
      ...execItem.delta.addGuests.filter((g) => !existingIds.has(g.id)),
    ];

    await repo.putStagingCandidate(
      {
        executionId: input.executionId,
        plan: repair.bestOption.plan,
        diff: repair.bestOption.movedGuests,
        existingMovedCount: repair.bestOption.existingMovedCount,
        options: repair.options,
        strategyAudit: repair.strategyAudit,
        updatedGuests,
      },
      input.weddingId,
    );

    console.info(
      JSON.stringify({
        event: 'WF_REPAIR_LATE_RSVP',
        weddingId: input.weddingId,
        executionId: input.executionId,
        feasible: true,
        optionCount: repair.options.length,
        strategies: repair.options.map((o) => o.strategy),
        existingMovedCount: repair.bestOption.existingMovedCount,
        durationMs: Date.now() - startedAt,
      }),
    );

    return {
      feasible: true,
      diagnostics: [],
      existingMovedCount: repair.bestOption.existingMovedCount,
      optionCount: repair.options.length,
      candidateStored: true,
    };
  };
}

let cachedRepo: ShaadiSimRepository | null = null;

export const handler = createWfRepairRsvpHandler(() => {
  const tableName = process.env.TABLE_NAME;
  if (!tableName) throw new Error('TABLE_NAME is not set.');
  cachedRepo ??= new ShaadiSimRepository(createDocumentClient(), tableName);
  return cachedRepo;
});

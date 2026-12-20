import type { WorkflowType } from '../../../shared/domain/types';
import {
  buildConflictGraph,
  checkFeasibility,
  computeWarmthMap,
} from '../../../shared/solver';
import {
  createDocumentClient,
  ShaadiSimRepository,
} from '../lib/dynamodb';

export interface WorkflowPointerInput {
  readonly weddingId: string;
  readonly ownerId: string;
  readonly executionId: string;
  readonly workflowType: WorkflowType;
  readonly expectedBaseVersion: number;
  readonly expectedWeddingRevision: number;
  readonly seed: number;
  readonly atHour: number;
  readonly mode?: WorkflowType;
}

export interface ValidateInputOutput {
  readonly feasible: boolean;
  readonly status: string;
  readonly diagnostics: readonly string[];
  readonly guestCount: number;
  readonly tableCount: number;
  readonly candidateSeeds: readonly number[];
  readonly warmthSummary?: {
    readonly warmTableCount: number;
    readonly draughtTableCount: number;
    readonly dataCompleteness: string;
  };
  readonly conflictSummary?: {
    readonly keepApartEdges: number;
    readonly keepCloseEdges: number;
    readonly maxCliqueLowerBound: number;
  };
}

function deriveCandidateSeeds(baseSeed: number): readonly number[] {
  const safeBase = Math.trunc(baseSeed);
  return [safeBase, safeBase + 101, safeBase + 202];
}

export function createWfValidateInputHandler(getRepo: () => ShaadiSimRepository) {
  return async (input: WorkflowPointerInput): Promise<ValidateInputOutput> => {
    const startedAt = Date.now();
    const repo = getRepo();
    const mode = input.mode ?? input.workflowType;
    const candidateSeeds = deriveCandidateSeeds(input.seed);

    await repo.updateExecutionStep(
      input.weddingId,
      input.executionId,
      mode === 'AUTO_SEAT' ? 'VALIDATING_INPUT' : 'VALIDATING_LATE_RSVP',
    );

    const [meta, guestsItem, execItem] = await Promise.all([
      repo.getWeddingMeta(input.weddingId, true),
      repo.getWeddingGuests(input.weddingId, true),
      repo.getExecutionRecord(input.weddingId, input.executionId, true),
    ]);

    if (!meta || !guestsItem || !execItem) {
      return {
        feasible: false,
        status: 'structural_conflict',
        diagnostics: ['Wedding data or execution record could not be loaded.'],
        guestCount: 0,
        tableCount: 0,
        candidateSeeds,
      };
    }

    if (meta.ownerId !== input.ownerId) {
      return {
        feasible: false,
        status: 'structural_conflict',
        diagnostics: ['Session ownership check failed for this wedding.'],
        guestCount: guestsItem.guests.length,
        tableCount: meta.tables.length,
        candidateSeeds,
      };
    }

    if (mode === 'AUTO_SEAT') {
      const warmthMap = computeWarmthMap(meta.tables, meta.zones, input.atHour);
      const graph = buildConflictGraph(guestsItem.guests);
      const feasibility = checkFeasibility(
        guestsItem.guests,
        meta.tables,
        meta.zones,
        input.atHour,
        warmthMap,
        undefined,
        graph,
      );

      console.info(
        JSON.stringify({
          event: 'WF_VALIDATE_INPUT',
          workflowType: mode,
          weddingId: input.weddingId,
          executionId: input.executionId,
          feasible: feasibility.feasible,
          feasibilityStatus: feasibility.status,
          guestCount: guestsItem.guests.length,
          tableCount: meta.tables.length,
          candidateCount: candidateSeeds.length,
          durationMs: Date.now() - startedAt,
        }),
      );

      return {
        feasible: feasibility.feasible,
        status: feasibility.status,
        diagnostics: feasibility.diagnostics,
        guestCount: guestsItem.guests.length,
        tableCount: meta.tables.length,
        candidateSeeds,
        warmthSummary: {
          warmTableCount: warmthMap.warmTableIds.length,
          draughtTableCount: warmthMap.draughtTableIds.length,
          dataCompleteness: warmthMap.dataCompleteness,
        },
        conflictSummary: {
          keepApartEdges: graph.keepApartEdges.length,
          keepCloseEdges: graph.keepCloseEdges.length,
          maxCliqueLowerBound: graph.maxKeepApartCliqueLowerBound,
        },
      };
    }

    // LATE_RSVP validation: verify base plan exists and merged guest list is feasible
    const basePlanItem = await repo.getPlanVersion(
      input.weddingId,
      input.expectedBaseVersion,
    );
    if (!basePlanItem) {
      return {
        feasible: false,
        status: 'structural_conflict',
        diagnostics: [
          `Base seating plan version ${input.expectedBaseVersion} was not found.`,
        ],
        guestCount: guestsItem.guests.length,
        tableCount: meta.tables.length,
        candidateSeeds,
      };
    }

    const delta = execItem.delta;
    if (!delta || delta.addGuests.length === 0) {
      return {
        feasible: false,
        status: 'structural_conflict',
        diagnostics: ['Late RSVP delta has no incoming guests to seat.'],
        guestCount: guestsItem.guests.length,
        tableCount: meta.tables.length,
        candidateSeeds,
      };
    }

    const removed = new Set(delta.removeGuestIds ?? []);
    const existingFiltered = guestsItem.guests.filter((g) => !removed.has(g.id));
    const existingIds = new Set(existingFiltered.map((g) => g.id));
    const mergedGuests = [
      ...existingFiltered,
      ...delta.addGuests.filter((g) => !existingIds.has(g.id)),
    ];

    const warmthMap = computeWarmthMap(meta.tables, meta.zones, input.atHour);
    const graph = buildConflictGraph(mergedGuests);
    const feasibility = checkFeasibility(
      mergedGuests,
      meta.tables,
      meta.zones,
      input.atHour,
      warmthMap,
      undefined,
      graph,
    );

    console.info(
      JSON.stringify({
        event: 'WF_VALIDATE_INPUT',
        workflowType: mode,
        weddingId: input.weddingId,
        executionId: input.executionId,
        feasible: feasibility.feasible,
        feasibilityStatus: feasibility.status,
        guestCount: mergedGuests.length,
        tableCount: meta.tables.length,
        durationMs: Date.now() - startedAt,
      }),
    );

    return {
      feasible: feasibility.feasible,
      status: feasibility.status,
      diagnostics: feasibility.diagnostics,
      guestCount: mergedGuests.length,
      tableCount: meta.tables.length,
      candidateSeeds,
      warmthSummary: {
        warmTableCount: warmthMap.warmTableIds.length,
        draughtTableCount: warmthMap.draughtTableIds.length,
        dataCompleteness: warmthMap.dataCompleteness,
      },
      conflictSummary: {
        keepApartEdges: graph.keepApartEdges.length,
        keepCloseEdges: graph.keepCloseEdges.length,
        maxCliqueLowerBound: graph.maxKeepApartCliqueLowerBound,
      },
    };
  };
}

let cachedRepo: ShaadiSimRepository | null = null;

export const handler = createWfValidateInputHandler(() => {
  const tableName = process.env.TABLE_NAME;
  if (!tableName) throw new Error('TABLE_NAME is not set.');
  cachedRepo ??= new ShaadiSimRepository(createDocumentClient(), tableName);
  return cachedRepo;
});

import type { WorkflowType } from '../../../shared/domain/types';
import { checkFeasibility } from '../../../shared/solver';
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
  readonly diagnostics: readonly string[];
  readonly guestCount: number;
  readonly tableCount: number;
}

export function createWfValidateInputHandler(getRepo: () => ShaadiSimRepository) {
  return async (input: WorkflowPointerInput): Promise<ValidateInputOutput> => {
    const repo = getRepo();
    const mode = input.mode ?? input.workflowType;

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
        diagnostics: ['Wedding data or execution record could not be loaded.'],
        guestCount: 0,
        tableCount: 0,
      };
    }

    if (meta.ownerId !== input.ownerId) {
      return {
        feasible: false,
        diagnostics: ['Session ownership check failed for this wedding.'],
        guestCount: guestsItem.guests.length,
        tableCount: meta.tables.length,
      };
    }

    if (mode === 'AUTO_SEAT') {
      const feasibility = checkFeasibility(
        guestsItem.guests,
        meta.tables,
        meta.zones,
        input.atHour,
      );
      return {
        feasible: feasibility.feasible,
        diagnostics: feasibility.diagnostics,
        guestCount: guestsItem.guests.length,
        tableCount: meta.tables.length,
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
        diagnostics: [
          `Base seating plan version ${input.expectedBaseVersion} was not found.`,
        ],
        guestCount: guestsItem.guests.length,
        tableCount: meta.tables.length,
      };
    }

    const delta = execItem.delta;
    if (!delta || delta.addGuests.length === 0) {
      return {
        feasible: false,
        diagnostics: ['Late RSVP delta has no incoming guests to seat.'],
        guestCount: guestsItem.guests.length,
        tableCount: meta.tables.length,
      };
    }

    const removed = new Set(delta.removeGuestIds ?? []);
    const existingFiltered = guestsItem.guests.filter((g) => !removed.has(g.id));
    const existingIds = new Set(existingFiltered.map((g) => g.id));
    const mergedGuests = [
      ...existingFiltered,
      ...delta.addGuests.filter((g) => !existingIds.has(g.id)),
    ];

    const feasibility = checkFeasibility(
      mergedGuests,
      meta.tables,
      meta.zones,
      input.atHour,
    );

    return {
      feasible: feasibility.feasible,
      diagnostics: feasibility.diagnostics,
      guestCount: mergedGuests.length,
      tableCount: meta.tables.length,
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

import type {
  CapacityShortage,
  ConflictGraph,
  FeasibilityResult,
  FeasibilityStatus,
  Guest,
  HallZone,
  SeatingTable,
  WarmthMap,
  WarmthPolicy,
} from '../domain/types';
import { buildConflictGraph } from './conflictGraph';
import {
  isElder,
  needsWheelchair,
  requiresDraughtFreeSeat,
  resolveWarmthPolicy,
} from './policy';
import { validateSolverInputs } from './validate';
import { computeWarmthMap, findAisleObstructingTables } from './warmth';

/**
 * Dedicated pre-solve feasibility analysis engine.
 *
 * Explicitly distinguishes:
 * - `structural_conflict`: malformed/invalid inputs or obstructed aisle geometry
 * - `proven_infeasible`: mathematical capacity or keep-apart clique lower-bound shortage
 * - `incomplete_information`: environment unconfigured when mandatory warmth exists (non-blocking warning unless hard conflict)
 * - `feasible`: passes all structural and capacity lower-bound checks
 *
 * Never conflates an unproven solver timeout with proven infeasibility.
 */
export function checkFeasibility(
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
  precomputedWarmth?: WarmthMap,
  partialPolicy?: Partial<WarmthPolicy>,
  precomputedGraph?: ConflictGraph,
): FeasibilityResult {
  const policy = precomputedWarmth?.policy ?? resolveWarmthPolicy(partialPolicy);
  const validation = validateSolverInputs(guests, tables, zones, atHour);
  const warmthMap =
    precomputedWarmth ?? computeWarmthMap(tables, zones, atHour, policy);
  const graph = precomputedGraph ?? buildConflictGraph(guests, policy);

  const diagnostics: string[] = [];
  const shortages: CapacityShortage[] = [];

  for (const err of validation.errors) {
    diagnostics.push(err.message);
  }

  // Check aisle obstructions (tables placed strictly inside an aisle polygon)
  const aisleObstructions = findAisleObstructingTables(tables, zones);
  if (aisleObstructions.length > 0) {
    const affectedTables = [...new Set(aisleObstructions.map((o) => o.tableId))];
    diagnostics.push(
      `Accessibility aisle obstructed by table(s): ${affectedTables.join(', ')}.`,
    );
    shortages.push({
      constraint: 'AISLE_CLEARANCE',
      required: 0,
      available: affectedTables.length,
      shortage: affectedTables.length,
      affectedGuestIds: graph.wheelchairGuestIds,
      relevantTableIds: affectedTables,
      remedies: [
        'Relocate obstructing table coordinates outside the configured accessibility aisle polygon.',
      ],
    });
  }

  const validTables = tables.filter(
    (t) => Number.isInteger(t.capacity) && t.capacity > 0,
  );
  const totalCapacity = validTables.reduce((sum, table) => sum + table.capacity, 0);
  const requiredCapacity = guests.length;

  const elderGuestIds: string[] = [];
  const mandatoryWarmGuestIds: string[] = [];
  const wheelchairGuestIds: string[] = [];
  const mandatoryWarmWheelchairIds: string[] = [];

  for (const guest of guests) {
    const elder = isElder(guest);
    const mandatoryWarm = requiresDraughtFreeSeat(guest, policy);
    const wc = needsWheelchair(guest);
    if (elder) elderGuestIds.push(guest.id);
    if (mandatoryWarm) mandatoryWarmGuestIds.push(guest.id);
    if (wc) wheelchairGuestIds.push(guest.id);
    if (mandatoryWarm && wc) mandatoryWarmWheelchairIds.push(guest.id);
  }

  let nonDraughtCapacity = 0;
  let accessibleCapacity = 0;
  let accessibleNonDraughtCapacity = 0;
  const nonDraughtTableIds: string[] = [];
  const accessibleTableIds: string[] = [];
  const accessibleNonDraughtTableIds: string[] = [];

  for (const table of validTables) {
    const thermal = warmthMap.tables[table.id];
    const isDraught = thermal?.isInDraught ?? false;
    if (!isDraught) {
      nonDraughtCapacity += table.capacity;
      nonDraughtTableIds.push(table.id);
    }
    if (table.accessible) {
      accessibleCapacity += table.capacity;
      accessibleTableIds.push(table.id);
      if (!isDraught) {
        accessibleNonDraughtCapacity += table.capacity;
        accessibleNonDraughtTableIds.push(table.id);
      }
    }
  }

  let hasProvenInfeasibility = false;

  if (validTables.length === 0 && requiredCapacity > 0) {
    hasProvenInfeasibility = true;
    diagnostics.push('No seating tables are configured in the hall.');
    shortages.push({
      constraint: 'TOTAL_CAPACITY',
      required: requiredCapacity,
      available: 0,
      shortage: requiredCapacity,
      affectedGuestIds: guests.map((g) => g.id),
      relevantTableIds: [],
      remedies: ['Add seating tables to the venue configuration.'],
    });
  } else if (requiredCapacity > totalCapacity) {
    hasProvenInfeasibility = true;
    const shortage = requiredCapacity - totalCapacity;
    diagnostics.push(
      `Not enough seats in the hall: ${requiredCapacity} guests require seats, but total table capacity is ${totalCapacity} (shortage: ${shortage}).`,
    );
    shortages.push({
      constraint: 'TOTAL_CAPACITY',
      required: requiredCapacity,
      available: totalCapacity,
      shortage,
      affectedGuestIds: guests.map((g) => g.id),
      relevantTableIds: validTables.map((t) => t.id),
      remedies: [
        `Add at least ${shortage} more seat(s) or reduce the active guest count.`,
      ],
    });
  }

  if (mandatoryWarmGuestIds.length > nonDraughtCapacity) {
    hasProvenInfeasibility = true;
    const shortage = mandatoryWarmGuestIds.length - nonDraughtCapacity;
    diagnostics.push(
      `Not enough draught-free seats for elders/mandatory-warm guests: ${mandatoryWarmGuestIds.length} require draught-free seats, but only ${nonDraughtCapacity} non-draught seats exist (shortage: ${shortage}).`,
    );
    shortages.push({
      constraint: 'DRAUGHT_FREE_CAPACITY',
      required: mandatoryWarmGuestIds.length,
      available: nonDraughtCapacity,
      shortage,
      affectedGuestIds: mandatoryWarmGuestIds,
      relevantTableIds: nonDraughtTableIds,
      remedies: [
        `Add or shield tables to create at least ${shortage} additional draught-free seat(s), or adjust entrance/open-side draught shielding.`,
      ],
    });
  }

  if (wheelchairGuestIds.length > accessibleCapacity) {
    hasProvenInfeasibility = true;
    const shortage = wheelchairGuestIds.length - accessibleCapacity;
    diagnostics.push(
      `Not enough wheelchair-accessible seats: ${wheelchairGuestIds.length} wheelchair users need accessible tables, but only ${accessibleCapacity} accessible seats exist (shortage: ${shortage}).`,
    );
    shortages.push({
      constraint: 'ACCESSIBLE_CAPACITY',
      required: wheelchairGuestIds.length,
      available: accessibleCapacity,
      shortage,
      affectedGuestIds: wheelchairGuestIds,
      relevantTableIds: accessibleTableIds,
      remedies: [
        `Designate at least ${shortage} additional accessible seat(s) bordering the clear aisle.`,
      ],
    });
  }

  if (mandatoryWarmWheelchairIds.length > accessibleNonDraughtCapacity) {
    hasProvenInfeasibility = true;
    const shortage =
      mandatoryWarmWheelchairIds.length - accessibleNonDraughtCapacity;
    diagnostics.push(
      `Not enough accessible draught-free seats: ${mandatoryWarmWheelchairIds.length} elderly/warm-priority wheelchair users need accessible non-draught seats, but only ${accessibleNonDraughtCapacity} exist (shortage: ${shortage}).`,
    );
    shortages.push({
      constraint: 'ACCESSIBLE_DRAUGHT_FREE_CAPACITY',
      required: mandatoryWarmWheelchairIds.length,
      available: accessibleNonDraughtCapacity,
      shortage,
      affectedGuestIds: mandatoryWarmWheelchairIds,
      relevantTableIds: accessibleNonDraughtTableIds,
      remedies: [
        `Ensure at least ${shortage} more accessible seat(s) are outside configured draught zones.`,
      ],
    });
  }

  // Chromatic / clique lower bound on keep-apart conflicts across entire hall & restricted subsets
  if (
    graph.maxKeepApartCliqueLowerBound > validTables.length &&
    validTables.length > 0
  ) {
    hasProvenInfeasibility = true;
    const shortage = graph.maxKeepApartCliqueLowerBound - validTables.length;
    diagnostics.push(
      `Keep-apart conflict clique of ${graph.maxKeepApartCliqueLowerBound} mutually incompatible guests requires at least ${graph.maxKeepApartCliqueLowerBound} separate tables, but only ${validTables.length} tables exist.`,
    );
    shortages.push({
      constraint: 'KEEP_APART_TABLES',
      required: graph.maxKeepApartCliqueLowerBound,
      available: validTables.length,
      shortage,
      affectedGuestIds: graph.maxKeepApartCliqueGuests,
      relevantTableIds: validTables.map((t) => t.id),
      remedies: [
        `Add at least ${shortage} table(s) or relax one of the mutually incompatible keep-apart rules.`,
      ],
    });
  }

  // Pairwise restricted-subset checks (wheelchair-wheelchair & mandatoryWarm-mandatoryWarm pairs)
  const guestById = new Map(guests.map((g) => [g.id, g]));
  for (const edge of graph.keepApartEdges) {
    const a = guestById.get(edge.a);
    const b = guestById.get(edge.b);
    if (!a || !b) continue;

    if (
      needsWheelchair(a) &&
      needsWheelchair(b) &&
      accessibleTableIds.length < 2
    ) {
      hasProvenInfeasibility = true;
      diagnostics.push(
        `${a.name} and ${b.name} both require wheelchair access and must sit at separate tables, but fewer than 2 accessible tables exist.`,
      );
      shortages.push({
        constraint: 'KEEP_APART_TABLES',
        required: 2,
        available: accessibleTableIds.length,
        shortage: 2 - accessibleTableIds.length,
        affectedGuestIds: [a.id, b.id],
        relevantTableIds: accessibleTableIds,
        remedies: ['Configure at least 2 wheelchair-accessible tables.'],
      });
    } else if (
      requiresDraughtFreeSeat(a, policy) &&
      requiresDraughtFreeSeat(b, policy) &&
      nonDraughtTableIds.length < 2
    ) {
      hasProvenInfeasibility = true;
      diagnostics.push(
        `${a.name} and ${b.name} both require draught-free seating and must sit at separate tables, but fewer than 2 draught-free tables exist.`,
      );
      shortages.push({
        constraint: 'KEEP_APART_TABLES',
        required: 2,
        available: nonDraughtTableIds.length,
        shortage: 2 - nonDraughtTableIds.length,
        affectedGuestIds: [a.id, b.id],
        relevantTableIds: nonDraughtTableIds,
        remedies: ['Provide at least 2 draught-free tables.'],
      });
    } else if (validTables.length < 2) {
      hasProvenInfeasibility = true;
      diagnostics.push(
        `${a.name} and ${b.name} must sit at separate tables, but fewer than 2 tables exist.`,
      );
    }
  }

  let status: FeasibilityStatus = 'feasible';
  if (validation.errors.length > 0 || aisleObstructions.length > 0) {
    status = 'structural_conflict';
  } else if (hasProvenInfeasibility) {
    status = 'proven_infeasible';
  } else if (
    warmthMap.dataCompleteness === 'no_environment' &&
    mandatoryWarmGuestIds.length > 0
  ) {
    // Environment missing is explicitly flagged as incomplete information, while still allowing
    // seating if no draught zones exist (no table is classified as draught).
    status = 'incomplete_information';
  }

  const feasible =
    validation.errors.length === 0 &&
    aisleObstructions.length === 0 &&
    !hasProvenInfeasibility;

  return {
    feasible,
    status,
    diagnostics,
    shortages,
    validationErrors: validation.errors,
    validationWarnings: validation.warnings,
    requiredCapacity,
    totalCapacity,
    elderCount: elderGuestIds.length,
    mandatoryWarmCount: mandatoryWarmGuestIds.length,
    nonDraughtCapacity,
    wheelchairCount: wheelchairGuestIds.length,
    accessibleCapacity,
    elderWheelchairCount: mandatoryWarmWheelchairIds.length,
    accessibleNonDraughtCapacity,
  };
}

import type {
  Guest,
  GuestId,
  HallZone,
  SeatAssignment,
  SeatingPlan,
  SeatingTable,
  SolveResult,
  WarmthMap,
} from '../domain/types';
import {
  buildSymmetricKeepApartMap,
  checkFeasibility,
  evaluatePlan,
  isElder,
  needsWheelchair,
  wantsWarmth,
} from './evaluate';
import { createPrng, type SeededPrng } from './prng';
import { computeWarmthMap } from './warmth';

interface MutableAssignmentState {
  readonly guestToTable: Map<GuestId, string>;
  readonly tableToGuests: Map<string, GuestId[]>;
  readonly familyTableCount: Map<string, Map<string, number>>;
  readonly familyWarmCount: Map<string, number>;
}

function canSeatAtTable(
  guest: Guest,
  table: SeatingTable,
  occupants: readonly GuestId[],
  warmthMap: WarmthMap,
  keepApartMap: Map<GuestId, Set<GuestId>>,
  ignoreGuestId?: GuestId,
): boolean {
  const effectiveOccupancy = ignoreGuestId
    ? occupants.filter((id) => id !== ignoreGuestId).length
    : occupants.length;
  if (effectiveOccupancy >= table.capacity) {
    return false;
  }
  if (needsWheelchair(guest) && !table.accessible) {
    return false;
  }
  if (isElder(guest) && warmthMap.tables[table.id]?.isInDraught) {
    return false;
  }
  const enemies = keepApartMap.get(guest.id);
  if (enemies && enemies.size > 0) {
    for (const occId of occupants) {
      if (occId === ignoreGuestId) continue;
      if (enemies.has(occId)) {
        return false;
      }
    }
  }
  return true;
}

function addGuestToState(
  state: MutableAssignmentState,
  guest: Guest,
  tableId: string,
  warmthMap: WarmthMap,
): void {
  state.guestToTable.set(guest.id, tableId);
  const occupants = state.tableToGuests.get(tableId);
  if (occupants) {
    occupants.push(guest.id);
  } else {
    state.tableToGuests.set(tableId, [guest.id]);
  }

  let famMap = state.familyTableCount.get(guest.familyId);
  if (!famMap) {
    famMap = new Map();
    state.familyTableCount.set(guest.familyId, famMap);
  }
  famMap.set(tableId, (famMap.get(tableId) ?? 0) + 1);

  if (warmthMap.tables[tableId]?.isWarm) {
    state.familyWarmCount.set(
      guest.familyId,
      (state.familyWarmCount.get(guest.familyId) ?? 0) + 1,
    );
  }
}

function removeGuestFromState(
  state: MutableAssignmentState,
  guest: Guest,
  tableId: string,
  warmthMap: WarmthMap,
): void {
  state.guestToTable.delete(guest.id);
  const occupants = state.tableToGuests.get(tableId);
  if (occupants) {
    const idx = occupants.indexOf(guest.id);
    if (idx !== -1) {
      occupants.splice(idx, 1);
    }
  }

  const famMap = state.familyTableCount.get(guest.familyId);
  if (famMap) {
    const next = (famMap.get(tableId) ?? 1) - 1;
    if (next <= 0) {
      famMap.delete(tableId);
    } else {
      famMap.set(tableId, next);
    }
  }

  if (warmthMap.tables[tableId]?.isWarm) {
    const nextWarm = Math.max(0, (state.familyWarmCount.get(guest.familyId) ?? 1) - 1);
    state.familyWarmCount.set(guest.familyId, nextWarm);
  }
}

function scoreTableForGuest(
  guest: Guest,
  table: SeatingTable,
  state: MutableAssignmentState,
  warmthMap: WarmthMap,
  familySize: number,
  prng?: SeededPrng,
): number {
  const thermal = warmthMap.tables[table.id];
  const famCountHere = state.familyTableCount.get(guest.familyId)?.get(table.id) ?? 0;
  const famWarmHere = state.familyWarmCount.get(guest.familyId) ?? 0;
  const occupants = state.tableToGuests.get(table.id) ?? [];

  let score = 0;

  // Family cohesion
  if (famCountHere > 0) {
    score += 45 + Math.min(25, famCountHere * 5);
  }

  // Keep-close friends
  if (guest.keepClose.length > 0) {
    for (const friendId of guest.keepClose) {
      if (state.guestToTable.get(friendId) === table.id) {
        score += 22;
      }
    }
  }

  // Warmth & draught handling
  if (thermal) {
    if (isElder(guest)) {
      score += thermal.warmthScore * 0.9;
    } else if (wantsWarmth(guest)) {
      score += thermal.warmthScore * 0.55 - (thermal.isInDraught ? 18 : 0);
    } else {
      // Reserve warmest tables for elders/fair distribution across families
      const warmShare = familySize > 0 ? famWarmHere / familySize : 0;
      if (thermal.isWarm) {
        score += 12 - warmShare * 28;
      } else if (!thermal.isInDraught) {
        score += 10;
      } else {
        score += 4;
      }
    }
  }

  // Preserve accessible tables for wheelchair users when guest does not need one
  if (table.accessible && !needsWheelchair(guest)) {
    score -= 14;
  }

  // Prefer filling partially occupied tables slightly over scattering singles
  if (occupants.length > 0 && occupants.length < table.capacity) {
    score += 3;
  }

  if (prng) {
    score += prng.next() * 0.5;
  }

  return score;
}

function attemptGreedyConstruct(
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  warmthMap: WarmthMap,
  keepApartMap: Map<GuestId, Set<GuestId>>,
  familySizes: Map<string, number>,
  guestById: Map<GuestId, Guest>,
  tableById: Map<string, SeatingTable>,
  prng: SeededPrng,
): MutableAssignmentState | null {
  const state: MutableAssignmentState = {
    guestToTable: new Map(),
    tableToGuests: new Map(tables.map((t) => [t.id, []])),
    familyTableCount: new Map(),
    familyWarmCount: new Map(),
  };

  // Precompute family priority (families with elders/wheelchair users go first)
  const familyPriority = new Map<string, number>();
  for (const guest of guests) {
    const current = familyPriority.get(guest.familyId) ?? 0;
    let boost = 0;
    if (needsWheelchair(guest)) boost += 100;
    if (isElder(guest)) boost += 60;
    if ((keepApartMap.get(guest.id)?.size ?? 0) > 0) boost += 30;
    familyPriority.set(guest.familyId, Math.max(current, boost));
  }

  const orderedGuests = [...guests].sort((a, b) => {
    const aTier =
      (needsWheelchair(a) ? 4 : 0) +
      (isElder(a) ? 2 : 0) +
      ((keepApartMap.get(a.id)?.size ?? 0) > 0 ? 1 : 0);
    const bTier =
      (needsWheelchair(b) ? 4 : 0) +
      (isElder(b) ? 2 : 0) +
      ((keepApartMap.get(b.id)?.size ?? 0) > 0 ? 1 : 0);

    // Keep high-constraint guests first, then group by family priority + size
    if (aTier !== bTier && (aTier >= 2 || bTier >= 2)) {
      return bTier - aTier;
    }
    const famPrioDiff =
      (familyPriority.get(b.familyId) ?? 0) - (familyPriority.get(a.familyId) ?? 0);
    if (famPrioDiff !== 0) {
      return famPrioDiff;
    }
    const famSizeDiff =
      (familySizes.get(b.familyId) ?? 0) - (familySizes.get(a.familyId) ?? 0);
    if (famSizeDiff !== 0) {
      return famSizeDiff;
    }
    if (a.familyId !== b.familyId) {
      return a.familyId.localeCompare(b.familyId);
    }
    return a.id.localeCompare(b.id);
  });

  for (const guest of orderedGuests) {
    let bestTable: SeatingTable | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const table of tables) {
      const occupants = state.tableToGuests.get(table.id) ?? [];
      if (!canSeatAtTable(guest, table, occupants, warmthMap, keepApartMap)) {
        continue;
      }
      const s = scoreTableForGuest(
        guest,
        table,
        state,
        warmthMap,
        familySizes.get(guest.familyId) ?? 1,
        prng,
      );
      if (s > bestScore) {
        bestScore = s;
        bestTable = table;
      }
    }

    if (bestTable) {
      addGuestToState(state, guest, bestTable.id, warmthMap);
      continue;
    }

    // 1-hop relocating rescue: move a seated guest from a valid target table to another open table
    let rescued = false;
    for (const targetTable of tables) {
      if (needsWheelchair(guest) && !targetTable.accessible) continue;
      if (isElder(guest) && warmthMap.tables[targetTable.id]?.isInDraught) continue;

      const occupants = [...(state.tableToGuests.get(targetTable.id) ?? [])];
      for (const occId of occupants) {
        const occ = guestById.get(occId);
        if (!occ) continue;

        // Would guest fit at targetTable if occ leaves?
        if (
          !canSeatAtTable(guest, targetTable, occupants, warmthMap, keepApartMap, occId)
        ) {
          continue;
        }

        // Can occ move to another table with open capacity?
        for (const altTable of tables) {
          if (altTable.id === targetTable.id) continue;
          const altOccs = state.tableToGuests.get(altTable.id) ?? [];
          if (canSeatAtTable(occ, altTable, altOccs, warmthMap, keepApartMap)) {
            removeGuestFromState(state, occ, targetTable.id, warmthMap);
            addGuestToState(state, occ, altTable.id, warmthMap);
            addGuestToState(state, guest, targetTable.id, warmthMap);
            rescued = true;
            break;
          }
        }
        if (rescued) break;
      }
      if (rescued) break;
    }

    if (!rescued) {
      // Ensure tableById referenced cleanly
      void tableById;
      return null;
    }
  }

  return state;
}

function runLocalSearch(
  state: MutableAssignmentState,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  warmthMap: WarmthMap,
  keepApartMap: Map<GuestId, Set<GuestId>>,
  familySizes: Map<string, number>,
  guestById: Map<GuestId, Guest>,
  tableById: Map<string, SeatingTable>,
  prng: SeededPrng,
): number {
  if (guests.length < 2 || tables.length < 2) {
    return 0;
  }

  const maxIterations = Math.min(2000, Math.max(250, guests.length * 5));
  let accepted = 0;

  for (let iter = 0; iter < maxIterations; iter += 1) {
    const guestA = guests[prng.nextInt(guests.length)];
    if (!guestA) continue;
    const tableAId = state.guestToTable.get(guestA.id);
    if (!tableAId) continue;
    const tableA = tableById.get(tableAId);
    if (!tableA) continue;

    // 40% single relocate, 60% pairwise swap
    if (prng.next() < 0.4) {
      const targetTable = tables[prng.nextInt(tables.length)];
      if (!targetTable || targetTable.id === tableAId) continue;
      const targetOccs = state.tableToGuests.get(targetTable.id) ?? [];
      if (!canSeatAtTable(guestA, targetTable, targetOccs, warmthMap, keepApartMap)) {
        continue;
      }

      const famSize = familySizes.get(guestA.familyId) ?? 1;
      const before = scoreTableForGuest(guestA, tableA, state, warmthMap, famSize);
      removeGuestFromState(state, guestA, tableAId, warmthMap);
      const after = scoreTableForGuest(guestA, targetTable, state, warmthMap, famSize);

      if (after > before + 0.5) {
        addGuestToState(state, guestA, targetTable.id, warmthMap);
        accepted += 1;
      } else {
        addGuestToState(state, guestA, tableAId, warmthMap);
      }
    } else {
      const guestB = guests[prng.nextInt(guests.length)];
      if (!guestB || guestB.id === guestA.id) continue;
      const tableBId = state.guestToTable.get(guestB.id);
      if (!tableBId || tableBId === tableAId) continue;
      const tableB = tableById.get(tableBId);
      if (!tableB) continue;

      const occsA = state.tableToGuests.get(tableAId) ?? [];
      const occsB = state.tableToGuests.get(tableBId) ?? [];
      if (
        !canSeatAtTable(guestA, tableB, occsB, warmthMap, keepApartMap, guestB.id) ||
        !canSeatAtTable(guestB, tableA, occsA, warmthMap, keepApartMap, guestA.id)
      ) {
        continue;
      }

      const famSizeA = familySizes.get(guestA.familyId) ?? 1;
      const famSizeB = familySizes.get(guestB.familyId) ?? 1;

      const before =
        scoreTableForGuest(guestA, tableA, state, warmthMap, famSizeA) +
        scoreTableForGuest(guestB, tableB, state, warmthMap, famSizeB);

      removeGuestFromState(state, guestA, tableAId, warmthMap);
      removeGuestFromState(state, guestB, tableBId, warmthMap);

      const after =
        scoreTableForGuest(guestA, tableB, state, warmthMap, famSizeA) +
        scoreTableForGuest(guestB, tableA, state, warmthMap, famSizeB);

      if (after > before + 0.5) {
        addGuestToState(state, guestA, tableBId, warmthMap);
        addGuestToState(state, guestB, tableAId, warmthMap);
        accepted += 1;
      } else {
        addGuestToState(state, guestA, tableAId, warmthMap);
        addGuestToState(state, guestB, tableBId, warmthMap);
      }
    }
  }

  void guestById;
  return accepted;
}

export function materializePlan(
  tableToGuests: Map<string, GuestId[]>,
  tables: readonly SeatingTable[],
  version: number,
  seed: number,
  atHour: number,
): SeatingPlan {
  const seats: Record<GuestId, SeatAssignment> = {};
  for (const table of tables) {
    const occupants = [...(tableToGuests.get(table.id) ?? [])].sort();
    occupants.forEach((guestId, idx) => {
      seats[guestId] = {
        tableId: table.id,
        seat: idx + 1,
      };
    });
  }
  return {
    seats,
    version,
    seed,
    atHour,
  };
}

/**
 * Deterministic constraint-aware seating solver:
 * 1. Pre-checks structural feasibility.
 * 2. Runs constraint-aware greedy placement with 1-hop swap rescue (up to 4 deterministic restarts).
 * 3. Runs bounded seeded local search to improve family cohesion, warmth, harmony, and fairness.
 * 4. Evaluates and verifies zero hard-constraint violations.
 */
export function solveSeating(
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  seed: number,
  atHour = 20,
  version = 1,
): SolveResult {
  const warmthMap = computeWarmthMap(tables, zones, atHour);
  const feasibility = checkFeasibility(guests, tables, zones, atHour, warmthMap);

  if (!feasibility.feasible) {
    return {
      feasible: false,
      plan: null,
      evaluation: null,
      feasibility,
      iterations: 0,
      seed,
    };
  }

  const keepApartMap = buildSymmetricKeepApartMap(guests);
  const familySizes = new Map<string, number>();
  const guestById = new Map<GuestId, Guest>();
  for (const guest of guests) {
    guestById.set(guest.id, guest);
    familySizes.set(guest.familyId, (familySizes.get(guest.familyId) ?? 0) + 1);
  }
  const tableById = new Map(tables.map((t) => [t.id, t]));

  const maxRestarts = 4;
  for (let restart = 0; restart < maxRestarts; restart += 1) {
    const prng = createPrng(seed + restart * 7919);
    const constructed = attemptGreedyConstruct(
      guests,
      tables,
      warmthMap,
      keepApartMap,
      familySizes,
      guestById,
      tableById,
      prng,
    );

    if (!constructed) {
      continue;
    }

    const acceptedMoves = runLocalSearch(
      constructed,
      guests,
      tables,
      warmthMap,
      keepApartMap,
      familySizes,
      guestById,
      tableById,
      prng,
    );

    const plan = materializePlan(
      constructed.tableToGuests,
      tables,
      version,
      seed,
      atHour,
    );
    const evaluation = evaluatePlan(plan, guests, tables, zones, atHour);

    if (evaluation.valid) {
      return {
        feasible: true,
        plan,
        evaluation,
        feasibility,
        iterations: acceptedMoves,
        seed,
      };
    }
  }

  return {
    feasible: false,
    plan: null,
    evaluation: null,
    feasibility: {
      ...feasibility,
      feasible: false,
      diagnostics: [
        ...feasibility.diagnostics,
        'No valid seating assignment satisfied all simultaneous keep-apart, warmth, and accessibility constraints.',
      ],
    },
    iterations: 0,
    seed,
  };
}

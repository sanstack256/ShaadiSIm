import type {
  CandidatePlanResult,
  ConflictGraph,
  FeasibilityStatus,
  Guest,
  GuestId,
  HallZone,
  MultiSeedSolveResult,
  SeatAssignment,
  SeatingPlan,
  SeatingTable,
  SolveResult,
  SolverOptions,
  WarmthMap,
  WarmthPolicy,
} from '../domain/types';
import { buildConflictGraph } from './conflictGraph';
import { evaluatePlan } from './evaluate';
import { checkFeasibility } from './feasibility';
import {
  needsWheelchair,
  requiresDraughtFreeSeat,
  resolveSearchBudget,
  resolveWarmthPolicy,
  wantsWarmth,
} from './policy';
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
  keepApartMap: ReadonlyMap<GuestId, ReadonlySet<GuestId>>,
  policy: WarmthPolicy,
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
  if (
    requiresDraughtFreeSeat(guest, policy) &&
    warmthMap.tables[table.id]?.isInDraught
  ) {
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
    const nextWarm = Math.max(
      0,
      (state.familyWarmCount.get(guest.familyId) ?? 1) - 1,
    );
    state.familyWarmCount.set(guest.familyId, nextWarm);
  }
}

function scoreTableForGuest(
  guest: Guest,
  table: SeatingTable,
  state: MutableAssignmentState,
  warmthMap: WarmthMap,
  policy: WarmthPolicy,
  familySize: number,
  keepCloseSet: ReadonlySet<GuestId> | undefined,
  prng?: SeededPrng,
): number {
  const thermal = warmthMap.tables[table.id];
  const famCountHere =
    state.familyTableCount.get(guest.familyId)?.get(table.id) ?? 0;
  const famWarmHere = state.familyWarmCount.get(guest.familyId) ?? 0;
  const occupants = state.tableToGuests.get(table.id) ?? [];

  let score = 0;

  // Family cohesion
  if (famCountHere > 0) {
    score += 45 + Math.min(25, famCountHere * 5);
  }

  // Keep-close friends (symmetric from conflict graph)
  if (keepCloseSet && keepCloseSet.size > 0) {
    for (const friendId of keepCloseSet) {
      if (state.guestToTable.get(friendId) === table.id) {
        score += 24;
      }
    }
  }

  // Warmth & draught handling
  if (thermal) {
    if (requiresDraughtFreeSeat(guest, policy)) {
      score += thermal.warmthScore * 0.9;
    } else if (wantsWarmth(guest)) {
      score += thermal.warmthScore * 0.55 - (thermal.isInDraught ? 18 : 0);
    } else {
      // Reserve warmest tables for warmth-priority guests and fair family spread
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

  // Slight preference for compactly filling partially occupied tables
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
  graph: ConflictGraph,
  policy: WarmthPolicy,
  familySizes: Map<string, number>,
  guestById: Map<GuestId, Guest>,
  prng: SeededPrng,
  restartIndex: number,
): MutableAssignmentState | null {
  const state: MutableAssignmentState = {
    guestToTable: new Map(),
    tableToGuests: new Map(tables.map((t) => [t.id, []])),
    familyTableCount: new Map(),
    familyWarmCount: new Map(),
  };

  // Precompute family priority from the conflict graph
  const familyPriority = new Map<string, number>();
  for (const guest of guests) {
    const current = familyPriority.get(guest.familyId) ?? 0;
    const score = graph.constrainedScoreByGuest[guest.id] ?? 0;
    familyPriority.set(guest.familyId, Math.max(current, score));
  }

  const orderedGuests = [...guests].sort((a, b) => {
    const aConstraint = graph.constrainedScoreByGuest[a.id] ?? 0;
    const bConstraint = graph.constrainedScoreByGuest[b.id] ?? 0;

    // On later restarts, diversify tie-ordering slightly within same constraint tier
    const aHigh = aConstraint >= 50;
    const bHigh = bConstraint >= 50;
    if (aHigh !== bHigh) {
      return bConstraint - aConstraint;
    }
    if (aHigh && bHigh && aConstraint !== bConstraint) {
      return bConstraint - aConstraint;
    }

    const famPrioDiff =
      (familyPriority.get(b.familyId) ?? 0) -
      (familyPriority.get(a.familyId) ?? 0);
    if (famPrioDiff !== 0) {
      return famPrioDiff;
    }
    const famSizeDiff =
      (familySizes.get(b.familyId) ?? 0) - (familySizes.get(a.familyId) ?? 0);
    if (famSizeDiff !== 0) {
      return famSizeDiff;
    }
    if (a.familyId !== b.familyId) {
      return restartIndex % 2 === 0
        ? a.familyId.localeCompare(b.familyId)
        : b.familyId.localeCompare(a.familyId);
    }
    return a.id.localeCompare(b.id);
  });

  for (const guest of orderedGuests) {
    let bestTable: SeatingTable | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    const closeSet = graph.keepClose.get(guest.id);

    for (const table of tables) {
      const occupants = state.tableToGuests.get(table.id) ?? [];
      if (
        !canSeatAtTable(guest, table, occupants, warmthMap, graph.keepApart, policy)
      ) {
        continue;
      }
      const s = scoreTableForGuest(
        guest,
        table,
        state,
        warmthMap,
        policy,
        familySizes.get(guest.familyId) ?? 1,
        closeSet,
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
      if (
        requiresDraughtFreeSeat(guest, policy) &&
        warmthMap.tables[targetTable.id]?.isInDraught
      ) {
        continue;
      }

      const occupants = [...(state.tableToGuests.get(targetTable.id) ?? [])];
      for (const occId of occupants) {
        const occ = guestById.get(occId);
        if (!occ) continue;

        if (
          !canSeatAtTable(
            guest,
            targetTable,
            occupants,
            warmthMap,
            graph.keepApart,
            policy,
            occId,
          )
        ) {
          continue;
        }

        for (const altTable of tables) {
          if (altTable.id === targetTable.id) continue;
          const altOccs = state.tableToGuests.get(altTable.id) ?? [];
          if (
            canSeatAtTable(
              occ,
              altTable,
              altOccs,
              warmthMap,
              graph.keepApart,
              policy,
            )
          ) {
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
  graph: ConflictGraph,
  policy: WarmthPolicy,
  familySizes: Map<string, number>,
  guestById: Map<GuestId, Guest>,
  tableById: Map<string, SeatingTable>,
  maxIterations: number,
  prng: SeededPrng,
): { iterationsEvaluated: number; movesAccepted: number } {
  if (guests.length < 2 || tables.length < 2 || maxIterations <= 0) {
    return { iterationsEvaluated: 0, movesAccepted: 0 };
  }

  let accepted = 0;

  for (let iter = 0; iter < maxIterations; iter += 1) {
    const guestA = guests[prng.nextInt(guests.length)];
    if (!guestA) continue;
    const tableAId = state.guestToTable.get(guestA.id);
    if (!tableAId) continue;
    const tableA = tableById.get(tableAId);
    if (!tableA) continue;

    const roll = prng.next();

    // 1. Single guest relocation (35%)
    if (roll < 0.35) {
      const targetTable = tables[prng.nextInt(tables.length)];
      if (!targetTable || targetTable.id === tableAId) continue;
      const targetOccs = state.tableToGuests.get(targetTable.id) ?? [];
      if (
        !canSeatAtTable(
          guestA,
          targetTable,
          targetOccs,
          warmthMap,
          graph.keepApart,
          policy,
        )
      ) {
        continue;
      }

      const famSize = familySizes.get(guestA.familyId) ?? 1;
      const closeA = graph.keepClose.get(guestA.id);
      const before = scoreTableForGuest(
        guestA,
        tableA,
        state,
        warmthMap,
        policy,
        famSize,
        closeA,
      );
      removeGuestFromState(state, guestA, tableAId, warmthMap);
      const after = scoreTableForGuest(
        guestA,
        targetTable,
        state,
        warmthMap,
        policy,
        famSize,
        closeA,
      );

      if (after > before + 0.5) {
        addGuestToState(state, guestA, targetTable.id, warmthMap);
        accepted += 1;
      } else {
        addGuestToState(state, guestA, tableAId, warmthMap);
      }
      continue;
    }

    // 2. Family consolidation swap (15%): pull a split family member toward their family's main table
    if (roll < 0.5) {
      const famMap = state.familyTableCount.get(guestA.familyId);
      if (!famMap || famMap.size <= 1) continue;

      let anchorTableId: string | null = null;
      let anchorCount = 0;
      for (const [tid, count] of famMap.entries()) {
        if (tid !== tableAId && count > anchorCount) {
          anchorCount = count;
          anchorTableId = tid;
        }
      }
      if (!anchorTableId) continue;
      const anchorTable = tableById.get(anchorTableId);
      if (!anchorTable) continue;

      const anchorOccs = state.tableToGuests.get(anchorTableId) ?? [];
      // Find a non-family occupant at anchorTable to swap with guestA
      const swapCandidateId = anchorOccs.find((id) => {
        const occ = guestById.get(id);
        return occ && occ.familyId !== guestA.familyId;
      });
      if (!swapCandidateId) continue;
      const guestB = guestById.get(swapCandidateId);
      if (!guestB) continue;

      const occsA = state.tableToGuests.get(tableAId) ?? [];
      if (
        !canSeatAtTable(
          guestA,
          anchorTable,
          anchorOccs,
          warmthMap,
          graph.keepApart,
          policy,
          guestB.id,
        ) ||
        !canSeatAtTable(
          guestB,
          tableA,
          occsA,
          warmthMap,
          graph.keepApart,
          policy,
          guestA.id,
        )
      ) {
        continue;
      }

      const famSizeA = familySizes.get(guestA.familyId) ?? 1;
      const famSizeB = familySizes.get(guestB.familyId) ?? 1;
      const closeA = graph.keepClose.get(guestA.id);
      const closeB = graph.keepClose.get(guestB.id);

      const before =
        scoreTableForGuest(guestA, tableA, state, warmthMap, policy, famSizeA, closeA) +
        scoreTableForGuest(guestB, anchorTable, state, warmthMap, policy, famSizeB, closeB);

      removeGuestFromState(state, guestA, tableAId, warmthMap);
      removeGuestFromState(state, guestB, anchorTableId, warmthMap);

      const after =
        scoreTableForGuest(guestA, anchorTable, state, warmthMap, policy, famSizeA, closeA) +
        scoreTableForGuest(guestB, tableA, state, warmthMap, policy, famSizeB, closeB);

      if (after > before + 0.5) {
        addGuestToState(state, guestA, anchorTableId, warmthMap);
        addGuestToState(state, guestB, tableAId, warmthMap);
        accepted += 1;
      } else {
        addGuestToState(state, guestA, tableAId, warmthMap);
        addGuestToState(state, guestB, anchorTableId, warmthMap);
      }
      continue;
    }

    // 3. Pairwise guest swap across two tables (50%)
    const guestB = guests[prng.nextInt(guests.length)];
    if (!guestB || guestB.id === guestA.id) continue;
    const tableBId = state.guestToTable.get(guestB.id);
    if (!tableBId || tableBId === tableAId) continue;
    const tableB = tableById.get(tableBId);
    if (!tableB) continue;

    const occsA = state.tableToGuests.get(tableAId) ?? [];
    const occsB = state.tableToGuests.get(tableBId) ?? [];
    if (
      !canSeatAtTable(
        guestA,
        tableB,
        occsB,
        warmthMap,
        graph.keepApart,
        policy,
        guestB.id,
      ) ||
      !canSeatAtTable(
        guestB,
        tableA,
        occsA,
        warmthMap,
        graph.keepApart,
        policy,
        guestA.id,
      )
    ) {
      continue;
    }

    const famSizeA = familySizes.get(guestA.familyId) ?? 1;
    const famSizeB = familySizes.get(guestB.familyId) ?? 1;
    const closeA = graph.keepClose.get(guestA.id);
    const closeB = graph.keepClose.get(guestB.id);

    const before =
      scoreTableForGuest(guestA, tableA, state, warmthMap, policy, famSizeA, closeA) +
      scoreTableForGuest(guestB, tableB, state, warmthMap, policy, famSizeB, closeB);

    removeGuestFromState(state, guestA, tableAId, warmthMap);
    removeGuestFromState(state, guestB, tableBId, warmthMap);

    const after =
      scoreTableForGuest(guestA, tableB, state, warmthMap, policy, famSizeA, closeA) +
      scoreTableForGuest(guestB, tableA, state, warmthMap, policy, famSizeB, closeB);

    if (after > before + 0.5) {
      addGuestToState(state, guestA, tableBId, warmthMap);
      addGuestToState(state, guestB, tableAId, warmthMap);
      accepted += 1;
    } else {
      addGuestToState(state, guestA, tableAId, warmthMap);
      addGuestToState(state, guestB, tableBId, warmthMap);
    }
  }

  return { iterationsEvaluated: maxIterations, movesAccepted: accepted };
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
 * 1. Validates inputs & runs dedicated feasibility analysis.
 * 2. Computes environmental warmth/draught profile and conflict graph.
 * 3. Runs constraint-aware greedy placement + 1-hop rescue (bounded restarts).
 * 4. Improves soft preferences using bounded seeded local search while preserving hard constraints.
 * 5. Independently validates the resulting plan via `evaluatePlan`.
 */
export function solveSeating(
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  seed: number,
  atHour = 20,
  version = 1,
  options?: SolverOptions,
): SolveResult {
  const startedAt = performance.now();
  const policy = resolveWarmthPolicy(options?.warmthPolicy);
  const budget = resolveSearchBudget(guests.length, options?.searchBudget);

  const warmthMap = computeWarmthMap(tables, zones, atHour, policy);
  const graph = buildConflictGraph(guests, policy);
  const feasibility = checkFeasibility(
    guests,
    tables,
    zones,
    atHour,
    warmthMap,
    policy,
    graph,
  );

  if (!feasibility.feasible) {
    return {
      feasible: false,
      status: feasibility.status,
      plan: null,
      evaluation: null,
      feasibility,
      iterations: 0,
      searchStats: {
        restartsUsed: 0,
        maxRestarts: budget.maxRestarts,
        iterationsEvaluated: 0,
        maxIterations: budget.maxLocalSearchIterations,
        movesAccepted: 0,
        budgetExhausted: false,
        runtimeMs: Math.round((performance.now() - startedAt) * 100) / 100,
      },
      seed,
    };
  }

  // Edge case: 0 guests -> trivially valid empty plan
  if (guests.length === 0) {
    const emptyPlan: SeatingPlan = { seats: {}, version, seed, atHour };
    const evaluation = evaluatePlan(emptyPlan, guests, tables, zones, atHour, options);
    return {
      feasible: true,
      status: 'feasible',
      plan: emptyPlan,
      evaluation,
      feasibility,
      iterations: 0,
      searchStats: {
        restartsUsed: 1,
        maxRestarts: budget.maxRestarts,
        iterationsEvaluated: 0,
        maxIterations: budget.maxLocalSearchIterations,
        movesAccepted: 0,
        budgetExhausted: false,
        runtimeMs: Math.round((performance.now() - startedAt) * 100) / 100,
      },
      seed,
    };
  }

  const familySizes = new Map<string, number>();
  const guestById = new Map<GuestId, Guest>();
  for (const guest of guests) {
    guestById.set(guest.id, guest);
    familySizes.set(guest.familyId, (familySizes.get(guest.familyId) ?? 0) + 1);
  }
  const tableById = new Map(tables.map((t) => [t.id, t]));

  let totalIterationsEvaluated = 0;
  let totalMovesAccepted = 0;

  for (let restart = 0; restart < budget.maxRestarts; restart += 1) {
    const prng = createPrng(seed + restart * 7919);
    const constructed = attemptGreedyConstruct(
      guests,
      tables,
      warmthMap,
      graph,
      policy,
      familySizes,
      guestById,
      prng,
      restart,
    );

    if (!constructed) {
      continue;
    }

    const ls = runLocalSearch(
      constructed,
      guests,
      tables,
      warmthMap,
      graph,
      policy,
      familySizes,
      guestById,
      tableById,
      budget.maxLocalSearchIterations,
      prng,
    );
    totalIterationsEvaluated += ls.iterationsEvaluated;
    totalMovesAccepted += ls.movesAccepted;

    const plan = materializePlan(
      constructed.tableToGuests,
      tables,
      version,
      seed,
      atHour,
    );
    // Independent post-solve evaluation & hard-constraint verification
    const evaluation = evaluatePlan(plan, guests, tables, zones, atHour, options);

    if (evaluation.valid) {
      return {
        feasible: true,
        status: feasibility.status,
        plan,
        evaluation,
        feasibility,
        iterations: ls.movesAccepted,
        searchStats: {
          restartsUsed: restart + 1,
          maxRestarts: budget.maxRestarts,
          iterationsEvaluated: totalIterationsEvaluated,
          maxIterations: budget.maxLocalSearchIterations,
          movesAccepted: totalMovesAccepted,
          budgetExhausted: false,
          runtimeMs: Math.round((performance.now() - startedAt) * 100) / 100,
        },
        seed,
      };
    }
  }

  // Distinguish unproven search-budget exhaustion from mathematical infeasibility!
  const status: FeasibilityStatus = 'search_budget_exhausted';
  return {
    feasible: false,
    status,
    plan: null,
    evaluation: null,
    feasibility: {
      ...feasibility,
      feasible: false,
      status,
      diagnostics: [
        ...feasibility.diagnostics,
        `Solver did not find a valid seating assignment within its configured search budget (${budget.maxRestarts} restart(s)). Mathematical impossibility was not proven.`,
      ],
    },
    iterations: totalMovesAccepted,
    searchStats: {
      restartsUsed: budget.maxRestarts,
      maxRestarts: budget.maxRestarts,
      iterationsEvaluated: totalIterationsEvaluated,
      maxIterations: budget.maxLocalSearchIterations,
      movesAccepted: totalMovesAccepted,
      budgetExhausted: true,
      runtimeMs: Math.round((performance.now() - startedAt) * 100) / 100,
    },
    seed,
  };
}

/**
 * Generates a single deterministic candidate seating plan for a given seed,
 * ready for independent parallel execution (e.g., Stage 4 Step Functions Map).
 */
export function generateCandidatePlan(
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  seed: number,
  atHour = 20,
  version = 1,
  options?: SolverOptions,
): CandidatePlanResult {
  const res = solveSeating(guests, tables, zones, seed, atHour, version, options);
  return {
    seed,
    feasible: res.feasible && Boolean(res.evaluation?.valid),
    status: res.status,
    plan: res.plan,
    evaluation: res.evaluation,
    hardViolationCount: res.evaluation?.hardViolationCount ?? 1,
    score: res.evaluation?.score ?? 0,
    subscores: res.evaluation?.subscores ?? null,
    searchStats: res.searchStats,
    feasibility: res.feasibility,
  };
}

export const CANDIDATE_RANKING_RULE =
  'feasible & valid first -> fewest hard violations -> highest overall score -> highest warmth subscore -> highest togetherness subscore -> lowest seed (deterministic tie-breaker)';

/**
 * Deterministically ranks candidate plans with a stable, documented tie-breaker.
 */
export function rankCandidates(
  candidates: readonly CandidatePlanResult[],
): readonly CandidatePlanResult[] {
  return [...candidates].sort((a, b) => {
    const aValid = a.feasible && a.hardViolationCount === 0 ? 1 : 0;
    const bValid = b.feasible && b.hardViolationCount === 0 ? 1 : 0;
    if (aValid !== bValid) return bValid - aValid;

    if (a.hardViolationCount !== b.hardViolationCount) {
      return a.hardViolationCount - b.hardViolationCount;
    }
    if (a.score !== b.score) {
      return b.score - a.score;
    }
    const aWarmth = a.subscores?.warmth ?? 0;
    const bWarmth = b.subscores?.warmth ?? 0;
    if (aWarmth !== bWarmth) return bWarmth - aWarmth;

    const aTogether = a.subscores?.togetherness ?? 0;
    const bTogether = b.subscores?.togetherness ?? 0;
    if (aTogether !== bTogether) return bTogether - aTogether;

    return a.seed - b.seed;
  });
}

/**
 * Runs independent deterministic candidate generation across a list of seeds
 * and returns them deterministically ranked.
 */
export function solveMultiSeed(
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  seeds: readonly number[],
  atHour = 20,
  version = 1,
  options?: SolverOptions,
): MultiSeedSolveResult {
  const uniqueSeeds = seeds.length > 0 ? seeds : [2026];
  const raw = uniqueSeeds.map((seed) =>
    generateCandidatePlan(guests, tables, zones, seed, atHour, version, options),
  );
  const ranked = rankCandidates(raw);
  const best = ranked.find((c) => c.feasible && c.hardViolationCount === 0) ?? null;

  return {
    feasible: best !== null,
    bestCandidate: best,
    candidates: ranked,
    rankingRule: CANDIDATE_RANKING_RULE,
  };
}

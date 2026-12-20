import type {
  FeasibilityStatus,
  Guest,
  GuestId,
  HallZone,
  LateRsvpDelta,
  MoveRecord,
  OptimalityGuarantee,
  RepairOption,
  RepairResult,
  RepairStrategyAuditEntry,
  RepairStrategyKind,
  SeatAssignment,
  SeatingPlan,
  SeatingTable,
  SolverOptions,
  StructuredExplanation,
  WarmthMap,
  WarmthPolicy,
} from '../domain/types';
import { buildConflictGraph } from './conflictGraph';
import { evaluatePlan } from './evaluate';
import { explainRepairResult } from './explain';
import { checkFeasibility } from './feasibility';
import {
  isElder,
  needsWheelchair,
  requiresDraughtFreeSeat,
  resolveWarmthPolicy,
  wantsWarmth,
} from './policy';
import { createPrng } from './prng';
import { solveSeating } from './solve';
import { computeWarmthMap } from './warmth';

interface RepairWorkingState {
  readonly seats: Map<GuestId, SeatAssignment>;
  readonly tableOccupants: Map<string, Set<GuestId>>;
}

interface StrategyCandidate {
  readonly plan: SeatingPlan;
  readonly reasonByGuest: Map<GuestId, string>;
}

function clonePlanToState(
  currentPlan: SeatingPlan,
  tables: readonly SeatingTable[],
  removedIds: Set<GuestId>,
): RepairWorkingState {
  const seats = new Map<GuestId, SeatAssignment>();
  const tableOccupants = new Map<string, Set<GuestId>>(
    tables.map((t) => [t.id, new Set<GuestId>()]),
  );

  for (const [guestId, assignment] of Object.entries(currentPlan.seats)) {
    if (removedIds.has(guestId)) continue;
    const occSet = tableOccupants.get(assignment.tableId);
    if (!occSet) continue;
    seats.set(guestId, { ...assignment });
    occSet.add(guestId);
  }

  return { seats, tableOccupants };
}

function nextFreeSeat(
  table: SeatingTable,
  state: RepairWorkingState,
  preferredSeat?: number,
): number | null {
  const usedSeats = new Set<number>();
  const occupants = state.tableOccupants.get(table.id);
  if (occupants) {
    for (const gid of occupants) {
      const s = state.seats.get(gid);
      if (s && s.tableId === table.id) {
        usedSeats.add(s.seat);
      }
    }
  }
  if (
    preferredSeat &&
    preferredSeat >= 1 &&
    preferredSeat <= table.capacity &&
    !usedSeats.has(preferredSeat)
  ) {
    return preferredSeat;
  }
  for (let seat = 1; seat <= table.capacity; seat += 1) {
    if (!usedSeats.has(seat)) {
      return seat;
    }
  }
  return null;
}

function isHardValidPlacement(
  guest: Guest,
  table: SeatingTable,
  occupants: ReadonlySet<GuestId>,
  warmthMap: WarmthMap,
  keepApartMap: ReadonlyMap<GuestId, ReadonlySet<GuestId>>,
  policy: WarmthPolicy,
  ignoreGuestId?: GuestId,
): boolean {
  const currentSize =
    ignoreGuestId && occupants.has(ignoreGuestId)
      ? occupants.size - 1
      : occupants.size;
  if (currentSize >= table.capacity) {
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

function moveCostWeight(guest: Guest, policy: WarmthPolicy): number {
  let cost = 10;
  if (isElder(guest) || requiresDraughtFreeSeat(guest, policy)) cost += 8;
  if (needsWheelchair(guest)) cost += 10;
  return cost;
}

function placeInState(
  state: RepairWorkingState,
  guestId: GuestId,
  table: SeatingTable,
): SeatAssignment | null {
  const seat = nextFreeSeat(table, state);
  if (seat === null) return null;
  const prev = state.seats.get(guestId);
  if (prev) {
    state.tableOccupants.get(prev.tableId)?.delete(guestId);
  }
  const assignment: SeatAssignment = { tableId: table.id, seat };
  state.seats.set(guestId, assignment);
  state.tableOccupants.get(table.id)?.add(guestId);
  return assignment;
}

function stateToPlan(
  state: RepairWorkingState,
  version: number,
  seed: number,
  atHour: number,
): SeatingPlan {
  const seatsObj: Record<GuestId, SeatAssignment> = {};
  for (const [gid, assignment] of state.seats.entries()) {
    seatsObj[gid] = { tableId: assignment.tableId, seat: assignment.seat };
  }
  return {
    seats: seatsObj,
    version,
    seed,
    atHour,
  };
}

function sortArrivingGuests(
  newGuests: readonly Guest[],
  policy: WarmthPolicy,
): Guest[] {
  return [...newGuests].sort((a, b) => {
    const aW =
      (needsWheelchair(a) ? 4 : 0) +
      (requiresDraughtFreeSeat(a, policy) ? 2 : 0) +
      (a.keepApart.length > 0 ? 1 : 0);
    const bW =
      (needsWheelchair(b) ? 4 : 0) +
      (requiresDraughtFreeSeat(b, policy) ? 2 : 0) +
      (b.keepApart.length > 0 ? 1 : 0);
    if (aW !== bW) return bW - aW;
    return a.id.localeCompare(b.id);
  });
}

function buildMoveRecords(
  currentPlan: SeatingPlan,
  repairedPlan: SeatingPlan,
  allGuests: readonly Guest[],
  newGuestIds: Set<GuestId>,
  tableById: Map<string, SeatingTable>,
  reasonByGuest: Map<GuestId, string>,
): {
  moves: MoveRecord[];
  newGuestAssignments: MoveRecord[];
  existingGuestsMoved: MoveRecord[];
  existingMovedCount: number;
} {
  const moves: MoveRecord[] = [];
  const newGuestAssignments: MoveRecord[] = [];
  const existingGuestsMoved: MoveRecord[] = [];

  for (const guest of allGuests) {
    const before = currentPlan.seats[guest.id] ?? null;
    const after = repairedPlan.seats[guest.id];
    if (!after) continue;

    if (newGuestIds.has(guest.id) || !before) {
      const targetTable = tableById.get(after.tableId);
      const record: MoveRecord = {
        guestId: guest.id,
        guestName: guest.name,
        fromTableId: null,
        toTableId: after.tableId,
        fromSeat: null,
        toSeat: after.seat,
        reason:
          reasonByGuest.get(guest.id) ??
          `Seated late RSVP guest at ${targetTable?.label ?? after.tableId}.`,
      };
      moves.push(record);
      newGuestAssignments.push(record);
    } else if (before.tableId !== after.tableId) {
      const fromTable = tableById.get(before.tableId);
      const toTable = tableById.get(after.tableId);
      const record: MoveRecord = {
        guestId: guest.id,
        guestName: guest.name,
        fromTableId: before.tableId,
        toTableId: after.tableId,
        fromSeat: before.seat,
        toSeat: after.seat,
        reason:
          reasonByGuest.get(guest.id) ??
          `Moved from ${fromTable?.label ?? before.tableId} to ${toTable?.label ?? after.tableId} to accommodate late RSVP.`,
      };
      moves.push(record);
      existingGuestsMoved.push(record);
    }
  }

  return {
    moves,
    newGuestAssignments,
    existingGuestsMoved,
    existingMovedCount: existingGuestsMoved.length,
  };
}

function planFingerprint(plan: SeatingPlan): string {
  return Object.keys(plan.seats)
    .sort()
    .map((id) => `${id}:${plan.seats[id]?.tableId ?? ''}`)
    .join('|');
}

/**
 * STRATEGY 1 — Direct Insertion (strictly 0 existing guests moved).
 * Places every arriving guest directly into an available compatible seat,
 * optimising family co-location and warmth among open seats. Returns `null`
 * if any arrival requires relocating an existing guest.
 */
function runDirectInsertionStrategy(
  currentPlan: SeatingPlan,
  newGuests: readonly Guest[],
  tables: readonly SeatingTable[],
  warmthMap: WarmthMap,
  keepApartMap: ReadonlyMap<GuestId, ReadonlySet<GuestId>>,
  guestById: Map<GuestId, Guest>,
  removedIds: Set<GuestId>,
  policy: WarmthPolicy,
  seed: number,
  atHour: number,
): StrategyCandidate | null {
  const state = clonePlanToState(currentPlan, tables, removedIds);
  const reasonByGuest = new Map<GuestId, string>();
  const prng = createPrng(seed);
  const orderedNew = sortArrivingGuests(newGuests, policy);

  for (const incoming of orderedNew) {
    let bestTable: SeatingTable | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const table of tables) {
      const occupants = state.tableOccupants.get(table.id) ?? new Set<GuestId>();
      if (
        !isHardValidPlacement(
          incoming,
          table,
          occupants,
          warmthMap,
          keepApartMap,
          policy,
        )
      ) {
        continue;
      }

      let score = 0;
      for (const occId of occupants) {
        const occ = guestById.get(occId);
        if (occ?.familyId === incoming.familyId) {
          score += 55;
        }
        if (incoming.keepClose.includes(occId)) {
          score += 24;
        }
      }
      const thermal = warmthMap.tables[table.id];
      if (wantsWarmth(incoming) && thermal) {
        score += thermal.warmthScore * 0.65;
      }
      if (table.accessible && !needsWheelchair(incoming)) {
        score -= 12;
      }
      score += prng.next() * 0.25;

      if (score > bestScore) {
        bestScore = score;
        bestTable = table;
      }
    }

    if (!bestTable) {
      return null; // Direct insertion strictly refuses to move existing guests
    }

    placeInState(state, incoming.id, bestTable);
    reasonByGuest.set(
      incoming.id,
      `Direct insertion into open seat at ${bestTable.label ?? bestTable.id} (0 existing guests moved).`,
    );
  }

  return {
    plan: stateToPlan(state, currentPlan.version + 1, seed, atHour),
    reasonByGuest,
  };
}

/**
 * STRATEGY 2 — Minimal Swap (1-hop & bounded 2-hop chain relocations).
 * Used when open seats are incompatible or full for an arriving guest (e.g.,
 * accessible/warm tables occupied by flexible guests). Minimizes total
 * existing guests moved and avoids touching unrelated tables.
 */
function runMinimalSwapStrategy(
  currentPlan: SeatingPlan,
  newGuests: readonly Guest[],
  tables: readonly SeatingTable[],
  warmthMap: WarmthMap,
  keepApartMap: ReadonlyMap<GuestId, ReadonlySet<GuestId>>,
  guestById: Map<GuestId, Guest>,
  removedIds: Set<GuestId>,
  policy: WarmthPolicy,
  seed: number,
  atHour: number,
): StrategyCandidate | null {
  const state = clonePlanToState(currentPlan, tables, removedIds);
  const reasonByGuest = new Map<GuestId, string>();
  const prng = createPrng(seed + 17);
  const newGuestIds = new Set(newGuests.map((g) => g.id));
  const orderedNew = sortArrivingGuests(newGuests, policy);
  let optionalImprovingSwapsUsed = 0;

  for (const incoming of orderedNew) {
    // Evaluate best direct open seat first to know whether a 1-guest swap is necessary or improves cohesion/warmth
    let bestDirect: SeatingTable | null = null;
    let bestDirectScore = Number.NEGATIVE_INFINITY;
    let bestDirectHasAffinity = false;
    for (const table of tables) {
      const occupants = state.tableOccupants.get(table.id) ?? new Set<GuestId>();
      if (
        !isHardValidPlacement(
          incoming,
          table,
          occupants,
          warmthMap,
          keepApartMap,
          policy,
        )
      ) {
        continue;
      }
      let score = 0;
      let hasAffinity = false;
      for (const occId of occupants) {
        if (guestById.get(occId)?.familyId === incoming.familyId) {
          score += 50;
          hasAffinity = true;
        }
        if (incoming.keepClose.includes(occId)) {
          score += 24;
          hasAffinity = true;
        }
      }
      const thermal = warmthMap.tables[table.id];
      if (wantsWarmth(incoming) && thermal) score += thermal.warmthScore * 0.6;
      score += prng.next() * 0.25;
      if (score > bestDirectScore) {
        bestDirectScore = score;
        bestDirect = table;
        bestDirectHasAffinity = hasAffinity;
      }
    }

    // Check if an optional single 1-hop swap yields meaningfully better family/keep-close or warmth placement.
    // Strategy B caps optional improving swaps at 1 so multi-guest consolidation remains Strategy C (local_reshuffle).
    const wantsOptionalUpgrade =
      bestDirect !== null &&
      optionalImprovingSwapsUsed < 1 &&
      (!bestDirectHasAffinity ||
        (wantsWarmth(incoming) &&
          !(warmthMap.tables[bestDirect.id]?.isWarm ?? false)));

    if (bestDirect && !wantsOptionalUpgrade) {
      placeInState(state, incoming.id, bestDirect);
      reasonByGuest.set(
        incoming.id,
        `Placed directly into open seat at ${bestDirect.label ?? bestDirect.id}.`,
      );
      continue;
    }

    // 1-hop minimal relocation: move 1 existing occupant from a valid table to an open table
    let best1Hop: {
      evict: Guest;
      targetTable: SeatingTable;
      altTable: SeatingTable;
      cost: number;
      targetScore: number;
    } | null = null;

    for (const targetTable of tables) {
      if (needsWheelchair(incoming) && !targetTable.accessible) continue;
      if (
        requiresDraughtFreeSeat(incoming, policy) &&
        warmthMap.tables[targetTable.id]?.isInDraught
      ) {
        continue;
      }

      const occupants =
        state.tableOccupants.get(targetTable.id) ?? new Set<GuestId>();
      for (const occId of occupants) {
        if (newGuestIds.has(occId)) continue;
        const occ = guestById.get(occId);
        if (!occ) continue;
        if (occ.familyId === incoming.familyId) continue;

        if (
          !isHardValidPlacement(
            incoming,
            targetTable,
            occupants,
            warmthMap,
            keepApartMap,
            policy,
            occId,
          )
        ) {
          continue;
        }

        let targetScore = 0;
        for (const otherId of occupants) {
          if (otherId === occId) continue;
          if (guestById.get(otherId)?.familyId === incoming.familyId) {
            targetScore += 50;
          }
          if (incoming.keepClose.includes(otherId)) {
            targetScore += 24;
          }
        }
        const targetThermal = warmthMap.tables[targetTable.id];
        if (wantsWarmth(incoming) && targetThermal) {
          targetScore += targetThermal.warmthScore * 0.6;
        }

        // If a direct seat already exists, only consider swaps that clearly improve affinity/warmth
        if (bestDirect && targetScore <= bestDirectScore + 15) {
          continue;
        }

        for (const altTable of tables) {
          if (altTable.id === targetTable.id) continue;
          const altOccs =
            state.tableOccupants.get(altTable.id) ?? new Set<GuestId>();
          if (
            isHardValidPlacement(
              occ,
              altTable,
              altOccs,
              warmthMap,
              keepApartMap,
              policy,
            )
          ) {
            const cost = moveCostWeight(occ, policy);
            if (
              !best1Hop ||
              (bestDirect
                ? targetScore - cost > best1Hop.targetScore - best1Hop.cost
                : cost < best1Hop.cost)
            ) {
              best1Hop = { evict: occ, targetTable, altTable, cost, targetScore };
            }
          }
        }
      }
    }

    if (best1Hop) {
      if (bestDirect !== null) {
        optionalImprovingSwapsUsed += 1;
      }
      placeInState(state, best1Hop.evict.id, best1Hop.altTable);
      placeInState(state, incoming.id, best1Hop.targetTable);
      reasonByGuest.set(
        best1Hop.evict.id,
        `Minimal 1-hop swap: relocated from ${best1Hop.targetTable.label ?? best1Hop.targetTable.id} to ${best1Hop.altTable.label ?? best1Hop.altTable.id} to open a better-fit seat for ${incoming.name}.`,
      );
      reasonByGuest.set(
        incoming.id,
        `Seated at ${best1Hop.targetTable.label ?? best1Hop.targetTable.id} via 1-guest minimal swap.`,
      );
      continue;
    }

    if (bestDirect) {
      placeInState(state, incoming.id, bestDirect);
      reasonByGuest.set(
        incoming.id,
        `Placed directly into open seat at ${bestDirect.label ?? bestDirect.id}.`,
      );
      continue;
    }

    // Bounded 2-hop chain relocation: incoming -> T1 (evict G1) -> T2 (evict G2) -> T3 (open)
    let best2Hop: {
      evict1: Guest;
      t1: SeatingTable;
      evict2: Guest;
      t2: SeatingTable;
      t3: SeatingTable;
      cost: number;
    } | null = null;

    const openTables = tables.filter(
      (t) => (state.tableOccupants.get(t.id)?.size ?? 0) < t.capacity,
    );

    for (const t1 of tables) {
      if (needsWheelchair(incoming) && !t1.accessible) continue;
      if (
        requiresDraughtFreeSeat(incoming, policy) &&
        warmthMap.tables[t1.id]?.isInDraught
      ) {
        continue;
      }
      const occs1 = state.tableOccupants.get(t1.id) ?? new Set<GuestId>();
      for (const occ1Id of occs1) {
        if (newGuestIds.has(occ1Id)) continue;
        const evict1 = guestById.get(occ1Id);
        if (!evict1) continue;
        if (
          !isHardValidPlacement(
            incoming,
            t1,
            occs1,
            warmthMap,
            keepApartMap,
            policy,
            occ1Id,
          )
        ) {
          continue;
        }

        for (const t2 of tables) {
          if (t2.id === t1.id) continue;
          const occs2 = state.tableOccupants.get(t2.id) ?? new Set<GuestId>();
          for (const occ2Id of occs2) {
            if (newGuestIds.has(occ2Id)) continue;
            const evict2 = guestById.get(occ2Id);
            if (!evict2) continue;
            if (
              !isHardValidPlacement(
                evict1,
                t2,
                occs2,
                warmthMap,
                keepApartMap,
                policy,
                occ2Id,
              )
            ) {
              continue;
            }
            for (const t3 of openTables) {
              if (t3.id === t1.id || t3.id === t2.id) continue;
              const occs3 = state.tableOccupants.get(t3.id) ?? new Set<GuestId>();
              if (
                isHardValidPlacement(
                  evict2,
                  t3,
                  occs3,
                  warmthMap,
                  keepApartMap,
                  policy,
                )
              ) {
                const cost =
                  moveCostWeight(evict1, policy) + moveCostWeight(evict2, policy);
                if (!best2Hop || cost < best2Hop.cost) {
                  best2Hop = { evict1, t1, evict2, t2, t3, cost };
                }
                break;
              }
            }
          }
        }
      }
      if (best2Hop) break;
    }

    if (!best2Hop) {
      return null;
    }

    placeInState(state, best2Hop.evict2.id, best2Hop.t3);
    placeInState(state, best2Hop.evict1.id, best2Hop.t2);
    placeInState(state, incoming.id, best2Hop.t1);
    reasonByGuest.set(
      best2Hop.evict2.id,
      `Minimal 2-hop chain: moved from ${best2Hop.t2.label ?? best2Hop.t2.id} to ${best2Hop.t3.label ?? best2Hop.t3.id}.`,
    );
    reasonByGuest.set(
      best2Hop.evict1.id,
      `Minimal 2-hop chain: moved from ${best2Hop.t1.label ?? best2Hop.t1.id} to ${best2Hop.t2.label ?? best2Hop.t2.id} to open a valid seat for ${incoming.name}.`,
    );
    reasonByGuest.set(
      incoming.id,
      `Seated at ${best2Hop.t1.label ?? best2Hop.t1.id} via bounded 2-hop chain swap.`,
    );
  }

  return {
    plan: stateToPlan(state, currentPlan.version + 1, seed, atHour),
    reasonByGuest,
  };
}

/**
 * STRATEGY 3 — Local Reshuffle (family consolidation + neighbourhood refinement).
 * Selects the best anchor table for the arriving group (or arriving individual's
 * warmth/family zone), evacuates the smallest compatible subset of existing
 * occupants to nearby open tables, and refines ONLY the affected local
 * neighbourhood tables to improve warmth and family cohesion while freezing
 * the rest of the hall.
 */
function runLocalReshuffleStrategy(
  currentPlan: SeatingPlan,
  newGuests: readonly Guest[],
  tables: readonly SeatingTable[],
  warmthMap: WarmthMap,
  keepApartMap: ReadonlyMap<GuestId, ReadonlySet<GuestId>>,
  guestById: Map<GuestId, Guest>,
  tableById: Map<string, SeatingTable>,
  removedIds: Set<GuestId>,
  policy: WarmthPolicy,
  seed: number,
  atHour: number,
): StrategyCandidate | null {
  if (newGuests.length === 0) return null;
  const state = clonePlanToState(currentPlan, tables, removedIds);
  const reasonByGuest = new Map<GuestId, string>();
  const prng = createPrng(seed + 101);
  const newGuestIds = new Set(newGuests.map((g) => g.id));
  const orderedNew = sortArrivingGuests(newGuests, policy);

  const groupNeedsAccessible = orderedNew.some(needsWheelchair);
  const groupNeedsDraughtFree = orderedNew.some((g) =>
    requiresDraughtFreeSeat(g, policy),
  );
  const groupWantsWarmth = orderedNew.some(wantsWarmth);

  // Check if any arriving guests conflict with each other
  let internalConflict = false;
  for (let i = 0; i < orderedNew.length; i += 1) {
    const a = orderedNew[i];
    if (!a) continue;
    for (let j = i + 1; j < orderedNew.length; j += 1) {
      const b = orderedNew[j];
      if (b && keepApartMap.get(a.id)?.has(b.id)) {
        internalConflict = true;
      }
    }
  }
  if (internalConflict) return null;

  let bestAnchorTable: SeatingTable | null = null;
  let bestEvictions: { guest: Guest; targetTable: SeatingTable }[] | null = null;
  let bestObjective = Number.POSITIVE_INFINITY;

  for (const table of tables) {
    if (table.capacity < orderedNew.length) continue;
    if (groupNeedsAccessible && !table.accessible) continue;
    if (groupNeedsDraughtFree && warmthMap.tables[table.id]?.isInDraught) continue;

    const occupants = state.tableOccupants.get(table.id) ?? new Set<GuestId>();
    const neededVacancies = Math.max(
      0,
      occupants.size + orderedNew.length - table.capacity,
    );

    const forcedEvictIds = new Set<GuestId>();
    for (const occId of occupants) {
      for (const incoming of orderedNew) {
        if (keepApartMap.get(incoming.id)?.has(occId)) {
          forcedEvictIds.add(occId);
        }
      }
    }

    const candidateEvicts: Guest[] = [];
    for (const occId of occupants) {
      const occ = guestById.get(occId);
      if (!occ || newGuestIds.has(occId)) continue;
      candidateEvicts.push(occ);
    }

    candidateEvicts.sort((a, b) => {
      const aForced = forcedEvictIds.has(a.id) ? -1000 : 0;
      const bForced = forcedEvictIds.has(b.id) ? -1000 : 0;
      return (
        aForced +
        moveCostWeight(a, policy) -
        (bForced + moveCostWeight(b, policy))
      );
    });

    const totalToEvict = Math.max(neededVacancies, forcedEvictIds.size);
    if (totalToEvict > candidateEvicts.length) continue;

    // Simulate relocating evicted occupants to nearest/warmest compatible tables
    const plannedEvictions: { guest: Guest; targetTable: SeatingTable }[] = [];
    const tempCounts = new Map<string, number>(
      tables.map((t) => [t.id, state.tableOccupants.get(t.id)?.size ?? 0]),
    );

    let possible = true;
    let cost = 0;

    for (const evictGuest of candidateEvicts) {
      if (
        plannedEvictions.length >= totalToEvict &&
        !forcedEvictIds.has(evictGuest.id)
      ) {
        break;
      }

      let dest: SeatingTable | null = null;
      let destScore = Number.NEGATIVE_INFINITY;

      for (const altTable of tables) {
        if (altTable.id === table.id) continue;
        const altCount = tempCounts.get(altTable.id) ?? 0;
        if (altCount >= altTable.capacity) continue;
        const altOccs =
          state.tableOccupants.get(altTable.id) ?? new Set<GuestId>();
        if (
          !isHardValidPlacement(
            evictGuest,
            altTable,
            altOccs,
            warmthMap,
            keepApartMap,
            policy,
          )
        ) {
          continue;
        }
        const thermal = warmthMap.tables[altTable.id];
        const dist = Math.hypot(altTable.x - table.x, altTable.y - table.y);
        const s =
          (wantsWarmth(evictGuest) ? (thermal?.warmthScore ?? 0) * 0.8 : 10) -
          dist * 0.02 +
          prng.next();
        if (s > destScore) {
          destScore = s;
          dest = altTable;
        }
      }

      if (!dest) {
        if (forcedEvictIds.has(evictGuest.id)) {
          possible = false;
          break;
        }
        continue;
      }

      plannedEvictions.push({ guest: evictGuest, targetTable: dest });
      tempCounts.set(dest.id, (tempCounts.get(dest.id) ?? 0) + 1);
      cost += moveCostWeight(evictGuest, policy);
    }

    if (possible && plannedEvictions.length >= totalToEvict) {
      const thermalBonus = groupWantsWarmth
        ? -(warmthMap.tables[table.id]?.warmthScore ?? 0) * 0.45
        : -(warmthMap.tables[table.id]?.warmthScore ?? 0) * 0.1;
      const obj = cost + thermalBonus;
      if (obj < bestObjective) {
        bestObjective = obj;
        bestAnchorTable = table;
        bestEvictions = plannedEvictions;
      }
    }
  }

  if (!bestAnchorTable || !bestEvictions) {
    return null;
  }

  const affectedTableIds = new Set<string>([bestAnchorTable.id]);
  for (const { guest, targetTable } of bestEvictions) {
    const fromId = state.seats.get(guest.id)?.tableId ?? '';
    affectedTableIds.add(targetTable.id);
    placeInState(state, guest.id, targetTable);
    reasonByGuest.set(
      guest.id,
      `Local reshuffle: relocated from ${tableById.get(fromId)?.label ?? fromId} to ${targetTable.label ?? targetTable.id} so arriving guests can sit together at ${bestAnchorTable.label ?? bestAnchorTable.id}.`,
    );
  }
  for (const incoming of orderedNew) {
    placeInState(state, incoming.id, bestAnchorTable);
    reasonByGuest.set(
      incoming.id,
      `Local reshuffle: consolidated with arriving group at ${bestAnchorTable.label ?? bestAnchorTable.id}.`,
    );
  }

  // Bounded local refinement ONLY among the affected neighbourhood tables
  const localTables = [...affectedTableIds]
    .map((tid) => tableById.get(tid))
    .filter((t): t is SeatingTable => Boolean(t));
  if (localTables.length >= 2) {
    for (let iter = 0; iter < 60; iter += 1) {
      const tA = localTables[prng.nextInt(localTables.length)];
      const tB = localTables[prng.nextInt(localTables.length)];
      if (!tA || !tB || tA.id === tB.id) continue;
      const occsA = state.tableOccupants.get(tA.id);
      const occsB = state.tableOccupants.get(tB.id);
      if (!occsA || !occsB || occsA.size === 0 || occsB.size === 0) continue;

      const listA = [...occsA].filter((id) => !newGuestIds.has(id));
      const listB = [...occsB].filter((id) => !newGuestIds.has(id));
      if (listA.length === 0 || listB.length === 0) continue;

      const gAId = listA[prng.nextInt(listA.length)];
      const gBId = listB[prng.nextInt(listB.length)];
      if (!gAId || !gBId) continue;
      const gA = guestById.get(gAId);
      const gB = guestById.get(gBId);
      if (!gA || !gB) continue;

      if (
        !isHardValidPlacement(gA, tB, occsB, warmthMap, keepApartMap, policy, gB.id) ||
        !isHardValidPlacement(gB, tA, occsA, warmthMap, keepApartMap, policy, gA.id)
      ) {
        continue;
      }

      const wA = warmthMap.tables[tA.id]?.warmthScore ?? 0;
      const wB = warmthMap.tables[tB.id]?.warmthScore ?? 0;
      const beforeLocal =
        (wantsWarmth(gA) ? wA : 0) + (wantsWarmth(gB) ? wB : 0);
      const afterLocal =
        (wantsWarmth(gA) ? wB : 0) + (wantsWarmth(gB) ? wA : 0);

      if (afterLocal > beforeLocal + 5) {
        const seatA = state.seats.get(gA.id);
        const seatB = state.seats.get(gB.id);
        if (seatA && seatB) {
          occsA.delete(gA.id);
          occsB.delete(gB.id);
          occsA.add(gB.id);
          occsB.add(gA.id);
          state.seats.set(gA.id, { tableId: tB.id, seat: seatB.seat });
          state.seats.set(gB.id, { tableId: tA.id, seat: seatA.seat });
        }
      }
    }
  }

  return {
    plan: stateToPlan(state, currentPlan.version + 1, seed + 101, atHour),
    reasonByGuest,
  };
}

const STRATEGY_ORDER: Record<RepairStrategyKind, number> = {
  direct_insertion: 0,
  minimal_swap: 1,
  local_reshuffle: 2,
  bounded_rebalance: 3,
};

/**
 * Repairs an existing seating plan when late-RSVP guests arrive while moving
 * as few already-seated guests as possible.
 *
 * Executes three genuinely distinct strategies:
 * 1. `direct_insertion` (0 existing guests moved)
 * 2. `minimal_swap` (1-hop & bounded 2-hop minimal relocations)
 * 3. `local_reshuffle` (family-zone consolidation + affected-neighbourhood refinement)
 * Plus a clearly labeled `bounded_rebalance` fallback if local strategies cannot
 * satisfy tight simultaneous constraints.
 *
 * Never mutates `currentPlan` or any input object.
 */
export function repairLateRsvp(
  currentPlan: SeatingPlan,
  delta: LateRsvpDelta,
  existingGuests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  seed: number,
  atHour = 20,
  options?: SolverOptions,
): RepairResult {
  const policy = resolveWarmthPolicy(options?.warmthPolicy);
  const removedIds = new Set<GuestId>(delta.removeGuestIds ?? []);
  const existingFiltered = existingGuests.filter((g) => !removedIds.has(g.id));
  const existingIds = new Set(existingFiltered.map((g) => g.id));
  const newGuests = delta.addGuests.filter((g) => !existingIds.has(g.id));
  const allGuests: Guest[] = [...existingFiltered, ...newGuests];

  const warmthMap = computeWarmthMap(tables, zones, atHour, policy);
  const graph = buildConflictGraph(allGuests, policy);
  const feasibility = checkFeasibility(
    allGuests,
    tables,
    zones,
    atHour,
    warmthMap,
    policy,
    graph,
  );

  if (!feasibility.feasible) {
    const failedResult: RepairResult = {
      feasible: false,
      status: feasibility.status,
      originalVersion: currentPlan.version,
      feasibility,
      bestOption: null,
      options: [],
      seed,
      explanation: {
        subject: `Late RSVP repair (base v${currentPlan.version})`,
        summary: `Repair blocked (${feasibility.status}); original plan v${currentPlan.version} preserved unchanged.`,
        evidence: [...feasibility.diagnostics],
        assumptions: [],
        unavailable: [],
      },
    };
    return failedResult;
  }

  const baseEval = evaluatePlan(
    currentPlan,
    existingFiltered,
    tables,
    zones,
    atHour,
    options,
  );
  const guestById = new Map(allGuests.map((g) => [g.id, g]));
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const newGuestIds = new Set(newGuests.map((g) => g.id));

  const rawOptions: RepairOption[] = [];
  const seenFingerprints = new Map<string, string>();
  const strategyAudit: RepairStrategyAuditEntry[] = [];

  const registerOption = (
    optionId: string,
    strategy: RepairStrategyKind,
    label: string,
    candidate: StrategyCandidate | null,
  ) => {
    if (!candidate) {
      strategyAudit.push({
        strategy,
        status: 'infeasible',
        note: `${label} could not place arriving guest(s) under its move scope without violating hard constraints.`,
      });
      return;
    }
    const fp = planFingerprint(candidate.plan);
    const existingOptionId = seenFingerprints.get(fp);
    if (existingOptionId) {
      strategyAudit.push({
        strategy,
        status: 'deduplicated_equivalent',
        equivalentToOptionId: existingOptionId,
        note: `${label} produced the exact same table assignments as "${existingOptionId}" and was deduplicated.`,
      });
      return;
    }

    // Independent validation of every candidate plan
    const evaluation = evaluatePlan(
      candidate.plan,
      allGuests,
      tables,
      zones,
      atHour,
      options,
    );
    if (!evaluation.valid) {
      strategyAudit.push({
        strategy,
        status: 'infeasible',
        note: `${label} candidate rejected by independent hard-constraint validation (${evaluation.hardViolationCount} violation(s)).`,
      });
      return;
    }

    seenFingerprints.set(fp, optionId);
    const {
      moves,
      newGuestAssignments,
      existingGuestsMoved,
      existingMovedCount,
    } = buildMoveRecords(
      currentPlan,
      candidate.plan,
      allGuests,
      newGuestIds,
      tableById,
      candidate.reasonByGuest,
    );

    const scoreDelta = evaluation.score - baseEval.score;
    const warmthImpact =
      evaluation.subscores.warmth - baseEval.subscores.warmth;
    const rulesRestored = Math.max(
      0,
      baseEval.hardViolationCount - evaluation.hardViolationCount,
    );
    const optimalityGuarantee: OptimalityGuarantee =
      existingMovedCount === 0
        ? 'proven_zero_move_minimum'
        : 'bounded_search_best';

    const explanation: StructuredExplanation = {
      subject: `${label} (${strategy})`,
      summary: `${label}: seated ${newGuestAssignments.length} arriving guest(s) by moving ${existingMovedCount} existing guest(s); score ${scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta}, warmth impact ${warmthImpact >= 0 ? `+${warmthImpact}` : warmthImpact}.`,
      evidence: [
        `Strategy: ${strategy}.`,
        `Existing guests moved: ${existingMovedCount} (${optimalityGuarantee === 'proven_zero_move_minimum' ? 'proven 0-move minimum' : 'best found within bounded search'}).`,
        `Hard violations after repair: ${evaluation.hardViolationCount}.`,
        ...moves.slice(0, 6).map((m) => m.reason),
      ],
      assumptions: [evaluation.warmthMap.modelDisclaimer],
      unavailable: [],
    };

    rawOptions.push({
      optionId,
      strategy,
      label,
      summary: `${existingMovedCount} existing guest${existingMovedCount === 1 ? '' : 's'} moved · 0 rules broken · Score ${scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta}`,
      plan: candidate.plan,
      originalVersion: currentPlan.version,
      newVersion: candidate.plan.version,
      evaluation,
      movedGuests: moves,
      newGuestAssignments,
      existingGuestsMoved,
      existingMovedCount,
      scoreDelta,
      warmthImpact,
      rulesRestored,
      optimalityGuarantee,
      explanation,
    });

    strategyAudit.push({
      strategy,
      status: 'produced',
      optionId,
      note: `${label} produced valid option "${optionId}" (${existingMovedCount} existing guest(s) moved, score ${evaluation.score}/100).`,
    });
  };

  // Strategy 1: Direct insertion (0 existing moves)
  registerOption(
    'direct-insertion',
    'direct_insertion',
    'Direct open-seat insertion',
    runDirectInsertionStrategy(
      currentPlan,
      newGuests,
      tables,
      warmthMap,
      graph.keepApart,
      guestById,
      removedIds,
      policy,
      seed,
      atHour,
    ),
  );

  // Strategy 2: Minimal swap (1-hop & bounded 2-hop chain)
  registerOption(
    'minimal-swap',
    'minimal_swap',
    'Minimal swap',
    runMinimalSwapStrategy(
      currentPlan,
      newGuests,
      tables,
      warmthMap,
      graph.keepApart,
      guestById,
      removedIds,
      policy,
      seed,
      atHour,
    ),
  );

  // Strategy 3: Local reshuffle (consolidate arriving group + refine affected tables only)
  registerOption(
    'local-reshuffle',
    'local_reshuffle',
    'Local family-zone reshuffle',
    runLocalReshuffleStrategy(
      currentPlan,
      newGuests,
      tables,
      warmthMap,
      graph.keepApart,
      guestById,
      tableById,
      removedIds,
      policy,
      seed,
      atHour,
    ),
  );

  // Bounded rebalance fallback ONLY when all three local strategies fail (e.g. tight plan or infeasible base)
  if (rawOptions.length === 0) {
    const fallback = solveSeating(
      allGuests,
      tables,
      zones,
      seed,
      atHour,
      currentPlan.version + 1,
      options,
    );
    if (fallback.feasible && fallback.plan) {
      registerOption('bounded-rebalance', 'bounded_rebalance', 'Bounded hall rebalance', {
        plan: fallback.plan,
        reasonByGuest: new Map(),
      });
    }
  }

  // Deterministic ranking: fewest existing moved -> highest score -> highest warmth impact -> strategy order -> optionId
  rawOptions.sort((a, b) => {
    if (a.existingMovedCount !== b.existingMovedCount) {
      return a.existingMovedCount - b.existingMovedCount;
    }
    if (a.evaluation.score !== b.evaluation.score) {
      return b.evaluation.score - a.evaluation.score;
    }
    if (a.warmthImpact !== b.warmthImpact) {
      return b.warmthImpact - a.warmthImpact;
    }
    if (STRATEGY_ORDER[a.strategy] !== STRATEGY_ORDER[b.strategy]) {
      return STRATEGY_ORDER[a.strategy] - STRATEGY_ORDER[b.strategy];
    }
    return a.optionId.localeCompare(b.optionId);
  });

  const topOptions = rawOptions.slice(0, 3);
  const status: FeasibilityStatus =
    topOptions.length > 0 ? feasibility.status : 'search_budget_exhausted';

  const result: RepairResult = {
    feasible: topOptions.length > 0,
    status,
    originalVersion: currentPlan.version,
    feasibility:
      topOptions.length > 0
        ? feasibility
        : {
            ...feasibility,
            feasible: false,
            status,
            diagnostics: [
              ...feasibility.diagnostics,
              'Bounded repair strategies could not produce a valid seating plan; original plan preserved unchanged.',
            ],
          },
    bestOption: topOptions[0] ?? null,
    options: topOptions,
    strategyAudit,
    seed,
    explanation: {
      subject: '',
      summary: '',
      evidence: [],
      assumptions: [],
      unavailable: [],
    },
  };

  return {
    ...result,
    explanation: explainRepairResult(result),
  };
}

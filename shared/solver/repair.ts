import type {
  Guest,
  GuestId,
  HallZone,
  LateRsvpDelta,
  MoveRecord,
  RepairOption,
  RepairResult,
  SeatAssignment,
  SeatingPlan,
  SeatingTable,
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
import { createPrng } from './prng';
import { solveSeating } from './solve';
import { computeWarmthMap } from './warmth';

interface RepairWorkingState {
  readonly seats: Map<GuestId, SeatAssignment>;
  readonly tableOccupants: Map<string, Set<GuestId>>;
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
  keepApartMap: Map<GuestId, Set<GuestId>>,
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

function moveCostWeight(guest: Guest): number {
  let cost = 10;
  if (isElder(guest)) cost += 8;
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

function buildMoveRecords(
  currentPlan: SeatingPlan,
  repairedPlan: SeatingPlan,
  allGuests: readonly Guest[],
  newGuestIds: Set<GuestId>,
  tableById: Map<string, SeatingTable>,
  reasonByGuest: Map<GuestId, string>,
): { moves: MoveRecord[]; existingMovedCount: number } {
  const moves: MoveRecord[] = [];
  let existingMovedCount = 0;

  for (const guest of allGuests) {
    const before = currentPlan.seats[guest.id] ?? null;
    const after = repairedPlan.seats[guest.id];
    if (!after) continue;

    if (newGuestIds.has(guest.id) || !before) {
      const targetTable = tableById.get(after.tableId);
      moves.push({
        guestId: guest.id,
        guestName: guest.name,
        fromTableId: null,
        toTableId: after.tableId,
        fromSeat: null,
        toSeat: after.seat,
        reason:
          reasonByGuest.get(guest.id) ??
          `Seated late RSVP guest at ${targetTable?.label ?? after.tableId}.`,
      });
    } else if (before.tableId !== after.tableId) {
      existingMovedCount += 1;
      const fromTable = tableById.get(before.tableId);
      const toTable = tableById.get(after.tableId);
      moves.push({
        guestId: guest.id,
        guestName: guest.name,
        fromTableId: before.tableId,
        toTableId: after.tableId,
        fromSeat: before.seat,
        toSeat: after.seat,
        reason:
          reasonByGuest.get(guest.id) ??
          `Moved from ${fromTable?.label ?? before.tableId} to ${toTable?.label ?? after.tableId} to make room for late RSVP.`,
      });
    }
  }

  return { moves, existingMovedCount };
}

function planFingerprint(plan: SeatingPlan): string {
  return Object.keys(plan.seats)
    .sort()
    .map((id) => `${id}:${plan.seats[id]?.tableId ?? ''}`)
    .join('|');
}

function runMinimalMoveStrategy(
  currentPlan: SeatingPlan,
  newGuests: readonly Guest[],
  allGuests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  warmthMap: WarmthMap,
  keepApartMap: Map<GuestId, Set<GuestId>>,
  guestById: Map<GuestId, Guest>,
  tableById: Map<string, SeatingTable>,
  removedIds: Set<GuestId>,
  preferSameTableForNewFamily: boolean,
  seed: number,
  atHour: number,
): { plan: SeatingPlan; reasonByGuest: Map<GuestId, string> } | null {
  const state = clonePlanToState(currentPlan, tables, removedIds);
  const reasonByGuest = new Map<GuestId, string>();
  const prng = createPrng(seed);
  const newGuestIds = new Set(newGuests.map((g) => g.id));

  // Place most constrained late guests first
  const orderedNew = [...newGuests].sort((a, b) => {
    const aW = (needsWheelchair(a) ? 4 : 0) + (isElder(a) ? 2 : 0);
    const bW = (needsWheelchair(b) ? 4 : 0) + (isElder(b) ? 2 : 0);
    if (aW !== bW) return bW - aW;
    return a.id.localeCompare(b.id);
  });

  // Strategy B: attempt to seat the entire late family together at one best table by minimal vacating
  if (preferSameTableForNewFamily && orderedNew.length > 1) {
    const groupNeedsAccessible = orderedNew.some(needsWheelchair);
    const groupHasElder = orderedNew.some(isElder);

    let bestAnchorTable: SeatingTable | null = null;
    let bestEvictions: { guest: Guest; targetTable: SeatingTable }[] | null = null;
    let bestCost = Number.POSITIVE_INFINITY;

    for (const table of tables) {
      if (table.capacity < orderedNew.length) continue;
      if (groupNeedsAccessible && !table.accessible) continue;
      if (groupHasElder && warmthMap.tables[table.id]?.isInDraught) continue;

      const occupants = state.tableOccupants.get(table.id) ?? new Set<GuestId>();
      const neededVacancies = Math.max(0, occupants.size + orderedNew.length - table.capacity);

      // Find any existing occupants who conflict with any incoming guest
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
        return aForced + moveCostWeight(a) - (bForced + moveCostWeight(b));
      });

      const totalToEvict = Math.max(neededVacancies, forcedEvictIds.size);
      if (totalToEvict > candidateEvicts.length) continue;

      // Greedily simulate finding valid destinations for the evicted guests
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
          const altOccs = state.tableOccupants.get(altTable.id) ?? new Set<GuestId>();
          if (
            !isHardValidPlacement(
              evictGuest,
              altTable,
              altOccs,
              warmthMap,
              keepApartMap,
            )
          ) {
            continue;
          }
          const thermal = warmthMap.tables[altTable.id];
          const s = (wantsWarmth(evictGuest) ? (thermal?.warmthScore ?? 0) : 10) + prng.next();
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
        cost += moveCostWeight(evictGuest);
      }

      if (possible && plannedEvictions.length >= totalToEvict) {
        const thermalBonus = groupHasElder
          ? -(warmthMap.tables[table.id]?.warmthScore ?? 0) * 0.2
          : 0;
        const totalCost = cost + thermalBonus;
        if (totalCost < bestCost) {
          bestCost = totalCost;
          bestAnchorTable = table;
          bestEvictions = plannedEvictions;
        }
      }
    }

    if (bestAnchorTable && bestEvictions) {
      for (const { guest, targetTable } of bestEvictions) {
        const fromId = state.seats.get(guest.id)?.tableId ?? '';
        placeInState(state, guest.id, targetTable);
        reasonByGuest.set(
          guest.id,
          `Relocated from ${tableById.get(fromId)?.label ?? fromId} to ${targetTable.label ?? targetTable.id} so the late RSVP family can sit together at ${bestAnchorTable.label ?? bestAnchorTable.id}.`,
        );
      }
      for (const incoming of orderedNew) {
        placeInState(state, incoming.id, bestAnchorTable);
        reasonByGuest.set(
          incoming.id,
          `Seated together with late RSVP family at ${bestAnchorTable.label ?? bestAnchorTable.id}.`,
        );
      }

      const seatsObj: Record<GuestId, SeatAssignment> = {};
      for (const [gid, assignment] of state.seats.entries()) {
        seatsObj[gid] = assignment;
      }
      const candidatePlan: SeatingPlan = {
        seats: seatsObj,
        version: currentPlan.version + 1,
        seed,
        atHour,
      };
      const evalCheck = evaluatePlan(candidatePlan, allGuests, tables, zones, atHour);
      if (evalCheck.valid) {
        return { plan: candidatePlan, reasonByGuest };
      }
    }
  }

  // Strategy A: strict minimal-move direct placement + 1-hop swap fallback
  for (const incoming of orderedNew) {
    let bestDirect: SeatingTable | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const table of tables) {
      const occupants = state.tableOccupants.get(table.id) ?? new Set<GuestId>();
      if (!isHardValidPlacement(incoming, table, occupants, warmthMap, keepApartMap)) {
        continue;
      }

      let score = 0;
      for (const occId of occupants) {
        const occ = guestById.get(occId);
        if (occ?.familyId === incoming.familyId) {
          score += 50;
        }
      }
      const thermal = warmthMap.tables[table.id];
      if (wantsWarmth(incoming) && thermal) {
        score += thermal.warmthScore * 0.6;
      }
      score += prng.next() * 0.25;

      if (score > bestScore) {
        bestScore = score;
        bestDirect = table;
      }
    }

    if (bestDirect) {
      placeInState(state, incoming.id, bestDirect);
      reasonByGuest.set(
        incoming.id,
        `Placed directly into an open seat at ${bestDirect.label ?? bestDirect.id} without moving existing guests.`,
      );
      continue;
    }

    // 1-hop minimal swap: relocate 1 existing guest from a valid table to an open table
    let bestSwap: {
      evict: Guest;
      targetTable: SeatingTable;
      altTable: SeatingTable;
      cost: number;
    } | null = null;

    for (const targetTable of tables) {
      if (needsWheelchair(incoming) && !targetTable.accessible) continue;
      if (isElder(incoming) && warmthMap.tables[targetTable.id]?.isInDraught) continue;

      const occupants = state.tableOccupants.get(targetTable.id) ?? new Set<GuestId>();
      for (const occId of occupants) {
        if (newGuestIds.has(occId)) continue;
        const occ = guestById.get(occId);
        if (!occ) continue;

        if (
          !isHardValidPlacement(
            incoming,
            targetTable,
            occupants,
            warmthMap,
            keepApartMap,
            occId,
          )
        ) {
          continue;
        }

        for (const altTable of tables) {
          if (altTable.id === targetTable.id) continue;
          const altOccs = state.tableOccupants.get(altTable.id) ?? new Set<GuestId>();
          if (
            isHardValidPlacement(occ, altTable, altOccs, warmthMap, keepApartMap)
          ) {
            const cost = moveCostWeight(occ);
            if (!bestSwap || cost < bestSwap.cost) {
              bestSwap = { evict: occ, targetTable, altTable, cost };
            }
          }
        }
      }
    }

    if (!bestSwap) {
      return null;
    }

    placeInState(state, bestSwap.evict.id, bestSwap.altTable);
    placeInState(state, incoming.id, bestSwap.targetTable);
    reasonByGuest.set(
      bestSwap.evict.id,
      `Relocated from ${bestSwap.targetTable.label ?? bestSwap.targetTable.id} to ${bestSwap.altTable.label ?? bestSwap.altTable.id} to open a constraint-valid seat for ${incoming.name}.`,
    );
    reasonByGuest.set(
      incoming.id,
      `Seated at ${bestSwap.targetTable.label ?? bestSwap.targetTable.id} after a single minimal guest swap.`,
    );
  }

  const seatsObj: Record<GuestId, SeatAssignment> = {};
  for (const [gid, assignment] of state.seats.entries()) {
    seatsObj[gid] = assignment;
  }

  return {
    plan: {
      seats: seatsObj,
      version: currentPlan.version + 1,
      seed,
      atHour,
    },
    reasonByGuest,
  };
}

/**
 * Repairs an existing seating plan when late-RSVP guests arrive while moving
 * as few already-seated guests as possible, returning up to 3 ranked options
 * with plain-language move diffs.
 */
export function repairLateRsvp(
  currentPlan: SeatingPlan,
  delta: LateRsvpDelta,
  existingGuests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  seed: number,
  atHour = 20,
): RepairResult {
  const removedIds = new Set<GuestId>(delta.removeGuestIds ?? []);
  const existingFiltered = existingGuests.filter((g) => !removedIds.has(g.id));
  const existingIds = new Set(existingFiltered.map((g) => g.id));
  const newGuests = delta.addGuests.filter((g) => !existingIds.has(g.id));
  const allGuests: Guest[] = [...existingFiltered, ...newGuests];

  const warmthMap = computeWarmthMap(tables, zones, atHour);
  const feasibility = checkFeasibility(allGuests, tables, zones, atHour, warmthMap);

  if (!feasibility.feasible) {
    return {
      feasible: false,
      feasibility,
      bestOption: null,
      options: [],
      seed,
    };
  }

  const baseEval = evaluatePlan(
    currentPlan,
    existingFiltered,
    tables,
    zones,
    atHour,
  );
  const keepApartMap = buildSymmetricKeepApartMap(allGuests);
  const guestById = new Map(allGuests.map((g) => [g.id, g]));
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const newGuestIds = new Set(newGuests.map((g) => g.id));

  const rawOptions: RepairOption[] = [];
  const seenFingerprints = new Set<string>();

  const registerOption = (
    optionId: string,
    label: string,
    candidate: { plan: SeatingPlan; reasonByGuest: Map<GuestId, string> } | null,
  ) => {
    if (!candidate) return;
    const fp = planFingerprint(candidate.plan);
    if (seenFingerprints.has(fp)) return;

    const evaluation = evaluatePlan(
      candidate.plan,
      allGuests,
      tables,
      zones,
      atHour,
    );
    if (!evaluation.valid) return;

    seenFingerprints.add(fp);
    const { moves, existingMovedCount } = buildMoveRecords(
      currentPlan,
      candidate.plan,
      allGuests,
      newGuestIds,
      tableById,
      candidate.reasonByGuest,
    );

    const scoreDelta = evaluation.score - baseEval.score;
    const rulesRestored = Math.max(
      0,
      baseEval.hardViolationCount - evaluation.hardViolationCount,
    );

    rawOptions.push({
      optionId,
      label,
      summary: `${existingMovedCount} existing guest${existingMovedCount === 1 ? '' : 's'} moved · 0 rules broken · Score ${scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta}`,
      plan: candidate.plan,
      evaluation,
      movedGuests: moves,
      existingMovedCount,
      scoreDelta,
      rulesRestored,
    });
  };

  // Option A: Strict minimal-move placement + 1-hop swaps
  registerOption(
    'minimal-moves',
    'Minimal disruption',
    runMinimalMoveStrategy(
      currentPlan,
      newGuests,
      allGuests,
      tables,
      zones,
      warmthMap,
      keepApartMap,
      guestById,
      tableById,
      removedIds,
      false,
      seed,
      atHour,
    ),
  );

  // Option B: Seat incoming late-RSVP family together with minimal table evacuation
  registerOption(
    'keep-family-together',
    'Seat late family together',
    runMinimalMoveStrategy(
      currentPlan,
      newGuests,
      allGuests,
      tables,
      zones,
      warmthMap,
      keepApartMap,
      guestById,
      tableById,
      removedIds,
      true,
      seed + 101,
      atHour,
    ),
  );

  // Option C: Alternative deterministic seed / fallback full solve if tight plan needed multi-hop rescue
  if (rawOptions.length < 3) {
    const altMinimal = runMinimalMoveStrategy(
      currentPlan,
      newGuests,
      allGuests,
      tables,
      zones,
      warmthMap,
      keepApartMap,
      guestById,
      tableById,
      removedIds,
      false,
      seed + 307,
      atHour,
    );
    registerOption('minimal-moves-alt', 'Alternate minimal swap', altMinimal);
  }

  if (rawOptions.length === 0) {
    // Full solve fallback only when local 1-hop swaps could not satisfy tight simultaneous constraints
    const fallback = solveSeating(
      allGuests,
      tables,
      zones,
      seed,
      atHour,
      currentPlan.version + 1,
    );
    if (fallback.feasible && fallback.plan) {
      registerOption('full-rebalance', 'Full hall rebalance', {
        plan: fallback.plan,
        reasonByGuest: new Map(),
      });
    }
  }

  // Rank: fewest existing guests moved first, then highest score
  rawOptions.sort((a, b) => {
    if (a.existingMovedCount !== b.existingMovedCount) {
      return a.existingMovedCount - b.existingMovedCount;
    }
    return b.evaluation.score - a.evaluation.score;
  });

  const topOptions = rawOptions.slice(0, 3);

  return {
    feasible: topOptions.length > 0,
    feasibility:
      topOptions.length > 0
        ? feasibility
        : {
            ...feasibility,
            feasible: false,
            diagnostics: [
              ...feasibility.diagnostics,
              'Unable to repair the seating plan without violating a hard constraint.',
            ],
          },
    bestOption: topOptions[0] ?? null,
    options: topOptions,
    seed,
  };
}

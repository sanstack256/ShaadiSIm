import type {
  ConstraintViolation,
  EvaluationResult,
  FeasibilityResult,
  Guest,
  GuestId,
  HallZone,
  SeatingPlan,
  SeatingTable,
  WarmthMap,
} from '../domain/types';
import { computeWarmthMap } from './warmth';

export function isElder(guest: Guest): boolean {
  return guest.needs.includes('elder');
}

export function needsWheelchair(guest: Guest): boolean {
  return guest.needs.includes('wheelchair');
}

export function wantsWarmth(guest: Guest): boolean {
  return guest.needs.includes('elder') || guest.needs.includes('warm');
}

export function buildSymmetricKeepApartMap(
  guests: readonly Guest[],
): Map<GuestId, Set<GuestId>> {
  const map = new Map<GuestId, Set<GuestId>>();
  for (const guest of guests) {
    if (!map.has(guest.id)) {
      map.set(guest.id, new Set());
    }
  }
  for (const guest of guests) {
    const setA = map.get(guest.id);
    for (const otherId of guest.keepApart) {
      if (otherId === guest.id) {
        continue;
      }
      setA?.add(otherId);
      const setB = map.get(otherId);
      if (setB) {
        setB.add(guest.id);
      } else {
        map.set(otherId, new Set([guest.id]));
      }
    }
  }
  return map;
}

export function checkFeasibility(
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
  precomputedWarmth?: WarmthMap,
): FeasibilityResult {
  const warmthMap = precomputedWarmth ?? computeWarmthMap(tables, zones, atHour);
  const diagnostics: string[] = [];

  const totalCapacity = tables.reduce((sum, table) => sum + Math.max(0, table.capacity), 0);
  const requiredCapacity = guests.length;

  let elderCount = 0;
  let wheelchairCount = 0;
  let elderWheelchairCount = 0;
  for (const guest of guests) {
    const elder = isElder(guest);
    const wc = needsWheelchair(guest);
    if (elder) elderCount += 1;
    if (wc) wheelchairCount += 1;
    if (elder && wc) elderWheelchairCount += 1;
  }

  let nonDraughtCapacity = 0;
  let accessibleCapacity = 0;
  let accessibleNonDraughtCapacity = 0;
  let accessibleTables = 0;
  let nonDraughtTables = 0;

  for (const table of tables) {
    const thermal = warmthMap.tables[table.id];
    const isDraught = thermal?.isInDraught ?? false;
    if (!isDraught) {
      nonDraughtCapacity += table.capacity;
      nonDraughtTables += 1;
    }
    if (table.accessible) {
      accessibleCapacity += table.capacity;
      accessibleTables += 1;
      if (!isDraught) {
        accessibleNonDraughtCapacity += table.capacity;
      }
    }
  }

  if (tables.length === 0 && requiredCapacity > 0) {
    diagnostics.push('No seating tables are configured in the hall.');
  }

  if (requiredCapacity > totalCapacity) {
    diagnostics.push(
      `Not enough seats in the hall: ${requiredCapacity} guests require seats, but total table capacity is ${totalCapacity}.`,
    );
  }

  if (elderCount > nonDraughtCapacity) {
    diagnostics.push(
      `Not enough draught-free seats for elders: ${elderCount} elders need draught-free seats, but only ${nonDraughtCapacity} non-draught seats exist.`,
    );
  }

  if (wheelchairCount > accessibleCapacity) {
    diagnostics.push(
      `Not enough wheelchair-accessible seats: ${wheelchairCount} wheelchair users need accessible tables, but only ${accessibleCapacity} accessible seats exist.`,
    );
  }

  if (elderWheelchairCount > accessibleNonDraughtCapacity) {
    diagnostics.push(
      `Not enough accessible draught-free seats: ${elderWheelchairCount} elderly wheelchair users need accessible non-draught seats, but only ${accessibleNonDraughtCapacity} exist.`,
    );
  }

  // Check pairwise keep-apart lower bound when only 1 valid table exists
  const keepApartMap = buildSymmetricKeepApartMap(guests);
  const guestById = new Map(guests.map((g) => [g.id, g]));
  for (const guest of guests) {
    const enemies = keepApartMap.get(guest.id);
    if (!enemies || enemies.size === 0) continue;

    for (const enemyId of enemies) {
      if (guest.id >= enemyId) continue;
      const enemy = guestById.get(enemyId);
      if (!enemy) continue;

      if (needsWheelchair(guest) && needsWheelchair(enemy) && accessibleTables < 2) {
        diagnostics.push(
          `${guest.name} and ${enemy.name} both require wheelchair access and must sit at separate tables, but fewer than 2 accessible tables exist.`,
        );
      } else if (isElder(guest) && isElder(enemy) && nonDraughtTables < 2) {
        diagnostics.push(
          `${guest.name} and ${enemy.name} are both elders who must sit at separate tables, but fewer than 2 draught-free tables exist.`,
        );
      } else if (tables.length < 2) {
        diagnostics.push(
          `${guest.name} and ${enemy.name} must sit at separate tables, but fewer than 2 tables exist.`,
        );
      }
    }
  }

  return {
    feasible: diagnostics.length === 0,
    diagnostics,
    requiredCapacity,
    totalCapacity,
    elderCount,
    nonDraughtCapacity,
    wheelchairCount,
    accessibleCapacity,
    elderWheelchairCount,
    accessibleNonDraughtCapacity,
  };
}

export function validateConstraints(
  plan: SeatingPlan,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
  precomputedWarmth?: WarmthMap,
): readonly ConstraintViolation[] {
  const warmthMap = precomputedWarmth ?? computeWarmthMap(tables, zones, atHour);
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const keepApartMap = buildSymmetricKeepApartMap(guests);

  const violations: ConstraintViolation[] = [];
  const tableOccupants = new Map<string, Guest[]>();
  const seatTracker = new Map<string, GuestId>();

  for (const guest of guests) {
    const assignment = plan.seats[guest.id];
    if (!assignment) {
      violations.push({
        code: 'UNSEATED_GUEST',
        severity: 'hard',
        message: `${guest.name} has not been assigned a seat.`,
        guestIds: [guest.id],
      });
      continue;
    }

    const table = tableById.get(assignment.tableId);
    if (!table) {
      violations.push({
        code: 'INVALID_TABLE',
        severity: 'hard',
        message: `${guest.name} is assigned to unknown table "${assignment.tableId}".`,
        tableId: assignment.tableId,
        guestIds: [guest.id],
      });
      continue;
    }

    if (
      !Number.isInteger(assignment.seat) ||
      assignment.seat < 1 ||
      assignment.seat > table.capacity
    ) {
      violations.push({
        code: 'TABLE_CAPACITY',
        severity: 'hard',
        message: `${guest.name} is assigned invalid seat #${assignment.seat} at ${table.label ?? table.id} (capacity ${table.capacity}).`,
        tableId: table.id,
        guestIds: [guest.id],
      });
    } else {
      const seatKey = `${table.id}#${assignment.seat}`;
      const existingOccupant = seatTracker.get(seatKey);
      if (existingOccupant) {
        const other = guestById.get(existingOccupant);
        violations.push({
          code: 'DUPLICATE_SEAT',
          severity: 'hard',
          message: `${guest.name} and ${other?.name ?? existingOccupant} are both assigned seat #${assignment.seat} at ${table.label ?? table.id}.`,
          tableId: table.id,
          guestIds: [existingOccupant, guest.id],
        });
      } else {
        seatTracker.set(seatKey, guest.id);
      }
    }

    const occupants = tableOccupants.get(table.id) ?? [];
    occupants.push(guest);
    tableOccupants.set(table.id, occupants);

    if (needsWheelchair(guest) && !table.accessible) {
      violations.push({
        code: 'WHEELCHAIR_ACCESS',
        severity: 'hard',
        message: `${guest.name} requires wheelchair accessibility, but ${table.label ?? table.id} is not accessible.`,
        tableId: table.id,
        guestIds: [guest.id],
      });
    }

    const thermal = warmthMap.tables[table.id];
    if (isElder(guest) && thermal?.isInDraught) {
      violations.push({
        code: 'ELDER_DRAUGHT',
        severity: 'hard',
        message: `${guest.name} is an elder placed in a winter draught zone at ${table.label ?? table.id}.`,
        tableId: table.id,
        guestIds: [guest.id],
      });
    }
  }

  for (const [tableId, occupants] of tableOccupants.entries()) {
    const table = tableById.get(tableId);
    if (!table) continue;

    if (occupants.length > table.capacity) {
      violations.push({
        code: 'TABLE_CAPACITY',
        severity: 'hard',
        message: `${table.label ?? table.id} exceeds capacity (${occupants.length}/${table.capacity} guests).`,
        tableId: table.id,
        guestIds: occupants.map((g) => g.id),
      });
    }

    // Keep-apart pairs at same table
    for (let i = 0; i < occupants.length; i += 1) {
      const a = occupants[i];
      if (!a) continue;
      const enemies = keepApartMap.get(a.id);
      if (!enemies || enemies.size === 0) continue;

      for (let j = i + 1; j < occupants.length; j += 1) {
        const b = occupants[j];
        if (!b) continue;
        if (enemies.has(b.id)) {
          violations.push({
            code: 'KEEP_APART',
            severity: 'hard',
            message: `${a.name} and ${b.name} must not share a table, but both are at ${table.label ?? table.id}.`,
            tableId: table.id,
            guestIds: [a.id, b.id],
          });
        }
      }
    }
  }

  return violations;
}

export function evaluatePlan(
  plan: SeatingPlan,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
): EvaluationResult {
  const warmthMap = computeWarmthMap(tables, zones, atHour);
  const violations = validateConstraints(plan, guests, tables, zones, atHour, warmthMap);
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const keepApartMap = buildSymmetricKeepApartMap(guests);

  // 1. Warmth subscore (elders & warmth-seeking guests)
  let warmthEligible = 0;
  let warmthTotal = 0;
  for (const guest of guests) {
    if (!wantsWarmth(guest)) continue;
    const assignment = plan.seats[guest.id];
    const thermal = assignment ? warmthMap.tables[assignment.tableId] : undefined;
    warmthEligible += 1;
    if (!thermal || thermal.isInDraught) {
      warmthTotal += 0;
    } else {
      warmthTotal += Math.min(100, 35 + thermal.warmthScore * 0.65);
    }
  }
  const warmthScore =
    warmthEligible === 0 ? 100 : Math.round(warmthTotal / warmthEligible);

  // 2. Accessibility subscore
  const wheelchairGuests = guests.filter(needsWheelchair);
  let accessibleSatisfied = 0;
  for (const guest of wheelchairGuests) {
    const assignment = plan.seats[guest.id];
    const table = assignment ? tableById.get(assignment.tableId) : undefined;
    if (table?.accessible) {
      accessibleSatisfied += 1;
    }
  }
  const accessibilityScore =
    wheelchairGuests.length === 0
      ? 100
      : Math.round((accessibleSatisfied / wheelchairGuests.length) * 100);

  // 3. Harmony subscore (keep-apart separation + keep-close co-location)
  let keepApartTotalPairs = 0;
  let keepApartSatisfied = 0;
  for (const guest of guests) {
    const enemies = keepApartMap.get(guest.id);
    if (!enemies) continue;
    for (const enemyId of enemies) {
      if (guest.id >= enemyId) continue;
      keepApartTotalPairs += 1;
      const aTable = plan.seats[guest.id]?.tableId;
      const bTable = plan.seats[enemyId]?.tableId;
      if (aTable && bTable && aTable !== bTable) {
        keepApartSatisfied += 1;
      }
    }
  }

  let keepCloseTotalPairs = 0;
  let keepCloseSatisfied = 0;
  const seenClosePairs = new Set<string>();
  for (const guest of guests) {
    for (const friendId of guest.keepClose) {
      if (friendId === guest.id) continue;
      const pairKey =
        guest.id < friendId ? `${guest.id}|${friendId}` : `${friendId}|${guest.id}`;
      if (seenClosePairs.has(pairKey)) continue;
      seenClosePairs.add(pairKey);
      keepCloseTotalPairs += 1;
      const aTable = plan.seats[guest.id]?.tableId;
      const bTable = plan.seats[friendId]?.tableId;
      if (aTable && bTable && aTable === bTable) {
        keepCloseSatisfied += 1;
      }
    }
  }

  const keepApartRate =
    keepApartTotalPairs === 0 ? 1 : keepApartSatisfied / keepApartTotalPairs;
  const keepCloseRate =
    keepCloseTotalPairs === 0 ? 1 : keepCloseSatisfied / keepCloseTotalPairs;
  const harmonyScore = Math.round((keepApartRate * 0.7 + keepCloseRate * 0.3) * 100);

  // 4. Family togetherness subscore
  const families = new Map<string, Guest[]>();
  for (const guest of guests) {
    const members = families.get(guest.familyId) ?? [];
    members.push(guest);
    families.set(guest.familyId, members);
  }

  let multiMemberFamilies = 0;
  let togethernessSum = 0;
  const avgCapacity =
    tables.length > 0
      ? Math.max(1, Math.round(tables.reduce((s, t) => s + t.capacity, 0) / tables.length))
      : 10;

  for (const members of families.values()) {
    if (members.length <= 1) continue;
    multiMemberFamilies += 1;
    const distinctTables = new Set<string>();
    for (const member of members) {
      const tableId = plan.seats[member.id]?.tableId;
      if (tableId) distinctTables.add(tableId);
    }
    const minPossibleTables = Math.ceil(members.length / avgCapacity);
    const actualTables = Math.max(1, distinctTables.size);
    togethernessSum += Math.min(1, minPossibleTables / actualTables);
  }
  const togethernessScore =
    multiMemberFamilies === 0
      ? 100
      : Math.round((togethernessSum / multiMemberFamilies) * 100);

  // 5. Warm-table fairness (Jain's fairness index across families sharing warm seats)
  const familyWarmRatios: number[] = [];
  for (const members of families.values()) {
    let warmMembers = 0;
    for (const member of members) {
      const tableId = plan.seats[member.id]?.tableId;
      if (tableId && warmthMap.tables[tableId]?.isWarm) {
        warmMembers += 1;
      }
    }
    familyWarmRatios.push(warmMembers / members.length);
  }
  const sumRatios = familyWarmRatios.reduce((s, r) => s + r, 0);
  const sumSqRatios = familyWarmRatios.reduce((s, r) => s + r * r, 0);
  const warmFairnessScore =
    familyWarmRatios.length <= 1 || sumSqRatios === 0
      ? 100
      : Math.round(
          ((sumRatios * sumRatios) / (familyWarmRatios.length * sumSqRatios)) * 100,
        );

  const rawScore = Math.round(
    warmthScore * 0.28 +
      harmonyScore * 0.24 +
      accessibilityScore * 0.16 +
      togethernessScore * 0.22 +
      warmFairnessScore * 0.1,
  );
  const score =
    violations.length === 0
      ? rawScore
      : Math.max(0, rawScore - violations.length * 20);

  // Plain-language summary explanations
  const explanations: string[] = [];
  if (violations.length === 0) {
    explanations.push(
      `All hard constraints satisfied across ${guests.length} guests and ${tables.length} tables.`,
    );
  } else {
    explanations.push(
      `${violations.length} hard constraint violation${violations.length === 1 ? '' : 's'} detected.`,
    );
  }
  if (keepApartTotalPairs > 0) {
    explanations.push(
      `${keepApartSatisfied}/${keepApartTotalPairs} keep-apart pairs are seated at separate tables.`,
    );
  }
  if (wheelchairGuests.length > 0) {
    explanations.push(
      `${accessibleSatisfied}/${wheelchairGuests.length} wheelchair guests are placed at accessible tables.`,
    );
  }
  if (warmthEligible > 0) {
    explanations.push(
      `Elder and warmth comfort score is ${warmthScore}/100 (warm-table fairness ${warmFairnessScore}/100).`,
    );
  }

  // Per-guest plain-language explanations
  const guestExplanations: Record<GuestId, string> = {};
  for (const guest of guests) {
    const assignment = plan.seats[guest.id];
    if (!assignment) {
      guestExplanations[guest.id] = `${guest.name} is currently unseated.`;
      continue;
    }
    const table = tableById.get(assignment.tableId);
    const thermal = warmthMap.tables[assignment.tableId];
    const reasons: string[] = [];

    if (table?.accessible && needsWheelchair(guest)) {
      reasons.push('wheelchair-accessible table');
    }
    if (thermal) {
      if (thermal.isWarm) {
        reasons.push(`warm zone (${thermal.warmthScore}/100)`);
      } else if (!thermal.isInDraught) {
        reasons.push('sheltered from winter draught');
      } else {
        reasons.push('draught-affected zone');
      }
    }
    const enemies = keepApartMap.get(guest.id);
    if (enemies && enemies.size > 0) {
      reasons.push('separated from keep-apart conflicts');
    }

    guestExplanations[guest.id] = `${guest.name} sits at ${table?.label ?? assignment.tableId} (seat ${assignment.seat}): ${reasons.join(', ')}.`;
  }

  return {
    valid: violations.length === 0,
    hardViolationCount: violations.length,
    score,
    subscores: {
      warmth: warmthScore,
      harmony: harmonyScore,
      accessibility: accessibilityScore,
      togetherness: togethernessScore,
      warmFairness: warmFairnessScore,
    },
    violations,
    explanations,
    guestExplanations,
    warmthMap,
  };
}

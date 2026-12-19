import type {
  CharacterExpression,
  CharacterId,
  ConstraintCode,
  ConstraintViolation,
  EvaluationResult,
  Guest,
  GuestId,
  HallZone,
  SeatAssignment,
  SeatingPlan,
  SeatingTable,
} from '../../domain/types';
import {
  buildSymmetricKeepApartMap,
  evaluatePlan,
  isElder,
  needsWheelchair,
  validateConstraints,
} from '../../../shared/solver';

export type HallRuleId =
  | 'capacity'
  | 'elders-warm'
  | 'keep-apart'
  | 'wheelchair-access'
  | 'families-together'
  | 'warm-fairness';

export interface RuleSummaryItem {
  readonly id: HallRuleId;
  readonly name: string;
  readonly kind: 'Hard rule' | 'Soft goal';
  readonly status: 'pass' | 'warn' | 'fail';
  readonly satisfiedCount: number;
  readonly totalCount: number;
  readonly violatedCount: number;
  readonly summary: string;
  readonly affectedGuestIds: readonly GuestId[];
  readonly affectedTableIds: readonly string[];
  readonly characterId: CharacterId;
}

export interface TableCompatibilityResult {
  readonly compatible: boolean;
  readonly nextSeat: number | null;
  readonly reason: string;
  readonly violationCode?: ConstraintCode;
  readonly affectedCharacterId?: CharacterId;
}

export interface ManualMoveProposal {
  readonly allowed: boolean;
  readonly nextPlan: SeatingPlan | null;
  readonly evaluation: EvaluationResult | null;
  readonly reason: string;
  readonly violations: readonly ConstraintViolation[];
  readonly affectedCharacterId: CharacterId;
}

export function findNextFreeSeat(
  plan: SeatingPlan,
  table: SeatingTable,
  ignoreGuestId?: GuestId,
): number | null {
  const occupied = new Set<number>();
  for (const [gid, seat] of Object.entries(plan.seats)) {
    if (gid === ignoreGuestId) continue;
    if (seat.tableId === table.id) {
      occupied.add(seat.seat);
    }
  }
  for (let s = 1; s <= table.capacity; s += 1) {
    if (!occupied.has(s)) {
      return s;
    }
  }
  return null;
}

function characterForViolationCode(code: ConstraintCode | undefined): CharacterId {
  switch (code) {
    case 'ELDER_DRAUGHT':
    case 'MANDATORY_WARMTH':
      return 'kamla-dadi';
    case 'KEEP_APART':
      return 'balbir-uncle';
    case 'WHEELCHAIR_ACCESS':
    case 'AISLE_OBSTRUCTION':
      return 'farah';
    default:
      return 'gupta-ji';
  }
}

/**
 * Evaluates whether moving `guestId` to `targetTableId` satisfies ALL hard
 * constraints using the authoritative `shared/solver/evaluate.ts` validator.
 */
export function evaluateTableDropCompatibility(
  plan: SeatingPlan,
  guestId: GuestId,
  targetTable: SeatingTable,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour: number,
  preferredSeat?: number,
): TableCompatibilityResult {
  const currentSeat = plan.seats[guestId];
  const candidateSeat =
    preferredSeat !== undefined &&
    preferredSeat >= 1 &&
    preferredSeat <= targetTable.capacity &&
    !Object.entries(plan.seats).some(
      ([gid, s]) =>
        gid !== guestId &&
        s.tableId === targetTable.id &&
        s.seat === preferredSeat,
    )
      ? preferredSeat
      : findNextFreeSeat(plan, targetTable, guestId);

  if (candidateSeat === null) {
    return {
      compatible: false,
      nextSeat: null,
      reason: `${targetTable.label ?? targetTable.id} is full (${targetTable.capacity}/${targetTable.capacity} seats occupied).`,
      violationCode: 'TABLE_CAPACITY',
      affectedCharacterId: 'gupta-ji',
    };
  }

  if (currentSeat && currentSeat.tableId === targetTable.id && currentSeat.seat === candidateSeat) {
    return {
      compatible: true,
      nextSeat: candidateSeat,
      reason: `Already seated at ${targetTable.label ?? targetTable.id} seat ${candidateSeat}.`,
    };
  }

  const candidatePlan: SeatingPlan = {
    ...plan,
    seats: {
      ...plan.seats,
      [guestId]: { tableId: targetTable.id, seat: candidateSeat },
    },
  };

  // Validate strictly via shared/solver without duplicating constraint rules
  const seatedGuests = guests.filter((g) => Boolean(candidatePlan.seats[g.id]));
  const violations = validateConstraints(
    candidatePlan,
    seatedGuests,
    tables,
    zones,
    atHour,
  );

  const blocking = violations.find(
    (v) => v.guestIds.includes(guestId) || v.tableId === targetTable.id,
  );

  if (blocking) {
    return {
      compatible: false,
      nextSeat: null,
      reason: blocking.message,
      violationCode: blocking.code,
      affectedCharacterId: characterForViolationCode(blocking.code),
    };
  }

  return {
    compatible: true,
    nextSeat: candidateSeat,
    reason: `Compatible: seat #${candidateSeat} open at ${targetTable.label ?? targetTable.id}.`,
  };
}

/**
 * Validates and computes a manual seating move via the shared evaluation engine.
 * Hard constraint violations are rejected and never silently mutate the plan.
 */
export function proposeManualMove(params: {
  plan: SeatingPlan;
  guestId: GuestId;
  targetTableId: string;
  targetSeat?: number;
  guests: readonly Guest[];
  tables: readonly SeatingTable[];
  zones: readonly HallZone[];
  atHour: number;
}): ManualMoveProposal {
  const targetTable = params.tables.find((t) => t.id === params.targetTableId);
  const guest = params.guests.find((g) => g.id === params.guestId);
  if (!targetTable || !guest) {
    return {
      allowed: false,
      nextPlan: null,
      evaluation: null,
      reason: 'Selected guest or target table was not found.',
      violations: [],
      affectedCharacterId: 'gupta-ji',
    };
  }

  const compat = evaluateTableDropCompatibility(
    params.plan,
    params.guestId,
    targetTable,
    params.guests,
    params.tables,
    params.zones,
    params.atHour,
    params.targetSeat,
  );

  if (!compat.compatible || compat.nextSeat === null) {
    return {
      allowed: false,
      nextPlan: null,
      evaluation: null,
      reason: compat.reason,
      violations: [
        {
          code: compat.violationCode ?? 'TABLE_CAPACITY',
          severity: 'hard',
          message: compat.reason,
          tableId: targetTable.id,
          guestIds: [guest.id],
        },
      ],
      affectedCharacterId: compat.affectedCharacterId ?? 'gupta-ji',
    };
  }

  const nextSeats: Record<GuestId, SeatAssignment> = {
    ...params.plan.seats,
    [guest.id]: { tableId: targetTable.id, seat: compat.nextSeat },
  };
  const nextPlan: SeatingPlan = {
    ...params.plan,
    seats: nextSeats,
  };

  const evaluation = evaluatePlan(
    nextPlan,
    params.guests,
    params.tables,
    params.zones,
    params.atHour,
  );

  // Double-check no hard violation was introduced on the moved guest or target table
  const hardBlocking = evaluation.violations.filter(
    (v) =>
      v.code !== 'UNSEATED_GUEST' &&
      (v.guestIds.includes(guest.id) || v.tableId === targetTable.id),
  );
  if (hardBlocking.length > 0) {
    const first = hardBlocking[0];
    return {
      allowed: false,
      nextPlan: null,
      evaluation: null,
      reason: first?.message ?? 'Placement violates a hard constraint.',
      violations: hardBlocking,
      affectedCharacterId: characterForViolationCode(first?.code),
    };
  }

  return {
    allowed: true,
    nextPlan,
    evaluation,
    reason: `Seated ${guest.name} at ${targetTable.label ?? targetTable.id} (seat ${compat.nextSeat}).`,
    violations: [],
    affectedCharacterId: isElder(guest)
      ? 'kamla-dadi'
      : needsWheelchair(guest)
        ? 'farah'
        : 'meera',
  };
}

export function formatWeddingHour(hour: number): string {
  const whole = Math.floor(hour);
  const mins = Math.round((hour - whole) * 60);
  const h12 = whole > 12 ? whole - 12 : whole;
  const suffix = whole >= 12 ? 'PM' : 'AM';
  return mins === 0
    ? `${h12}:00 ${suffix}`
    : `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function proposeUnseatGuest(params: {
  plan: SeatingPlan;
  guestId: GuestId;
  guests: readonly Guest[];
  tables: readonly SeatingTable[];
  zones: readonly HallZone[];
  atHour: number;
}): { nextPlan: SeatingPlan; evaluation: EvaluationResult } {
  const nextSeats: Record<GuestId, SeatAssignment> = Object.fromEntries(
    Object.entries(params.plan.seats).filter(([gid]) => gid !== params.guestId),
  );
  const nextPlan: SeatingPlan = {
    ...params.plan,
    seats: nextSeats,
  };
  const evaluation = evaluatePlan(
    nextPlan,
    params.guests,
    params.tables,
    params.zones,
    params.atHour,
  );
  return { nextPlan, evaluation };
}

/**
 * Derives the six Insights Panel rules directly from `evaluatePlan` output—
 * never inventing synthetic counts or duplicating solver rules.
 */
export function summarizeRulesFromEvaluation(
  evaluation: EvaluationResult,
  plan: SeatingPlan,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
): readonly RuleSummaryItem[] {
  const capViolations = evaluation.violations.filter(
    (v) => v.code === 'TABLE_CAPACITY' || v.code === 'DUPLICATE_SEAT',
  );
  const unseatedViolations = evaluation.violations.filter(
    (v) => v.code === 'UNSEATED_GUEST',
  );
  const elderViolations = evaluation.violations.filter(
    (v) => v.code === 'ELDER_DRAUGHT' || v.code === 'MANDATORY_WARMTH',
  );
  const feudViolations = evaluation.violations.filter(
    (v) => v.code === 'KEEP_APART',
  );
  const wcViolations = evaluation.violations.filter(
    (v) => v.code === 'WHEELCHAIR_ACCESS' || v.code === 'AISLE_OBSTRUCTION',
  );

  // 1. Capacity & seat assignment
  const seatedCount = guests.filter((g) => Boolean(plan.seats[g.id])).length;
  const capacityRule: RuleSummaryItem = {
    id: 'capacity',
    name: 'Capacity',
    kind: 'Hard rule',
    status:
      capViolations.length > 0
        ? 'fail'
        : unseatedViolations.length > 0
          ? 'warn'
          : 'pass',
    satisfiedCount: seatedCount,
    totalCount: guests.length,
    violatedCount: capViolations.length + unseatedViolations.length,
    summary:
      capViolations.length > 0
        ? `${capViolations.length} table capacity violation(s).`
        : unseatedViolations.length > 0
          ? `${seatedCount}/${guests.length} seated (${unseatedViolations.length} unseated waiting).`
          : `All ${guests.length} guests seated within table capacity.`,
    affectedGuestIds: [
      ...capViolations.flatMap((v) => v.guestIds),
      ...unseatedViolations.flatMap((v) => v.guestIds),
    ],
    affectedTableIds: capViolations
      .map((v) => v.tableId)
      .filter((id): id is string => Boolean(id)),
    characterId: 'gupta-ji',
  };

  // 2. Elders warm (draught-free)
  const seatedElders = guests.filter((g) => isElder(g) && Boolean(plan.seats[g.id]));
  const elderViolatedIds = new Set(elderViolations.flatMap((v) => v.guestIds));
  const eldersWarmRule: RuleSummaryItem = {
    id: 'elders-warm',
    name: 'Elders warm',
    kind: 'Hard rule',
    status: elderViolations.length > 0 ? 'fail' : 'pass',
    satisfiedCount: Math.max(0, seatedElders.length - elderViolatedIds.size),
    totalCount: seatedElders.length,
    violatedCount: elderViolations.length,
    summary:
      elderViolations.length > 0
        ? `${elderViolations.length} seated elder(s) in a winter draught zone.`
        : `All ${seatedElders.length} seated elders are sheltered from draughts (warmth ${evaluation.subscores.warmth}/100).`,
    affectedGuestIds: elderViolations.flatMap((v) => v.guestIds),
    affectedTableIds:
      elderViolations.length > 0
        ? elderViolations
            .map((v) => v.tableId)
            .filter((id): id is string => Boolean(id))
        : evaluation.warmthMap.draughtTableIds,
    characterId: 'kamla-dadi',
  };

  // 3. Keep apart
  const keepApartMap = buildSymmetricKeepApartMap(guests);
  let totalPairs = 0;
  const pairTables = new Set<string>();
  const pairGuests = new Set<string>();
  for (const guest of guests) {
    const enemies = keepApartMap.get(guest.id);
    if (!enemies) continue;
    for (const enemyId of enemies) {
      if (guest.id >= enemyId) continue;
      totalPairs += 1;
      pairGuests.add(guest.id);
      pairGuests.add(enemyId);
      const tA = plan.seats[guest.id]?.tableId;
      const tB = plan.seats[enemyId]?.tableId;
      if (tA) pairTables.add(tA);
      if (tB) pairTables.add(tB);
    }
  }
  const keepApartRule: RuleSummaryItem = {
    id: 'keep-apart',
    name: 'Keep apart',
    kind: 'Hard rule',
    status: feudViolations.length > 0 ? 'fail' : 'pass',
    satisfiedCount: Math.max(0, totalPairs - feudViolations.length),
    totalCount: totalPairs,
    violatedCount: feudViolations.length,
    summary:
      feudViolations.length > 0
        ? `${feudViolations.length} keep-apart pair(s) sharing a table.`
        : `All ${totalPairs} keep-apart pairs are at separate tables.`,
    affectedGuestIds:
      feudViolations.length > 0
        ? feudViolations.flatMap((v) => v.guestIds)
        : [...pairGuests],
    affectedTableIds:
      feudViolations.length > 0
        ? feudViolations
            .map((v) => v.tableId)
            .filter((id): id is string => Boolean(id))
        : [...pairTables],
    characterId: 'balbir-uncle',
  };

  // 4. Wheelchair access
  const seatedWheelchair = guests.filter(
    (g) => needsWheelchair(g) && Boolean(plan.seats[g.id]),
  );
  const accessibleTableIds = tables.filter((t) => t.accessible).map((t) => t.id);
  const wcRule: RuleSummaryItem = {
    id: 'wheelchair-access',
    name: 'Wheelchair access',
    kind: 'Hard rule',
    status: wcViolations.length > 0 ? 'fail' : 'pass',
    satisfiedCount: Math.max(0, seatedWheelchair.length - wcViolations.length),
    totalCount: seatedWheelchair.length,
    violatedCount: wcViolations.length,
    summary:
      wcViolations.length > 0
        ? `${wcViolations.length} wheelchair user(s) placed at inaccessible table(s).`
        : `All ${seatedWheelchair.length} seated wheelchair users are at accessible aisle tables.`,
    affectedGuestIds:
      wcViolations.length > 0
        ? wcViolations.flatMap((v) => v.guestIds)
        : seatedWheelchair.map((g) => g.id),
    affectedTableIds:
      wcViolations.length > 0
        ? wcViolations
            .map((v) => v.tableId)
            .filter((id): id is string => Boolean(id))
        : accessibleTableIds,
    characterId: 'farah',
  };

  // 5. Families together (soft goal — exact count from seated families)
  const familyGroups = new Map<string, Guest[]>();
  for (const g of guests) {
    if (!plan.seats[g.id]) continue;
    const arr = familyGroups.get(g.familyId) ?? [];
    arr.push(g);
    familyGroups.set(g.familyId, arr);
  }
  let multiFamilies = 0;
  let unifiedFamilies = 0;
  const splitTables = new Set<string>();
  for (const members of familyGroups.values()) {
    if (members.length <= 1) continue;
    multiFamilies += 1;
    const distinct = new Set(
      members
        .map((m) => plan.seats[m.id]?.tableId)
        .filter((id): id is string => Boolean(id)),
    );
    const minNeeded = Math.ceil(members.length / 10);
    if (distinct.size <= minNeeded) {
      unifiedFamilies += 1;
    } else {
      for (const tid of distinct) splitTables.add(tid);
    }
  }
  const familiesRule: RuleSummaryItem = {
    id: 'families-together',
    name: 'Families together',
    kind: 'Soft goal',
    status: evaluation.subscores.togetherness >= 80 ? 'pass' : 'warn',
    satisfiedCount: unifiedFamilies,
    totalCount: multiFamilies,
    violatedCount: Math.max(0, multiFamilies - unifiedFamilies),
    summary: `${unifiedFamilies}/${multiFamilies} seated multi-member families kept at minimal tables (score ${evaluation.subscores.togetherness}/100).`,
    affectedGuestIds: [],
    affectedTableIds: [...splitTables],
    characterId: 'meera',
  };

  // 6. Warm tables shared fairly (soft goal — from evaluation.subscores.warmFairness)
  const warmTableCount = evaluation.warmthMap.warmTableIds.length;
  const warmFairnessRule: RuleSummaryItem = {
    id: 'warm-fairness',
    name: 'Warm tables shared fairly',
    kind: 'Soft goal',
    status: evaluation.subscores.warmFairness >= 65 ? 'pass' : 'warn',
    satisfiedCount: evaluation.subscores.warmFairness,
    totalCount: 100,
    violatedCount: 0,
    summary: `Fairness index ${evaluation.subscores.warmFairness}/100 across ${warmTableCount} warm table(s).`,
    affectedGuestIds: [],
    affectedTableIds: evaluation.warmthMap.warmTableIds,
    characterId: 'kamla-dadi',
  };

  return [
    capacityRule,
    eldersWarmRule,
    keepApartRule,
    wcRule,
    familiesRule,
    warmFairnessRule,
  ];
}

export function getDadiExpression(
  evaluation: EvaluationResult,
  plan: SeatingPlan,
  dadiGuestId: string,
): { expression: CharacterExpression; statusText: string } {
  const seat = plan.seats[dadiGuestId];
  if (!seat) {
    return {
      expression: 'neutral',
      statusText: 'Kamla Dadi is waiting to be seated.',
    };
  }
  const thermal = evaluation.warmthMap.tables[seat.tableId];
  if (!thermal) {
    return {
      expression: 'neutral',
      statusText: `Kamla Dadi is at ${seat.tableId} (thermal profile unavailable).`,
    };
  }
  if (thermal.isInDraught) {
    return {
      expression: 'worried',
      statusText: `Draught alert: Kamla Dadi at ${seat.tableId} is exposed to draught (${thermal.draughtScore}/100).`,
    };
  }
  if (thermal.isWarm) {
    return {
      expression: 'happy',
      statusText: `Kamla Dadi is warm at ${seat.tableId} (warmth ${thermal.warmthScore}/100, draught ${thermal.draughtScore}/100).`,
    };
  }
  return {
    expression: 'neutral',
    statusText: `Kamla Dadi is sheltered at ${seat.tableId} (warmth ${thermal.warmthScore}/100, draught ${thermal.draughtScore}/100).`,
  };
}

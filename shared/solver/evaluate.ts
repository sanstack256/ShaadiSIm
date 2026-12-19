import type {
  ConstraintViolation,
  EvaluationResult,
  FairnessDetail,
  Guest,
  GuestId,
  HallZone,
  SeatingPlan,
  SeatingTable,
  SoftPreferenceResult,
  SolverOptions,
  UnresolvedCondition,
  WarmthMap,
  WarmthPolicy,
} from '../domain/types';
import { buildConflictGraph, buildSymmetricKeepApartMap } from './conflictGraph';
import { checkFeasibility } from './feasibility';
import {
  isElder,
  needsWheelchair,
  requiresDraughtFreeSeat,
  resolveScoringWeights,
  resolveWarmthPolicy,
  wantsWarmth,
} from './policy';
import { validateSolverInputs } from './validate';
import { computeWarmthMap, findAisleObstructingTables } from './warmth';

export {
  buildConflictGraph,
  buildSymmetricKeepApartMap,
  checkFeasibility,
  isElder,
  needsWheelchair,
  requiresDraughtFreeSeat,
  wantsWarmth,
};

/**
 * Computes Jain's fairness index across non-negative family warm-seat shares.
 * Range: [1/n, 1] when at least one family has a positive share; 1.0 for
 * trivial distributions (n <= 1 or 0 warm seats distributed).
 */
export function computeJainFairness(
  familyWarmRatios: readonly number[],
  warmSeatsDistributed: number,
  totalWarmCapacity: number,
): FairnessDetail {
  const n = familyWarmRatios.length;
  if (n === 0) {
    return {
      jainIndex: 1,
      score: 100,
      familyCount: 0,
      warmSeatsDistributed: 0,
      totalWarmCapacity,
      interpretation: 'No families present to compare warm-seat distribution.',
    };
  }
  if (n === 1) {
    return {
      jainIndex: 1,
      score: 100,
      familyCount: 1,
      warmSeatsDistributed,
      totalWarmCapacity,
      interpretation:
        'Single family present; warm-seat distribution across families is trivially uniform (J = 1.00).',
    };
  }

  let sum = 0;
  let sumSq = 0;
  for (const raw of familyWarmRatios) {
    const r = Number.isFinite(raw) ? Math.max(0, raw) : 0;
    sum += r;
    sumSq += r * r;
  }

  if (sumSq === 0) {
    return {
      jainIndex: totalWarmCapacity === 0 ? 1 : 0,
      score: totalWarmCapacity === 0 ? 100 : 0,
      familyCount: n,
      warmSeatsDistributed: 0,
      totalWarmCapacity,
      interpretation:
        totalWarmCapacity === 0
          ? 'No tables are classified as warm in the current venue configuration; fairness index is trivially 1.00.'
          : `Zero of ${totalWarmCapacity} available warm seats are occupied across ${n} families.`,
    };
  }

  const jainIndex = (sum * sum) / (n * sumSq);
  const clamped = Math.max(0, Math.min(1, jainIndex));
  const score = Math.round(clamped * 100);

  return {
    jainIndex: Math.round(clamped * 1000) / 1000,
    score,
    familyCount: n,
    warmSeatsDistributed,
    totalWarmCapacity,
    interpretation: `Jain fairness index J = ${clamped.toFixed(2)} across ${n} families sharing ${warmSeatsDistributed} warm seats (measures equal proportion of warm seats per family; does not measure proximity to the Mandap).`,
  };
}

/**
 * Independent hard-constraint validator. Never trusts solver state; inspects
 * the supplied `plan` against `guests`, `tables`, `zones`, `atHour`, and `policy`.
 */
export function validateConstraints(
  plan: SeatingPlan,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
  precomputedWarmth?: WarmthMap,
  partialPolicy?: Partial<WarmthPolicy>,
): readonly ConstraintViolation[] {
  const policy = precomputedWarmth?.policy ?? resolveWarmthPolicy(partialPolicy);
  const inputValidation = validateSolverInputs(guests, tables, zones, atHour);
  const warmthMap =
    precomputedWarmth ?? computeWarmthMap(tables, zones, atHour, policy);
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const keepApartMap = buildSymmetricKeepApartMap(guests);

  const violations: ConstraintViolation[] = [];

  // 0. Malformed boundary inputs
  for (const err of inputValidation.errors) {
    violations.push({
      id: `INVALID_INPUT:${err.code}:${err.entityId ?? 'global'}`,
      code: 'INVALID_INPUT',
      severity: 'hard',
      message: err.message,
      guestIds: [],
      evidence: [`Validation error code: ${err.code}`],
      remediation: 'Correct the malformed guest, table, or zone input before solving.',
    });
  }

  // 1. Aisle clearance check
  const aisleObstructions = findAisleObstructingTables(tables, zones);
  for (const obs of aisleObstructions) {
    violations.push({
      id: `AISLE_OBSTRUCTION:${obs.tableId}:${obs.zoneId}`,
      code: 'AISLE_OBSTRUCTION',
      severity: 'hard',
      message: `Table ${obs.tableId} obstructs accessibility aisle zone "${obs.zoneId}".`,
      tableId: obs.tableId,
      guestIds: [],
      evidence: [`Table ${obs.tableId} center lies strictly inside aisle polygon "${obs.zoneId}".`],
      remediation: `Move table ${obs.tableId} outside aisle "${obs.zoneId}".`,
    });
  }

  const tableOccupants = new Map<string, Guest[]>();
  const seatTracker = new Map<string, GuestId>();

  for (const guest of guests) {
    const assignment = plan.seats[guest.id];
    if (!assignment) {
      violations.push({
        id: `UNSEATED_GUEST:${guest.id}`,
        code: 'UNSEATED_GUEST',
        severity: 'hard',
        message: `${guest.name} has not been assigned a seat.`,
        guestIds: [guest.id],
        evidence: [`No seat entry found in plan.seats for guest "${guest.id}".`],
        remediation: `Assign ${guest.name} to an open compatible table.`,
      });
      continue;
    }

    const table = tableById.get(assignment.tableId);
    if (!table) {
      violations.push({
        id: `INVALID_TABLE:${assignment.tableId}:${guest.id}`,
        code: 'INVALID_TABLE',
        severity: 'hard',
        message: `${guest.name} is assigned to unknown table "${assignment.tableId}".`,
        tableId: assignment.tableId,
        guestIds: [guest.id],
        evidence: [`Table "${assignment.tableId}" does not exist in venue table list.`],
        remediation: `Reassign ${guest.name} to a configured table.`,
      });
      continue;
    }

    if (
      !Number.isInteger(assignment.seat) ||
      assignment.seat < 1 ||
      assignment.seat > table.capacity
    ) {
      violations.push({
        id: `TABLE_CAPACITY:seat:${table.id}:${guest.id}`,
        code: 'TABLE_CAPACITY',
        severity: 'hard',
        message: `${guest.name} is assigned invalid seat #${assignment.seat} at ${table.label ?? table.id} (capacity ${table.capacity}).`,
        tableId: table.id,
        guestIds: [guest.id],
        evidence: [
          `Seat index ${assignment.seat} outside valid range 1..${table.capacity}.`,
        ],
        remediation: `Assign a valid seat number between 1 and ${table.capacity}.`,
      });
    } else {
      const seatKey = `${table.id}#${assignment.seat}`;
      const existingOccupant = seatTracker.get(seatKey);
      if (existingOccupant) {
        const other = guestById.get(existingOccupant);
        violations.push({
          id: `DUPLICATE_SEAT:${table.id}:${assignment.seat}:${existingOccupant}:${guest.id}`,
          code: 'DUPLICATE_SEAT',
          severity: 'hard',
          message: `${guest.name} and ${other?.name ?? existingOccupant} are both assigned seat #${assignment.seat} at ${table.label ?? table.id}.`,
          tableId: table.id,
          guestIds: [existingOccupant, guest.id],
          evidence: [`Seat ${table.id}#${assignment.seat} has multiple assignees.`],
          remediation: `Move one guest to a distinct unoccupied seat.`,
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
        id: `WHEELCHAIR_ACCESS:${table.id}:${guest.id}`,
        code: 'WHEELCHAIR_ACCESS',
        severity: 'hard',
        message: `${guest.name} requires wheelchair accessibility, but ${table.label ?? table.id} is not accessible.`,
        tableId: table.id,
        guestIds: [guest.id],
        evidence: [
          `Guest "${guest.id}" has need "wheelchair"; table "${table.id}" has accessible=false.`,
        ],
        remediation: `Move ${guest.name} to a table marked accessible.`,
      });
    }

    const thermal = warmthMap.tables[table.id];
    if (requiresDraughtFreeSeat(guest, policy) && thermal?.isInDraught) {
      const isElderRule = policy.eldersAvoidDraught && isElder(guest);
      const code = isElderRule ? 'ELDER_DRAUGHT' : 'MANDATORY_WARMTH';
      violations.push({
        id: `${code}:${table.id}:${guest.id}`,
        code,
        severity: 'hard',
        message: isElderRule
          ? `${guest.name} is an elder placed in a winter draught zone at ${table.label ?? table.id}.`
          : `${guest.name} requires draught-free warm seating, but ${table.label ?? table.id} is draught-exposed.`,
        tableId: table.id,
        guestIds: [guest.id],
        evidence: [
          `Table "${table.id}" draught index is ${thermal.draughtScore}/100 (threshold ${policy.draughtThreshold}) at ${atHour}:00.`,
        ],
        remediation: `Relocate ${guest.name} to a non-draught table.`,
      });
    }
  }

  for (const [tableId, occupants] of tableOccupants.entries()) {
    const table = tableById.get(tableId);
    if (!table) continue;

    if (occupants.length > table.capacity) {
      violations.push({
        id: `TABLE_CAPACITY:overflow:${table.id}`,
        code: 'TABLE_CAPACITY',
        severity: 'hard',
        message: `${table.label ?? table.id} exceeds capacity (${occupants.length}/${table.capacity} guests).`,
        tableId: table.id,
        guestIds: occupants.map((g) => g.id),
        evidence: [
          `Assigned count ${occupants.length} > configured capacity ${table.capacity}.`,
        ],
        remediation: `Relocate ${occupants.length - table.capacity} guest(s) from ${table.label ?? table.id}.`,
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
            id: `KEEP_APART:${table.id}:${a.id}:${b.id}`,
            code: 'KEEP_APART',
            severity: 'hard',
            message: `${a.name} and ${b.name} must not share a table, but both are at ${table.label ?? table.id}.`,
            tableId: table.id,
            guestIds: [a.id, b.id],
            evidence: [
              `Symmetric keep-apart edge exists between "${a.id}" and "${b.id}"; both seated at "${table.id}".`,
            ],
            remediation: `Move either ${a.name} or ${b.name} to a different table.`,
          });
        }
      }
    }
  }

  return violations;
}

/**
 * Independently evaluates a seating plan against all hard constraints and soft
 * preferences, returning normalized scores, fairness detail, unresolved
 * conditions, and evidence-backed explanations.
 */
export function evaluatePlan(
  plan: SeatingPlan,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
  options?: SolverOptions,
): EvaluationResult {
  const policy = resolveWarmthPolicy(options?.warmthPolicy);
  const weights = resolveScoringWeights(options?.scoringWeights);
  const warmthMap = computeWarmthMap(tables, zones, atHour, policy);
  const graph = buildConflictGraph(guests, policy);
  const violations = validateConstraints(
    plan,
    guests,
    tables,
    zones,
    atHour,
    warmthMap,
    policy,
  );
  const tableById = new Map(tables.map((t) => [t.id, t]));

  // Unresolved non-fatal conditions (warnings / missing information)
  const unresolvedConditions: UnresolvedCondition[] = [];
  if (warmthMap.dataCompleteness === 'no_environment') {
    unresolvedConditions.push({
      code: 'MISSING_ENVIRONMENT',
      severity: 'warning',
      message:
        'No heaters or draught zones are configured; thermal suitability cannot be verified from environmental inputs.',
      guestIds: graph.mandatoryWarmthGuestIds,
      tableIds: tables.map((t) => t.id),
    });
  }
  for (const ref of graph.danglingReferences) {
    unresolvedConditions.push({
      code: 'DANGLING_REFERENCE',
      severity: 'warning',
      message: `Guest "${ref.sourceGuestId}" references unknown guest "${ref.targetGuestId}" in ${ref.kind}.`,
      guestIds: [ref.sourceGuestId],
      tableIds: [],
    });
  }
  for (const c of graph.contradictions) {
    unresolvedConditions.push({
      code: 'CONTRADICTORY_RELATIONSHIP',
      severity: 'warning',
      message: `Guests "${c.a}" and "${c.b}" are marked both keepApart and keepClose; hard keepApart overrides soft keepClose.`,
      guestIds: [c.a, c.b],
      tableIds: [],
    });
  }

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

  // 3. Harmony subscore (non-double-counted: measures soft keepClose co-location
  //    on non-contradictory pairs; drops proportionally if hard keepApart is broken)
  let keepApartTotalPairs = 0;
  let keepApartSatisfied = 0;
  for (const edge of graph.keepApartEdges) {
    keepApartTotalPairs += 1;
    const aTable = plan.seats[edge.a]?.tableId;
    const bTable = plan.seats[edge.b]?.tableId;
    if (aTable && bTable && aTable !== bTable) {
      keepApartSatisfied += 1;
    }
  }

  const contradictoryKeys = new Set(
    graph.contradictions.map((c) => `${c.a}|${c.b}`),
  );
  let keepCloseTotalPairs = 0;
  let keepCloseSatisfied = 0;
  for (const edge of graph.keepCloseEdges) {
    if (contradictoryKeys.has(`${edge.a}|${edge.b}`)) {
      continue; // Hard keepApart overrides contradictory keepClose
    }
    keepCloseTotalPairs += 1;
    const aTable = plan.seats[edge.a]?.tableId;
    const bTable = plan.seats[edge.b]?.tableId;
    if (aTable && bTable && aTable === bTable) {
      keepCloseSatisfied += 1;
    }
  }

  const keepApartRate =
    keepApartTotalPairs === 0 ? 1 : keepApartSatisfied / keepApartTotalPairs;
  const keepCloseRate =
    keepCloseTotalPairs === 0 ? 1 : keepCloseSatisfied / keepCloseTotalPairs;
  const harmonyScore = Math.round(keepApartRate * keepCloseRate * 100);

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
      ? Math.max(
          1,
          Math.round(
            tables.reduce((s, t) => s + Math.max(1, t.capacity), 0) /
              tables.length,
          ),
        )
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

  // 5. Warm-table fairness (audited Jain's fairness index)
  const familyWarmRatios: number[] = [];
  let warmSeatsDistributed = 0;
  for (const members of families.values()) {
    let warmMembers = 0;
    for (const member of members) {
      const tableId = plan.seats[member.id]?.tableId;
      if (tableId && warmthMap.tables[tableId]?.isWarm) {
        warmMembers += 1;
        warmSeatsDistributed += 1;
      }
    }
    familyWarmRatios.push(warmMembers / members.length);
  }
  const totalWarmCapacity = tables
    .filter((t) => warmthMap.tables[t.id]?.isWarm)
    .reduce((sum, t) => sum + t.capacity, 0);

  const fairnessDetail = computeJainFairness(
    familyWarmRatios,
    warmSeatsDistributed,
    totalWarmCapacity,
  );
  const warmFairnessScore = fairnessDetail.score;

  const rawSoftScore = Math.round(
    warmthScore * weights.warmth +
      harmonyScore * weights.harmony +
      accessibilityScore * weights.accessibility +
      togethernessScore * weights.togetherness +
      warmFairnessScore * weights.warmFairness,
  );

  // Hard violations must never be masked by a high overall score
  const score =
    violations.length === 0
      ? rawSoftScore
      : Math.min(49, Math.max(0, rawSoftScore - violations.length * 20));

  const softResults: SoftPreferenceResult[] = [
    {
      key: 'warmth',
      weight: weights.warmth,
      score: warmthScore,
      summary:
        warmthEligible === 0
          ? 'No warmth-priority guests configured.'
          : `Average thermal comfort index ${warmthScore}/100 across ${warmthEligible} elder/warmth-seeking guests.`,
    },
    {
      key: 'harmony',
      weight: weights.harmony,
      score: harmonyScore,
      summary:
        keepCloseTotalPairs === 0
          ? `${keepApartSatisfied}/${keepApartTotalPairs} keep-apart pairs separated.`
          : `${keepCloseSatisfied}/${keepCloseTotalPairs} non-contradictory keep-close pairs seated together; ${keepApartSatisfied}/${keepApartTotalPairs} keep-apart pairs separated.`,
    },
    {
      key: 'accessibility',
      weight: weights.accessibility,
      score: accessibilityScore,
      summary:
        wheelchairGuests.length === 0
          ? 'No wheelchair users in guest roster.'
          : `${accessibleSatisfied}/${wheelchairGuests.length} wheelchair users seated at accessible tables.`,
    },
    {
      key: 'togetherness',
      weight: weights.togetherness,
      score: togethernessScore,
      summary:
        multiMemberFamilies === 0
          ? 'No multi-member families in guest roster.'
          : `Family cohesion score ${togethernessScore}/100 across ${multiMemberFamilies} multi-member families.`,
    },
    {
      key: 'warmFairness',
      weight: weights.warmFairness,
      score: warmFairnessScore,
      summary: fairnessDetail.interpretation,
    },
  ];

  // Plain-language summary explanations
  const explanations: string[] = [];
  if (violations.length === 0) {
    explanations.push(
      `All hard constraints satisfied across ${guests.length} guests and ${tables.length} tables.`,
    );
  } else {
    explanations.push(
      `Plan invalid: ${violations.length} hard constraint violation${violations.length === 1 ? '' : 's'} detected.`,
    );
  }
  if (keepApartTotalPairs > 0) {
    explanations.push(
      `${keepApartSatisfied}/${keepApartTotalPairs} keep-apart pairs are seated at separate tables.`,
    );
  }
  if (keepCloseTotalPairs > 0) {
    explanations.push(
      `${keepCloseSatisfied}/${keepCloseTotalPairs} keep-close pairs share a table.`,
    );
  }
  if (wheelchairGuests.length > 0) {
    explanations.push(
      `${accessibleSatisfied}/${wheelchairGuests.length} wheelchair guests are placed at accessible tables.`,
    );
  }
  if (warmthEligible > 0) {
    explanations.push(
      `Elder and warmth comfort index is ${warmthScore}/100 (warm-table fairness J = ${fairnessDetail.jainIndex.toFixed(2)}).`,
    );
  }

  // Per-guest plain-language explanations backed by actual seat & thermal model outputs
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
      if (thermal.suitability === 'unknown') {
        reasons.push('environmental zones not configured');
      } else if (thermal.isWarm) {
        reasons.push(`warm index ${thermal.warmthScore}/100`);
      } else if (!thermal.isInDraught) {
        reasons.push(`sheltered from draught (draught index ${thermal.draughtScore}/100)`);
      } else {
        reasons.push(`draught-exposed (draught index ${thermal.draughtScore}/100)`);
      }
    }
    const enemies = graph.keepApart.get(guest.id);
    if (enemies && enemies.size > 0) {
      reasons.push(`separated from ${enemies.size} keep-apart conflict(s)`);
    }

    guestExplanations[guest.id] = `${guest.name} sits at ${table?.label ?? assignment.tableId} (seat ${assignment.seat}): ${reasons.join(', ')}.`;
  }

  return {
    valid: violations.length === 0,
    status: violations.length === 0 ? 'valid' : 'invalid',
    hardViolationCount: violations.length,
    score,
    rawSoftScore,
    weights,
    subscores: {
      warmth: warmthScore,
      harmony: harmonyScore,
      accessibility: accessibilityScore,
      togetherness: togethernessScore,
      warmFairness: warmFairnessScore,
    },
    softResults,
    fairnessDetail,
    violations,
    unresolvedConditions,
    explanations,
    guestExplanations,
    warmthMap,
  };
}

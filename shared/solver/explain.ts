import type {
  ConflictGraph,
  EvaluationResult,
  Guest,
  GuestId,
  HallZone,
  RepairResult,
  SeatingPlan,
  SeatingTable,
  StructuredExplanation,
  TableId,
  WarmthPolicy,
} from '../domain/types';
import { buildConflictGraph } from './conflictGraph';
import { validateConstraints } from './evaluate';
import {
  isElder,
  needsWheelchair,
  requiresDraughtFreeSeat,
  resolveWarmthPolicy,
} from './policy';

/**
 * Generates an evidence-backed explanation for why a guest sits where they do
 * (or why they are currently unseated), explicitly distinguishing configured
 * assumptions from unavailable physical measurements.
 */
export function explainGuestPlacement(
  guestId: GuestId,
  plan: SeatingPlan,
  evaluation: EvaluationResult,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  precomputedGraph?: ConflictGraph,
): StructuredExplanation {
  const guest = guests.find((g) => g.id === guestId);
  if (!guest) {
    return {
      subject: guestId,
      summary: `Guest "${guestId}" was not found in the active roster.`,
      evidence: [],
      assumptions: [],
      unavailable: ['Guest record unavailable in the current dataset.'],
    };
  }

  const graph =
    precomputedGraph ?? buildConflictGraph(guests, evaluation.warmthMap.policy);
  const seat = plan.seats[guest.id];
  const guestById = new Map(guests.map((g) => [g.id, g]));

  if (!seat) {
    const needsSummary =
      guest.needs.length > 0 ? guest.needs.join(', ') : 'standard seating';
    return {
      subject: guest.name,
      summary: `${guest.name} is currently unseated (requirements: ${needsSummary}).`,
      evidence: [
        `RSVP status: ${guest.rsvp}.`,
        `Family ID: ${guest.familyId}.`,
      ],
      assumptions: [
        `Active warmth policy: eldersAvoidDraught=${String(evaluation.warmthMap.policy.eldersAvoidDraught)}, warmNeedAvoidsDraught=${String(evaluation.warmthMap.policy.warmNeedAvoidsDraught)}.`,
      ],
      unavailable: ['No seat assignment exists in this plan version.'],
    };
  }

  const table = tables.find((t) => t.id === seat.tableId);
  const thermal = evaluation.warmthMap.tables[seat.tableId];
  const evidence: string[] = [];
  const assumptions: string[] = [];
  const unavailable: string[] = [];

  evidence.push(
    `Assigned to ${table?.label ?? seat.tableId}, seat #${seat.seat} of ${table?.capacity ?? '?'}.`,
  );

  if (needsWheelchair(guest)) {
    evidence.push(
      table?.accessible
        ? `${table.label ?? table.id} is marked wheelchair-accessible in the venue configuration.`
        : `VIOLATION: ${table?.label ?? seat.tableId} is NOT marked wheelchair-accessible.`,
    );
  }

  if (thermal) {
    if (thermal.dataCompleteness === 'no_environment') {
      unavailable.push(
        'No heaters or draught zones are configured for this venue; thermal comfort cannot be computed.',
      );
    } else {
      evidence.push(
        `Model thermal profile at ${evaluation.warmthMap.atHour}:00 — warmth index ${thermal.warmthScore}/100, draught index ${thermal.draughtScore}/100 (${thermal.suitability}).`,
      );
      if (thermal.heaterContributions.length > 0) {
        evidence.push(
          `Heater inputs: ${thermal.heaterContributions.map((c) => `${c.zoneId} (+${c.contribution})`).join(', ')}.`,
        );
      }
      if (thermal.draughtContributions.length > 0) {
        evidence.push(
          `Draught inputs: ${thermal.draughtContributions.map((c) => `${c.zoneId} (+${c.contribution})`).join(', ')}.`,
        );
      }
      assumptions.push(evaluation.warmthMap.modelDisclaimer);
      unavailable.push(
        'Physical room temperatures (°C) and measured airflow velocities are not provided by the venue model.',
      );
    }
  } else {
    unavailable.push(
      `Thermal profile for table "${seat.tableId}" is unavailable.`,
    );
  }

  // Keep-apart status
  const apartIds = graph.keepApart.get(guest.id);
  if (apartIds && apartIds.size > 0) {
    const names = [...apartIds].map((id) => {
      const other = guestById.get(id);
      const otherTable = plan.seats[id]?.tableId ?? 'unseated';
      return `${other?.name ?? id} (${otherTable})`;
    });
    evidence.push(`Keep-apart separation: ${names.join(', ')}.`);
  }

  // Family co-location status
  const familyIds = graph.families.get(guest.familyId) ?? [];
  const sameTableFamily = familyIds.filter(
    (id) => id !== guest.id && plan.seats[id]?.tableId === seat.tableId,
  );
  if (familyIds.length > 1) {
    evidence.push(
      `Seated alongside ${sameTableFamily.length} of ${familyIds.length - 1} other family member(s) at this table.`,
    );
  }

  const guestViolations = evaluation.violations.filter((v) =>
    v.guestIds.includes(guest.id),
  );
  for (const v of guestViolations) {
    evidence.push(`Hard violation (${v.code}): ${v.message}`);
  }

  return {
    subject: guest.name,
    summary:
      evaluation.guestExplanations[guest.id] ??
      `${guest.name} is seated at ${table?.label ?? seat.tableId} (seat ${seat.seat}).`,
    evidence,
    assumptions,
    unavailable,
  };
}

/**
 * Generates an evidence-backed explanation for a table's current thermal,
 * occupancy, accessibility, and violation status.
 */
export function explainTableSuitability(
  tableId: TableId,
  plan: SeatingPlan,
  evaluation: EvaluationResult,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
): StructuredExplanation {
  const table = tables.find((t) => t.id === tableId);
  if (!table) {
    return {
      subject: tableId,
      summary: `Table "${tableId}" does not exist in the current venue configuration.`,
      evidence: [],
      assumptions: [],
      unavailable: ['Table configuration unavailable.'],
    };
  }

  const thermal = evaluation.warmthMap.tables[table.id];
  const occupants = guests.filter((g) => plan.seats[g.id]?.tableId === table.id);
  const violations = evaluation.violations.filter((v) => v.tableId === table.id);

  const evidence: string[] = [
    `Occupancy: ${occupants.length}/${table.capacity} seats (${table.capacity - occupants.length} open).`,
    table.accessible
      ? 'Accessibility: marked wheelchair-accessible in venue configuration.'
      : 'Accessibility: standard table (not marked wheelchair-accessible).',
  ];
  const assumptions: string[] = [];
  const unavailable: string[] = [];

  if (thermal) {
    if (thermal.dataCompleteness === 'no_environment') {
      unavailable.push(
        'No heater or draught zones configured; warmth suitability is unknown.',
      );
    } else {
      evidence.push(thermal.modelNote);
      if (thermal.heaterContributions.length > 0) {
        evidence.push(
          `Active heaters contributing at ${evaluation.warmthMap.atHour}:00: ${thermal.heaterContributions.map((c) => `${c.zoneId} (${Math.round(c.activeStrength * 100)}% strength, +${c.contribution})`).join(', ')}.`,
        );
      } else {
        evidence.push(
          `No configured heater radius covers ${table.label ?? table.id} at ${evaluation.warmthMap.atHour}:00.`,
        );
      }
      if (thermal.draughtContributions.length > 0) {
        evidence.push(
          `Active draught zones affecting table: ${thermal.draughtContributions.map((c) => `${c.zoneId} (${Math.round(c.activeStrength * 100)}% strength, +${c.contribution})`).join(', ')}.`,
        );
      }
      assumptions.push(evaluation.warmthMap.modelDisclaimer);
      unavailable.push(
        'Physical air temperature (°C) and real-time wind velocity are not measured by the model.',
      );
    }
  } else {
    unavailable.push('Thermal profile unavailable for this table.');
  }

  if (violations.length > 0) {
    for (const v of violations) {
      evidence.push(`Violation (${v.code}): ${v.message}`);
    }
  } else {
    evidence.push('Zero hard constraint violations at this table.');
  }

  return {
    subject: table.label ?? table.id,
    summary: `${table.label ?? table.id} (${occupants.length}/${table.capacity} occupied, ${thermal?.suitability ?? 'unknown'} thermal suitability, ${table.accessible ? 'accessible' : 'standard'}).`,
    evidence,
    assumptions,
    unavailable,
  };
}

/**
 * Explains why placing `guestId` at `tableId` would succeed or be rejected
 * based strictly on `validateConstraints`.
 */
export function explainRejection(
  guestId: GuestId,
  tableId: TableId,
  plan: SeatingPlan,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
  partialPolicy?: Partial<WarmthPolicy>,
): StructuredExplanation {
  const policy = resolveWarmthPolicy(partialPolicy);
  const guest = guests.find((g) => g.id === guestId);
  const table = tables.find((t) => t.id === tableId);

  if (!guest || !table) {
    return {
      subject: `${guestId} -> ${tableId}`,
      summary: 'Cannot evaluate placement: guest or table does not exist.',
      evidence: [],
      assumptions: [],
      unavailable: ['Missing guest or table record.'],
    };
  }

  const occupiedSeats = new Set<number>();
  for (const [gid, s] of Object.entries(plan.seats)) {
    if (gid !== guest.id && s.tableId === table.id) {
      occupiedSeats.add(s.seat);
    }
  }
  let freeSeat: number | null = null;
  for (let s = 1; s <= table.capacity; s += 1) {
    if (!occupiedSeats.has(s)) {
      freeSeat = s;
      break;
    }
  }

  if (freeSeat === null) {
    return {
      subject: `${guest.name} -> ${table.label ?? table.id}`,
      summary: `${table.label ?? table.id} is rejected because all ${table.capacity} seats are occupied.`,
      evidence: [
        `Occupied seats at ${table.label ?? table.id}: ${occupiedSeats.size}/${table.capacity}.`,
      ],
      assumptions: [],
      unavailable: [],
    };
  }

  const candidatePlan: SeatingPlan = {
    ...plan,
    seats: {
      ...plan.seats,
      [guest.id]: { tableId: table.id, seat: freeSeat },
    },
  };
  const seatedGuests = guests.filter((g) => Boolean(candidatePlan.seats[g.id]));
  const violations = validateConstraints(
    candidatePlan,
    seatedGuests,
    tables,
    zones,
    atHour,
    undefined,
    policy,
  ).filter((v) => v.guestIds.includes(guest.id) || v.tableId === table.id);

  if (violations.length === 0) {
    return {
      subject: `${guest.name} -> ${table.label ?? table.id}`,
      summary: `Placement is valid: ${guest.name} can take seat #${freeSeat} at ${table.label ?? table.id}.`,
      evidence: [
        `Zero hard constraint violations detected for ${guest.name} at ${table.label ?? table.id}.`,
      ],
      assumptions: [
        `Evaluated at ${atHour}:00 with eldersAvoidDraught=${String(policy.eldersAvoidDraught)}.`,
      ],
      unavailable: [],
    };
  }

  return {
    subject: `${guest.name} -> ${table.label ?? table.id}`,
    summary: `Placement rejected: ${violations.map((v) => v.message).join(' ')}`,
    evidence: violations.flatMap((v) => v.evidence ?? [v.message]),
    assumptions: [
      `Evaluated under active warmth policy (draught threshold ${policy.draughtThreshold}/100 at ${atHour}:00).`,
    ],
    unavailable: [],
  };
}

/**
 * Explains why a family is seated together or split across multiple tables.
 */
export function explainFamilySplit(
  familyId: string,
  plan: SeatingPlan,
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  partialPolicy?: Partial<WarmthPolicy>,
): StructuredExplanation {
  const policy = resolveWarmthPolicy(partialPolicy);
  const members = guests.filter((g) => g.familyId === familyId);
  if (members.length === 0) {
    return {
      subject: familyId,
      summary: `No guests found for family "${familyId}".`,
      evidence: [],
      assumptions: [],
      unavailable: ['Family not present in roster.'],
    };
  }

  const tableCounts = new Map<TableId, Guest[]>();
  const unseated: Guest[] = [];
  for (const m of members) {
    const seat = plan.seats[m.id];
    if (!seat) {
      unseated.push(m);
      continue;
    }
    const list = tableCounts.get(seat.tableId) ?? [];
    list.push(m);
    tableCounts.set(seat.tableId, list);
  }

  const maxCap = Math.max(1, ...tables.map((t) => t.capacity));
  const minTablesNeeded = Math.ceil(members.length / maxCap);
  const distinctTables = [...tableCounts.keys()].sort();
  const evidence: string[] = [
    `Family "${familyId}" has ${members.length} member(s); seated across ${distinctTables.length} table(s): ${distinctTables.map((tid) => `${tid} (${tableCounts.get(tid)?.length ?? 0})`).join(', ') || 'none'}.`,
  ];

  if (unseated.length > 0) {
    evidence.push(
      `Unseated family member(s): ${unseated.map((g) => g.name).join(', ')}.`,
    );
  }
  if (members.length > maxCap) {
    evidence.push(
      `Family size (${members.length}) exceeds maximum single-table capacity (${maxCap}), requiring at least ${minTablesNeeded} table(s).`,
    );
  }

  const hasWheelchair = members.some(needsWheelchair);
  const hasElder = members.some((m) => isElder(m) || requiresDraughtFreeSeat(m, policy));
  if (hasWheelchair) {
    evidence.push(
      'Contains wheelchair-user member(s) who must sit at accessible tables.',
    );
  }
  if (hasElder) {
    evidence.push(
      'Contains elder/mandatory-warmth member(s) restricted to draught-free tables.',
    );
  }

  const summary =
    distinctTables.length <= minTablesNeeded && unseated.length === 0
      ? `Family "${familyId}" is consolidated into the minimum possible ${distinctTables.length} table(s).`
      : `Family "${familyId}" spans ${distinctTables.length} table(s) (minimum capacity bound: ${minTablesNeeded}) due to table capacity, accessibility, warmth, or conflict constraints.`;

  return {
    subject: familyId,
    summary,
    evidence,
    assumptions: [],
    unavailable: [],
  };
}

/**
 * Generates an evidence-backed summary for a Late RSVP repair result.
 */
export function explainRepairResult(result: RepairResult): StructuredExplanation {
  if (!result.feasible || !result.bestOption) {
    return {
      subject: `Late RSVP repair (base v${result.originalVersion})`,
      summary: `Repair could not produce a valid seating plan (${result.status}); original plan v${result.originalVersion} preserved unchanged.`,
      evidence: [...result.feasibility.diagnostics],
      assumptions: [],
      unavailable:
        result.status === 'search_budget_exhausted'
          ? ['Bounded local repair strategies did not find a valid arrangement within the search budget; global infeasibility was not proven.']
          : [],
    };
  }

  const best = result.bestOption;
  const guaranteeNote =
    best.optimalityGuarantee === 'proven_zero_move_minimum'
      ? 'Zero existing guests were moved, which is a proven global minimum (0 moves).'
      : 'Selected best candidate found across bounded direct-insertion, minimal-swap, and local-reshuffle strategies (not a proof of global optimality).';

  return {
    subject: `Late RSVP repair v${best.originalVersion} -> v${best.newVersion}`,
    summary: `Seated ${best.newGuestAssignments.length} arriving guest(s) by moving ${best.existingMovedCount} existing guest(s) via "${best.label}" (${best.strategy}).`,
    evidence: [
      `Generated ${result.options.length} distinct valid repair option(s).`,
      `Hard violations after repair: ${best.evaluation.hardViolationCount}.`,
      `Score change: ${best.scoreDelta >= 0 ? `+${best.scoreDelta}` : best.scoreDelta} (warmth impact: ${best.warmthImpact >= 0 ? `+${best.warmthImpact}` : best.warmthImpact}).`,
      guaranteeNote,
    ],
    assumptions: [best.evaluation.warmthMap.modelDisclaimer],
    unavailable: [],
  };
}

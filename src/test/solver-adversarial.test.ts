import { describe, expect, it } from 'vitest';
import type {
  CandidatePlanResult,
  Guest,
  GuestNeed,
  HallZone,
  SeatingPlan,
  SeatingTable,
} from '../../shared/domain/types';
import {
  buildConflictGraph,
  checkFeasibility,
  computeJainFairness,
  computeWarmthMap,
  createPrng,
  explainFamilySplit,
  explainGuestPlacement,
  explainRejection,
  explainRepairResult,
  explainTableSuitability,
  rankCandidates,
  repairLateRsvp,
  solveMultiSeed,
  solveSeating,
  validateConstraints,
  validateSolverInputs,
} from '../../shared/solver';

function makeGuest(
  id: string,
  overrides: Partial<Guest> = {},
): Guest {
  return {
    id,
    name: overrides.name ?? `Guest ${id}`,
    familyId: overrides.familyId ?? `fam-${id}`,
    needs: overrides.needs ?? [],
    rsvp: overrides.rsvp ?? 'confirmed',
    keepApart: overrides.keepApart ?? [],
    keepClose: overrides.keepClose ?? [],
    age: overrides.age,
    preferences: overrides.preferences,
  };
}

function makeTable(
  id: string,
  overrides: Partial<SeatingTable> = {},
): SeatingTable {
  return {
    id,
    label: overrides.label ?? `Table ${id}`,
    x: overrides.x ?? 300,
    y: overrides.y ?? 300,
    capacity: overrides.capacity ?? 4,
    accessible: overrides.accessible ?? false,
  };
}

const STANDARD_ZONES: readonly HallZone[] = [
  {
    id: 'heater-main',
    kind: 'heater',
    point: { x: 300, y: 300 },
    radius: 250,
    strength: 1.0,
    schedule: [
      { fromHour: 19, toHour: 21, strength: 1.0 },
      { fromHour: 21, toHour: 24, strength: 0.7 },
    ],
  },
  {
    id: 'draught-door',
    kind: 'draught',
    polygon: [
      { x: 0, y: 700 },
      { x: 400, y: 700 },
      { x: 400, y: 1000 },
      { x: 0, y: 1000 },
    ],
    strength: 0.9,
    schedule: [
      { fromHour: 19, toHour: 21, strength: 1.0 },
      { fromHour: 21, toHour: 24, strength: 0.6 },
    ],
  },
  {
    id: 'aisle-main',
    kind: 'aisle',
    polygon: [
      { x: 680, y: 185 },
      { x: 920, y: 185 },
      { x: 920, y: 945 },
      { x: 680, y: 945 },
    ],
    strength: 1.0,
  },
];

describe('Stage 3 Adversarial Tests: Capacity & Input Boundaries', () => {
  it('handles 0 guests, 1 guest, exact full capacity, overflow, and uneven table capacities', () => {
    const unevenTables: SeatingTable[] = [
      makeTable('T1', { capacity: 3, x: 300, y: 300, accessible: true }),
      makeTable('T2', { capacity: 7, x: 500, y: 300, accessible: false }),
      makeTable('T3', { capacity: 5, x: 300, y: 500, accessible: false }),
    ];

    // 0 guests
    const zero = solveSeating([], unevenTables, STANDARD_ZONES, 1);
    expect(zero.feasible).toBe(true);
    expect(zero.plan?.seats).toEqual({});
    expect(zero.evaluation?.valid).toBe(true);

    // 1 guest
    const one = solveSeating([makeGuest('g1')], unevenTables, STANDARD_ZONES, 1);
    expect(one.feasible).toBe(true);
    expect(Object.keys(one.plan?.seats ?? {})).toHaveLength(1);
    expect(one.evaluation?.valid).toBe(true);

    // Exact full capacity (3 + 7 + 5 = 15)
    const exactGuests = Array.from({ length: 15 }, (_, i) =>
      makeGuest(`g-${i + 1}`, { familyId: `fam-${Math.floor(i / 3)}` }),
    );
    const exact = solveSeating(exactGuests, unevenTables, STANDARD_ZONES, 7);
    expect(exact.feasible).toBe(true);
    expect(exact.evaluation?.valid).toBe(true);
    expect(Object.keys(exact.plan?.seats ?? {})).toHaveLength(15);

    // Overflow (16 guests > 15 seats -> proven_infeasible with exact shortage)
    const overflowGuests = [...exactGuests, makeGuest('g-16')];
    const overflow = solveSeating(overflowGuests, unevenTables, STANDARD_ZONES, 7);
    expect(overflow.feasible).toBe(false);
    expect(overflow.status).toBe('proven_infeasible');
    expect(overflow.feasibility.shortages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          constraint: 'TOTAL_CAPACITY',
          required: 16,
          available: 15,
          shortage: 1,
        }),
      ]),
    );
  });

  it('rejects malformed inputs at system boundaries (duplicate IDs, bad capacity, NaN coords, bad hour)', () => {
    const badGuests = [makeGuest('dup'), makeGuest('dup')];
    const badTables = [
      makeTable('T1', { capacity: 0 }),
      makeTable('T1', { x: Number.NaN }),
    ];
    const validation = validateSolverInputs(badGuests, badTables, STANDARD_ZONES, 29);
    expect(validation.valid).toBe(false);
    const codes = new Set(validation.errors.map((e) => e.code));
    expect(codes.has('DUPLICATE_GUEST_ID')).toBe(true);
    expect(codes.has('DUPLICATE_TABLE_ID')).toBe(true);
    expect(codes.has('INVALID_CAPACITY')).toBe(true);
    expect(codes.has('INVALID_COORDINATE')).toBe(true);
    expect(codes.has('INVALID_HOUR')).toBe(true);

    const solved = solveSeating(badGuests, badTables, STANDARD_ZONES, 1, 29);
    expect(solved.feasible).toBe(false);
    expect(solved.status).toBe('structural_conflict');
  });
});

describe('Stage 3 Adversarial Tests: Relationships & Conflict Graph', () => {
  it('detects contradictions, dangling references, self-references, and K4 keep-apart clique infeasibility', () => {
    const cliqueGuests: Guest[] = [
      makeGuest('a', {
        keepApart: ['b', 'c', 'd', 'a', 'ghost-id'],
        keepClose: ['b'], // Contradicts keepApart with 'b'!
      }),
      makeGuest('b', { keepApart: ['c', 'd'], keepClose: ['a'] }),
      makeGuest('c', { keepApart: ['d'] }),
      makeGuest('d', { keepApart: [] }),
    ];

    const graph = buildConflictGraph(cliqueGuests);
    expect(graph.keepApartEdges).toHaveLength(6); // K4 has 6 undirected edges
    expect(graph.contradictions).toEqual([{ a: 'a', b: 'b' }]);
    expect(graph.danglingReferences).toHaveLength(1);
    expect(graph.danglingReferences[0]?.targetGuestId).toBe('ghost-id');
    expect(graph.maxKeepApartCliqueLowerBound).toBe(4);
    expect(graph.maxKeepApartCliqueGuests).toEqual(['a', 'b', 'c', 'd']);

    // On only 3 tables, K4 is mathematically proven infeasible!
    const threeTables = [
      makeTable('T1', { capacity: 4 }),
      makeTable('T2', { capacity: 4 }),
      makeTable('T3', { capacity: 4 }),
    ];
    const feas3 = checkFeasibility(cliqueGuests, threeTables, STANDARD_ZONES, 20);
    expect(feas3.feasible).toBe(false);
    expect(feas3.status).toBe('proven_infeasible');
    expect(
      feas3.shortages.some(
        (s) => s.constraint === 'KEEP_APART_TABLES' && s.required === 4 && s.available === 3,
      ),
    ).toBe(true);

    // On 4 tables, K4 succeeds and hard keepApart overrides contradictory keepClose
    const fourTables = [...threeTables, makeTable('T4', { capacity: 4 })];
    const solved4 = solveSeating(cliqueGuests, fourTables, STANDARD_ZONES, 12, 20);
    expect(solved4.feasible).toBe(true);
    expect(solved4.evaluation?.valid).toBe(true);
    expect(
      solved4.evaluation?.unresolvedConditions.some(
        (u) => u.code === 'CONTRADICTORY_RELATIONSHIP',
      ),
    ).toBe(true);
    expect(
      solved4.evaluation?.unresolvedConditions.some(
        (u) => u.code === 'DANGLING_REFERENCE',
      ),
    ).toBe(true);
  });
});

describe('Stage 3 Adversarial Tests: Environmental Intelligence & Warmth Policies', () => {
  it('handles 0 heaters (no_environment), 1 heater, overlapping heaters, and time-dependent schedules', () => {
    const t1 = makeTable('T1', { x: 300, y: 300 });
    const tDoor = makeTable('T-door', { x: 200, y: 850 });

    // No environment configured -> explicit incomplete_information, suitability = unknown
    const emptyMap = computeWarmthMap([t1], [], 20);
    expect(emptyMap.dataCompleteness).toBe('no_environment');
    expect(emptyMap.tables['T1']?.suitability).toBe('unknown');

    const elderOnly = [makeGuest('e1', { needs: ['elder'] })];
    const feasNoEnv = checkFeasibility(elderOnly, [t1], [], 20);
    expect(feasNoEnv.status).toBe('incomplete_information');

    // Overlapping heaters stack deterministically up to 100
    const twoHeaters: HallZone[] = [
      { id: 'h1', kind: 'heater', point: { x: 260, y: 300 }, radius: 200, strength: 0.8 },
      { id: 'h2', kind: 'heater', point: { x: 340, y: 300 }, radius: 200, strength: 0.8 },
    ];
    const overlapMap = computeWarmthMap([t1], twoHeaters, 20);
    expect(overlapMap.tables['T1']?.heaterContributions).toHaveLength(2);
    expect(overlapMap.tables['T1']?.warmthScore).toBeGreaterThan(80);
    expect(overlapMap.tables['T1']?.warmthScore).toBeLessThanOrEqual(100);

    // Schedule shifts warmth/draught between 7 PM (19) and 10 PM (22)
    const map19 = computeWarmthMap([t1, tDoor], STANDARD_ZONES, 19);
    const map22 = computeWarmthMap([t1, tDoor], STANDARD_ZONES, 22);
    expect(map19.tables['T1']?.warmthScore).toBeGreaterThan(
      map22.tables['T1']?.warmthScore ?? 0,
    );
    expect(map19.tables['T-door']?.draughtScore).toBeGreaterThan(
      map22.tables['T-door']?.draughtScore ?? 0,
    );
  });

  it('respects configurable WarmthPolicy rather than hardcoding elder warmth rules', () => {
    const draughtOnlyTable = [makeTable('T-door', { x: 200, y: 850, capacity: 4 })];
    const elderGuest = [makeGuest('dadi', { needs: ['elder'] })];
    const warmGuest = [makeGuest('cold-aunty', { needs: ['warm'] })];

    // Default policy: elder avoids draught, plain 'warm' need is soft
    expect(
      checkFeasibility(elderGuest, draughtOnlyTable, STANDARD_ZONES, 20).feasible,
    ).toBe(false);
    expect(
      checkFeasibility(warmGuest, draughtOnlyTable, STANDARD_ZONES, 20).feasible,
    ).toBe(true);

    // Custom policy: eldersAvoidDraught=false, warmNeedAvoidsDraught=true
    const customPolicy = {
      eldersAvoidDraught: false,
      warmNeedAvoidsDraught: true,
    };
    expect(
      checkFeasibility(elderGuest, draughtOnlyTable, STANDARD_ZONES, 20, undefined, customPolicy).feasible,
    ).toBe(true);
    expect(
      checkFeasibility(warmGuest, draughtOnlyTable, STANDARD_ZONES, 20, undefined, customPolicy).feasible,
    ).toBe(false);
  });

  it('audits Jain fairness edge cases safely (0 families, 1 family, 0 warm seats, uneven spread)', () => {
    expect(computeJainFairness([], 0, 0).jainIndex).toBe(1);
    expect(computeJainFairness([0.5], 2, 10).jainIndex).toBe(1);
    expect(computeJainFairness([0, 0, 0], 0, 0).score).toBe(100);
    expect(computeJainFairness([0, 0, 0], 0, 20).score).toBe(0);
    // 1 of 4 families holds all warm seats -> J = 1/4 = 0.25 -> score 25
    const monopoly = computeJainFairness([1, 0, 0, 0], 4, 4);
    expect(monopoly.jainIndex).toBeCloseTo(0.25, 2);
    expect(monopoly.score).toBe(25);
    // Equal split across 4 families -> J = 1.0 -> score 100
    const equal = computeJainFairness([0.5, 0.5, 0.5, 0.5], 8, 8);
    expect(equal.jainIndex).toBe(1);
    expect(equal.score).toBe(100);
  });
});

describe('Stage 3 Adversarial Tests: Accessibility & Aisle Clearance', () => {
  it('detects aisle obstruction strictly inside aisle polygon while allowing aisle-border tables', () => {
    const borderTable = makeTable('T-border', { x: 680, y: 300, accessible: true });
    const blockedTable = makeTable('T-blocked', { x: 800, y: 500, accessible: true });
    const guest = [makeGuest('f1', { needs: ['wheelchair'] })];

    // Bordering x=680 is valid
    const ok = checkFeasibility(guest, [borderTable], STANDARD_ZONES, 20);
    expect(ok.feasible).toBe(true);

    // Strictly inside x=680..920 triggers AISLE_OBSTRUCTION structural_conflict
    const obstructed = checkFeasibility(guest, [blockedTable], STANDARD_ZONES, 20);
    expect(obstructed.feasible).toBe(false);
    expect(obstructed.status).toBe('structural_conflict');
    expect(
      obstructed.shortages.some((s) => s.constraint === 'AISLE_CLEARANCE'),
    ).toBe(true);

    const plan: SeatingPlan = { version: 1, seats: { f1: { tableId: 'T-blocked', seat: 1 } } };
    const violations = validateConstraints(plan, guest, [blockedTable], STANDARD_ZONES, 20);
    expect(violations.some((v) => v.code === 'AISLE_OBSTRUCTION')).toBe(true);
  });

  it('detects zero accessible tables and insufficient accessible capacity', () => {
    const stdTables = [makeTable('T1', { accessible: false, capacity: 4 })];
    const wcGuests = [makeGuest('w1', { needs: ['wheelchair'] })];
    const res = checkFeasibility(wcGuests, stdTables, STANDARD_ZONES, 20);
    expect(res.feasible).toBe(false);
    expect(res.status).toBe('proven_infeasible');
    expect(res.shortages[0]?.constraint).toBe('ACCESSIBLE_CAPACITY');
  });
});

describe('Stage 3 Adversarial Tests: Distinct Late RSVP Repair Strategies & Safety', () => {
  it('uses direct_insertion (0 moves, proven minimum) when open compatible seats exist', () => {
    const tables = [
      makeTable('T1', { capacity: 4, x: 300, y: 300, accessible: true }),
      makeTable('T2', { capacity: 4, x: 500, y: 300, accessible: false }),
    ];
    const existing = [
      makeGuest('g1', { familyId: 'f1' }),
      makeGuest('g2', { familyId: 'f1' }),
      makeGuest('g3', { familyId: 'f2' }),
    ];
    const basePlan: SeatingPlan = {
      version: 1,
      seats: {
        g1: { tableId: 'T1', seat: 1 },
        g2: { tableId: 'T1', seat: 2 },
        g3: { tableId: 'T2', seat: 1 },
      },
    };
    const late = [makeGuest('late-1', { familyId: 'f2', rsvp: 'late' })];

    const repair = repairLateRsvp(basePlan, { addGuests: late }, existing, tables, STANDARD_ZONES, 42, 20);
    expect(repair.feasible).toBe(true);
    expect(repair.bestOption?.strategy).toBe('direct_insertion');
    expect(repair.bestOption?.existingMovedCount).toBe(0);
    expect(repair.bestOption?.optimalityGuarantee).toBe('proven_zero_move_minimum');
    expect(repair.bestOption?.originalVersion).toBe(1);
    expect(repair.bestOption?.newVersion).toBe(2);
    expect(repair.bestOption?.newGuestAssignments).toHaveLength(1);
    expect(repair.bestOption?.existingGuestsMoved).toHaveLength(0);
  });

  it('uses minimal_swap (1-guest relocation) when accessible table is full of flexible guests', () => {
    const tables = [
      makeTable('T-acc', { capacity: 2, x: 680, y: 300, accessible: true }),
      makeTable('T-std', { capacity: 2, x: 300, y: 300, accessible: false }),
    ];
    const existing = [
      makeGuest('flex-1', { familyId: 'f1' }),
      makeGuest('flex-2', { familyId: 'f1' }),
      makeGuest('flex-3', { familyId: 'f2' }),
    ];
    // T-acc is FULL with flexible guests; T-std has 1 open seat!
    const basePlan: SeatingPlan = {
      version: 3,
      seats: {
        'flex-1': { tableId: 'T-acc', seat: 1 },
        'flex-2': { tableId: 'T-acc', seat: 2 },
        'flex-3': { tableId: 'T-std', seat: 1 },
      },
    };
    const lateWheelchair = [
      makeGuest('late-wc', { needs: ['wheelchair'], rsvp: 'late' }),
    ];

    const repair = repairLateRsvp(
      basePlan,
      { addGuests: lateWheelchair },
      existing,
      tables,
      STANDARD_ZONES,
      99,
      20,
    );
    expect(repair.feasible).toBe(true);
    // Direct insertion cannot succeed because T-acc is full; minimal_swap moves exactly 1 guest!
    expect(repair.options.some((o) => o.strategy === 'direct_insertion')).toBe(false);
    expect(repair.bestOption?.strategy).toBe('minimal_swap');
    expect(repair.bestOption?.existingMovedCount).toBe(1);
    expect(repair.bestOption?.plan.seats['late-wc']?.tableId).toBe('T-acc');
    expect(repair.bestOption?.evaluation.valid).toBe(true);
  });

  it('produces distinct local_reshuffle option that consolidates arriving family together', () => {
    const tables = [
      makeTable('T1', { capacity: 4, x: 300, y: 300 }),
      makeTable('T2', { capacity: 4, x: 450, y: 300 }),
      makeTable('T3', { capacity: 4, x: 600, y: 300 }),
      makeTable('T4', { capacity: 4, x: 1000, y: 300 }),
    ];
    // Each table has 2 or 3 guests: 1 open seat at T1, 1 at T2, 1 at T3 -> direct_insertion splits a 3-person late family across 3 tables,
    // whereas local_reshuffle consolidates all 3 arriving family members at ONE table!
    const existing = [
      makeGuest('a1', { familyId: 'fa' }),
      makeGuest('a2', { familyId: 'fa' }),
      makeGuest('a3', { familyId: 'fb' }),
      makeGuest('b1', { familyId: 'fc' }),
      makeGuest('b2', { familyId: 'fc' }),
      makeGuest('b3', { familyId: 'fd' }),
      makeGuest('c1', { familyId: 'fe' }),
      makeGuest('c2', { familyId: 'fe' }),
      makeGuest('c3', { familyId: 'ff' }),
      makeGuest('d1', { familyId: 'fg' }),
    ];
    const basePlan: SeatingPlan = {
      version: 1,
      seats: {
        a1: { tableId: 'T1', seat: 1 },
        a2: { tableId: 'T1', seat: 2 },
        a3: { tableId: 'T1', seat: 3 },
        b1: { tableId: 'T2', seat: 1 },
        b2: { tableId: 'T2', seat: 2 },
        b3: { tableId: 'T2', seat: 3 },
        c1: { tableId: 'T3', seat: 1 },
        c2: { tableId: 'T3', seat: 2 },
        c3: { tableId: 'T3', seat: 3 },
        d1: { tableId: 'T4', seat: 1 },
      },
    };
    const lateFamily = [
      makeGuest('s1', { familyId: 'fam-sharma', rsvp: 'late', needs: ['warm'] }),
      makeGuest('s2', { familyId: 'fam-sharma', rsvp: 'late', needs: ['warm'] }),
      makeGuest('s3', { familyId: 'fam-sharma', rsvp: 'late' }),
    ];

    const repair = repairLateRsvp(
      basePlan,
      { addGuests: lateFamily },
      existing,
      tables,
      STANDARD_ZONES,
      2026,
      20,
    );
    expect(repair.feasible).toBe(true);
    const strategies = repair.options.map((o) => o.strategy);
    expect(strategies).toContain('direct_insertion');
    expect(strategies).toContain('local_reshuffle');

    const reshuffle = repair.options.find((o) => o.strategy === 'local_reshuffle');
    expect(reshuffle).toBeDefined();
    if (reshuffle) {
      const sharmasTables = new Set(
        lateFamily.map((g) => reshuffle.plan.seats[g.id]?.tableId),
      );
      expect(sharmasTables.size).toBe(1); // Consolidated together!
    }
  });

  it('preserves original plan unchanged when repair fails and handles existing infeasible base plans', () => {
    const tables = [makeTable('T1', { capacity: 2, x: 300, y: 300 })];
    const existing = [makeGuest('g1'), makeGuest('g2')];
    const basePlan: SeatingPlan = {
      version: 5,
      seats: {
        g1: { tableId: 'T1', seat: 1 },
        g2: { tableId: 'T1', seat: 2 },
      },
    };
    const snapshot = JSON.stringify(basePlan);

    const failed = repairLateRsvp(
      basePlan,
      { addGuests: [makeGuest('overflow', { rsvp: 'late' })] },
      existing,
      tables,
      STANDARD_ZONES,
      1,
      20,
    );
    expect(failed.feasible).toBe(false);
    expect(failed.bestOption).toBeNull();
    expect(JSON.stringify(basePlan)).toBe(snapshot);

    // Existing infeasible base plan (keep-apart pair sharing a table) repaired via bounded fallback
    const twoTables = [
      makeTable('T1', { capacity: 3, x: 300, y: 300 }),
      makeTable('T2', { capacity: 3, x: 500, y: 300 }),
    ];
    const feudingExisting = [
      makeGuest('u1', { keepApart: ['u2'] }),
      makeGuest('u2', { keepApart: ['u1'] }),
    ];
    const brokenBase: SeatingPlan = {
      version: 2,
      seats: {
        u1: { tableId: 'T1', seat: 1 },
        u2: { tableId: 'T1', seat: 2 }, // Existing KEEP_APART violation!
      },
    };
    const fixed = repairLateRsvp(
      brokenBase,
      { addGuests: [makeGuest('late-ok', { rsvp: 'late' })] },
      feudingExisting,
      twoTables,
      STANDARD_ZONES,
      7,
      20,
    );
    expect(fixed.feasible).toBe(true);
    expect(fixed.bestOption?.evaluation.valid).toBe(true);
    expect(fixed.bestOption?.rulesRestored).toBeGreaterThanOrEqual(1);
  });
});

describe('Stage 3 Adversarial Tests: Multi-Seed Ranking, Budget Exhaustion, Immutability & Explainability', () => {
  it('ranks candidates deterministically with documented tie-breaking on equal scores', () => {
    const dummyFeas = checkFeasibility([], [], []);
    const makeCand = (seed: number, score: number, warmth: number): CandidatePlanResult => ({
      seed,
      feasible: true,
      status: 'feasible',
      plan: { seats: {}, version: 1, seed },
      evaluation: null,
      hardViolationCount: 0,
      score,
      subscores: {
        warmth,
        harmony: 100,
        accessibility: 100,
        togetherness: 100,
        warmFairness: 100,
      },
      searchStats: {
        restartsUsed: 1,
        maxRestarts: 4,
        iterationsEvaluated: 0,
        maxIterations: 250,
        movesAccepted: 0,
        budgetExhausted: false,
        runtimeMs: 1,
      },
      feasibility: dummyFeas,
    });

    const ranked = rankCandidates([
      makeCand(300, 88, 90),
      makeCand(100, 88, 90), // Same score & warmth -> lower seed wins!
      makeCand(200, 88, 95), // Same score -> higher warmth wins!
      makeCand(400, 92, 80), // Highest overall score wins!
    ]);

    expect(ranked.map((c) => c.seed)).toEqual([400, 200, 100, 300]);
  });

  it('supports independent multi-seed solving and does not mutate returned plans when inputs mutate', () => {
    const tables = [
      makeTable('T1', { capacity: 6, x: 300, y: 300, accessible: true }),
      makeTable('T2', { capacity: 6, x: 500, y: 300 }),
      makeTable('T3', { capacity: 6, x: 200, y: 850 }),
    ];
    const guests: Guest[] = Array.from({ length: 14 }, (_, i) =>
      makeGuest(`g-${i + 1}`, {
        familyId: `fam-${Math.floor(i / 3)}`,
        needs: i === 0 ? ['wheelchair'] : i <= 3 ? ['elder', 'warm'] : [],
        keepApart: i === 1 ? ['g-5'] : [],
      }),
    );

    const multiA = solveMultiSeed(guests, tables, STANDARD_ZONES, [101, 202, 303], 20);
    const multiB = solveMultiSeed(guests, tables, STANDARD_ZONES, [101, 202, 303], 20);
    expect(multiA.feasible).toBe(true);
    expect(multiA.candidates).toHaveLength(3);
    expect(multiA.bestCandidate?.plan).toEqual(multiB.bestCandidate?.plan);

    // Mutate input array after solve -> previously returned plan remains unchanged
    const planSnapshot = JSON.stringify(multiA.bestCandidate?.plan);
    guests.pop();
    expect(JSON.stringify(multiA.bestCandidate?.plan)).toBe(planSnapshot);
  });

  it('generates evidence-backed explanations without fabricating physical temperatures', () => {
    const tables = [
      makeTable('T1', { capacity: 4, x: 300, y: 300, accessible: true }),
      makeTable('T-door', { capacity: 4, x: 200, y: 850, accessible: false }),
    ];
    const guests = [
      makeGuest('dadi', { name: 'Kamla Dadi', familyId: 'f1', needs: ['elder', 'warm'] }),
      makeGuest('farah', { name: 'Farah', familyId: 'f2', needs: ['wheelchair'] }),
    ];
    const solved = solveSeating(guests, tables, STANDARD_ZONES, 7, 20);
    expect(solved.plan).not.toBeNull();
    expect(solved.evaluation).not.toBeNull();
    if (!solved.plan || !solved.evaluation) return;

    const gExp = explainGuestPlacement('dadi', solved.plan, solved.evaluation, guests, tables);
    expect(gExp.evidence.length).toBeGreaterThan(0);
    expect(gExp.unavailable.some((u) => /°C/i.test(u))).toBe(true);

    const tExp = explainTableSuitability('T-door', solved.plan, solved.evaluation, guests, tables);
    expect(tExp.evidence.some((e) => /draught/i.test(e))).toBe(true);

    const rejExp = explainRejection('dadi', 'T-door', solved.plan, guests, tables, STANDARD_ZONES, 20);
    expect(rejExp.summary).toMatch(/rejected/i);

    const famExp = explainFamilySplit('f1', solved.plan, guests, tables);
    expect(famExp.summary).toMatch(/consolidated/i);

    const rep = repairLateRsvp(solved.plan, { addGuests: [makeGuest('late-x', { rsvp: 'late' })] }, guests, tables, STANDARD_ZONES, 7, 20);
    const repExp = explainRepairResult(rep);
    expect(repExp.evidence.length).toBeGreaterThan(0);
  });
});

describe('Stage 3 Property-Based Invariant Tests (25 Seeded Random Instances)', () => {
  it('enforces ALL hard invariants and deterministic reproducibility across 25 generated weddings', () => {
    for (let trial = 1; trial <= 25; trial += 1) {
      const prng = createPrng(9000 + trial * 37);
      const tableCount = 4 + prng.nextInt(12); // 4..15 tables
      const tables: SeatingTable[] = Array.from({ length: tableCount }, (_, i) => ({
        id: `T${i + 1}`,
        label: `Table ${i + 1}`,
        x: i === tableCount - 1 ? 200 : 250 + (i % 4) * 140,
        y: i === tableCount - 1 ? 850 : 280 + Math.floor(i / 4) * 120,
        capacity: 4 + prng.nextInt(7), // uneven capacities 4..10
        accessible: i < Math.max(2, Math.floor(tableCount / 3)),
      }));
      const totalCap = tables.reduce((s, t) => s + t.capacity, 0);
      const guestCount = Math.max(2, Math.floor(totalCap * (0.55 + prng.next() * 0.35)));
      const familyCount = Math.max(2, Math.floor(guestCount / 4));

      const guests: Guest[] = [];
      for (let g = 0; g < guestCount; g += 1) {
        const needs: GuestNeed[] = [];
        const r = prng.next();
        if (r < 0.06) needs.push('wheelchair');
        else if (r < 0.22) needs.push('elder', 'warm');
        else if (r < 0.35) needs.push('warm');

        guests.push({
          id: `g-${g + 1}`,
          name: `Guest ${g + 1}`,
          familyId: `fam-${(g % familyCount) + 1}`,
          needs,
          rsvp: 'confirmed',
          keepApart: [],
          keepClose: [],
        });
      }

      // Add random keep-apart and keep-close edges
      const edgeCount = Math.min(8, Math.floor(guestCount / 5));
      for (let e = 0; e < edgeCount; e += 1) {
        const aIdx = prng.nextInt(guestCount);
        const bIdx = prng.nextInt(guestCount);
        if (aIdx === bIdx) continue;
        const a = guests[aIdx];
        const b = guests[bIdx];
        if (!a || !b) continue;
        if (e % 2 === 0) {
          guests[aIdx] = { ...a, keepApart: [...a.keepApart, b.id] };
        } else {
          guests[aIdx] = { ...a, keepClose: [...a.keepClose, b.id] };
        }
      }

      const seed = 500 + trial;
      const run1 = solveSeating(guests, tables, STANDARD_ZONES, seed, 20);
      const run2 = solveSeating(guests, tables, STANDARD_ZONES, seed, 20);

      // Property 1: Strict determinism
      expect(run1.feasible).toBe(run2.feasible);
      expect(run1.plan).toEqual(run2.plan);

      if (run1.feasible && run1.plan && run1.evaluation) {
        // Property 2: Independent validation MUST confirm 0 hard violations
        const indepViolations = validateConstraints(
          run1.plan,
          guests,
          tables,
          STANDARD_ZONES,
          20,
        );
        expect(indepViolations).toHaveLength(0);

        // Property 3: Exact guest bijection & seat bounds
        expect(Object.keys(run1.plan.seats)).toHaveLength(guests.length);
        const seenSeats = new Set<string>();
        const tableCounts = new Map<string, number>();
        for (const g of guests) {
          const s = run1.plan.seats[g.id];
          expect(s).toBeDefined();
          if (!s) continue;
          const seatKey = `${s.tableId}#${s.seat}`;
          expect(seenSeats.has(seatKey)).toBe(false);
          seenSeats.add(seatKey);
          tableCounts.set(s.tableId, (tableCounts.get(s.tableId) ?? 0) + 1);
        }
        for (const t of tables) {
          expect(tableCounts.get(t.id) ?? 0).toBeLessThanOrEqual(t.capacity);
        }

        // Property 4: Bounded scores & valid Jain fairness index
        expect(run1.evaluation.score).toBeGreaterThanOrEqual(0);
        expect(run1.evaluation.score).toBeLessThanOrEqual(100);
        expect(run1.evaluation.fairnessDetail.jainIndex).toBeGreaterThanOrEqual(0);
        expect(run1.evaluation.fairnessDetail.jainIndex).toBeLessThanOrEqual(1);
      }
    }
  });
});

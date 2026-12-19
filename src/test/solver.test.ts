import { describe, expect, it } from 'vitest';
import type { Guest, HallZone, SeatingPlan, SeatingTable } from '../../shared/domain/types';
import {
  checkFeasibility,
  computeWarmthMap,
  evaluatePlan,
  repairLateRsvp,
  solveSeating,
  validateConstraints,
} from '../../shared/solver';

function makeStandardZones(): HallZone[] {
  return [
    { id: 'heater-nw', kind: 'heater', point: { x: 305, y: 330 }, radius: 260, strength: 1.0 },
    { id: 'heater-ne', kind: 'heater', point: { x: 1095, y: 330 }, radius: 260, strength: 1.0 },
    { id: 'heater-sw', kind: 'heater', point: { x: 305, y: 750 }, radius: 260, strength: 0.9 },
    { id: 'heater-se', kind: 'heater', point: { x: 1095, y: 750 }, radius: 260, strength: 0.9 },
    {
      id: 'door-draught',
      kind: 'draught',
      polygon: [
        { x: 40, y: 960 },
        { x: 40, y: 620 },
        { x: 460, y: 640 },
        { x: 460, y: 960 },
      ],
      strength: 0.9,
      schedule: [
        { fromHour: 19, toHour: 20, strength: 1.0 },
        { fromHour: 20, toHour: 23, strength: 0.7 },
      ],
    },
    {
      id: 'east-open-side',
      kind: 'draught',
      polygon: [
        { x: 1300, y: 180 },
        { x: 1560, y: 180 },
        { x: 1560, y: 920 },
        { x: 1300, y: 920 },
      ],
      strength: 0.8,
    },
  ];
}

function makeStandardTables(count = 40): SeatingTable[] {
  const cols = [230, 380, 530, 680, 920, 1070, 1220, 1370];
  const rows = [260, 400, 540, 680, 820];
  const tables: SeatingTable[] = [];
  let idx = 1;
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < cols.length; c += 1) {
      if (tables.length >= count) break;
      const x = cols[c] ?? 230;
      const y = rows[r] ?? 260;
      // 6 tables bordering the central aisle (cols 3 & 4, rows 0..2) are wheelchair accessible
      const accessible = (c === 3 || c === 4) && r < 3;
      tables.push({
        id: `T${idx}`,
        label: `Table ${idx}`,
        x,
        y,
        capacity: 10,
        accessible,
      });
      idx += 1;
    }
  }
  return tables;
}

describe('Shared deterministic seating solver', () => {
  it('computes warmth and draught zones accurately and respects evening schedules', () => {
    const tables = makeStandardTables(40);
    const zones = makeStandardZones();

    const map7pm = computeWarmthMap(tables, zones, 19);
    const map9pm = computeWarmthMap(tables, zones, 21);

    // Table near NW heater (230, 260) should be warm and not in draught
    expect(map7pm.tables['T1']?.isWarm).toBe(true);
    expect(map7pm.tables['T1']?.isInDraught).toBe(false);

    // Table in bottom-left entrance door draught (230, 820 -> T33) should be in draught
    expect(map7pm.tables['T33']?.isInDraught).toBe(true);
    expect(map7pm.tables['T33']?.draughtScore).toBeGreaterThan(
      map9pm.tables['T33']?.draughtScore ?? 0,
    );

    // Table on east open edge (1370, 260 -> T8) should be in draught
    expect(map7pm.tables['T8']?.isInDraught).toBe(true);
  });

  it('detects every hard constraint violation explicitly', () => {
    const tables: SeatingTable[] = [
      { id: 'T-warm', label: 'Warm Table', x: 305, y: 330, capacity: 2, accessible: false },
      { id: 'T-draught', label: 'Door Table', x: 200, y: 800, capacity: 2, accessible: false },
      { id: 'T-access', label: 'Aisle Table', x: 680, y: 260, capacity: 2, accessible: true },
    ];
    const zones = makeStandardZones();
    const guests: Guest[] = [
      { id: 'dadi', name: 'Kamla Dadi', familyId: 'f1', needs: ['elder'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'farah', name: 'Farah', familyId: 'f2', needs: ['wheelchair'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'balbir', name: 'Balbir Uncle', familyId: 'f3', needs: [], rsvp: 'confirmed', keepApart: ['prakash'], keepClose: [] },
      { id: 'prakash', name: 'Prakash Uncle', familyId: 'f4', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'extra', name: 'Extra Guest', familyId: 'f5', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    ];

    const invalidPlan: SeatingPlan = {
      version: 1,
      seats: {
        dadi: { tableId: 'T-draught', seat: 1 }, // ELDER_DRAUGHT
        farah: { tableId: 'T-warm', seat: 1 }, // WHEELCHAIR_ACCESS
        balbir: { tableId: 'T-warm', seat: 2 }, // KEEP_APART with prakash + TABLE_CAPACITY
        prakash: { tableId: 'T-warm', seat: 2 }, // DUPLICATE_SEAT + KEEP_APART + TABLE_CAPACITY
        // extra unseated -> UNSEATED_GUEST
      },
    };

    const violations = validateConstraints(invalidPlan, guests, tables, zones, 20);
    const codes = new Set(violations.map((v) => v.code));

    expect(codes.has('ELDER_DRAUGHT')).toBe(true);
    expect(codes.has('WHEELCHAIR_ACCESS')).toBe(true);
    expect(codes.has('KEEP_APART')).toBe(true);
    expect(codes.has('TABLE_CAPACITY')).toBe(true);
    expect(codes.has('DUPLICATE_SEAT')).toBe(true);
    expect(codes.has('UNSEATED_GUEST')).toBe(true);
  });

  it('produces identical deterministic plans for the same seed and satisfies all hard constraints', () => {
    const tables = makeStandardTables(16);
    const zones = makeStandardZones();
    const guests: Guest[] = [];

    for (let i = 1; i <= 120; i += 1) {
      const familyNum = Math.ceil(i / 5);
      const needs: Guest['needs'] =
        i <= 8 ? ['wheelchair'] : i <= 28 ? ['elder', 'warm'] : i % 4 === 0 ? ['warm'] : [];
      guests.push({
        id: `g-${i}`,
        name: `Guest ${i}`,
        familyId: `fam-${familyNum}`,
        needs,
        rsvp: 'confirmed',
        keepApart: i === 10 ? ['g-20'] : i === 30 ? ['g-40'] : [],
        keepClose: i === 11 ? ['g-12'] : [],
      });
    }

    const runA = solveSeating(guests, tables, zones, 2026, 20);
    const runB = solveSeating(guests, tables, zones, 2026, 20);

    expect(runA.feasible).toBe(true);
    expect(runA.plan).not.toBeNull();
    expect(runA.evaluation?.valid).toBe(true);
    expect(runA.evaluation?.hardViolationCount).toBe(0);
    expect(runA.plan).toEqual(runB.plan);
    expect(runA.evaluation).toEqual(runB.evaluation);
  });

  it('reports plain-language infeasibility diagnostics when constraints cannot be satisfied', () => {
    const tables: SeatingTable[] = [
      { id: 'T1', label: 'Door Table 1', x: 200, y: 800, capacity: 4, accessible: false },
      { id: 'T2', label: 'Warm Table 2', x: 305, y: 330, capacity: 2, accessible: false },
    ];
    const zones = makeStandardZones();
    const guests: Guest[] = [
      { id: 'e1', name: 'Elder 1', familyId: 'f1', needs: ['elder'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'e2', name: 'Elder 2', familyId: 'f1', needs: ['elder'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'e3', name: 'Elder 3', familyId: 'f2', needs: ['elder'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'w1', name: 'Wheelchair 1', familyId: 'f3', needs: ['wheelchair'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    ];

    const feasibility = checkFeasibility(guests, tables, zones, 20);
    expect(feasibility.feasible).toBe(false);
    expect(feasibility.diagnostics.some((d) => /draught-free seats/i.test(d))).toBe(true);
    expect(feasibility.diagnostics.some((d) => /wheelchair-accessible/i.test(d))).toBe(true);

    const solved = solveSeating(guests, tables, zones, 42, 20);
    expect(solved.feasible).toBe(false);
    expect(solved.plan).toBeNull();
  });

  it('repairs late RSVP with minimal moves of existing guests and returns ranked options', () => {
    const tables = makeStandardTables(16);
    const zones = makeStandardZones();
    const guests: Guest[] = [];

    for (let i = 1; i <= 148; i += 1) {
      const familyNum = Math.ceil(i / 4);
      const needs: Guest['needs'] =
        i <= 6 ? ['wheelchair'] : i <= 26 ? ['elder', 'warm'] : [];
      guests.push({
        id: `g-${i}`,
        name: `Guest ${i}`,
        familyId: `fam-${familyNum}`,
        needs,
        rsvp: 'confirmed',
        keepApart: i === 5 ? ['g-50'] : [],
        keepClose: [],
      });
    }

    const base = solveSeating(guests, tables, zones, 1001, 20, 1);
    expect(base.feasible).toBe(true);
    if (!base.plan) throw new Error('Expected base plan');

    const lateSharmas: Guest[] = [
      { id: 'late-1', name: 'Ramesh Sharma', familyId: 'fam-late', needs: ['elder', 'warm'], rsvp: 'late', keepApart: ['g-5'], keepClose: [] },
      { id: 'late-2', name: 'Sunita Sharma', familyId: 'fam-late', needs: ['warm'], rsvp: 'late', keepApart: [], keepClose: [] },
      { id: 'late-3', name: 'Aarav Sharma', familyId: 'fam-late', needs: [], rsvp: 'late', keepApart: [], keepClose: [] },
    ];

    const repair = repairLateRsvp(
      base.plan,
      { addGuests: lateSharmas },
      guests,
      tables,
      zones,
      1001,
      20,
    );

    expect(repair.feasible).toBe(true);
    expect(repair.bestOption).not.toBeNull();
    expect(repair.options.length).toBeGreaterThanOrEqual(1);
    expect(repair.options.length).toBeLessThanOrEqual(3);

    const best = repair.bestOption;
    expect(best?.evaluation.valid).toBe(true);
    expect(best?.evaluation.hardViolationCount).toBe(0);
    expect(best?.plan.version).toBe(2);
    // Minimal move guarantee: very few existing guests relocated out of 148
    expect(best?.existingMovedCount ?? 999).toBeLessThanOrEqual(6);

    // Verify evaluation confirms all 151 guests are seated validly
    if (best) {
      const verified = evaluatePlan(best.plan, [...guests, ...lateSharmas], tables, zones, 20);
      expect(verified.valid).toBe(true);
      expect(Object.keys(best.plan.seats)).toHaveLength(151);
    }
  });
});

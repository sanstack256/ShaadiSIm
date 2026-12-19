import { describe, expect, it } from 'vitest';
import type { Guest, GuestNeed, HallZone, SeatingTable } from '../../shared/domain/types';
import {
  evaluatePlan,
  repairLateRsvp,
  solveSeating,
} from '../../shared/solver';

function buildBenchmarkHall(tableCount: number): {
  tables: SeatingTable[];
  zones: HallZone[];
} {
  const cols = [230, 380, 530, 680, 920, 1070, 1220, 1370];
  const rows = [260, 400, 540, 680, 820];
  const tables: SeatingTable[] = [];
  let idx = 1;
  for (let r = 0; r < rows.length; r += 1) {
    for (let c = 0; c < cols.length; c += 1) {
      if (tables.length >= tableCount) break;
      const accessible =
        tableCount <= 6
          ? c === 0 && r === 0
          : (c === 3 || c === 4) && r < Math.min(3, Math.ceil(tableCount / 12));
      tables.push({
        id: `T${idx}`,
        label: `Table ${idx}`,
        x: cols[c] ?? 230,
        y: rows[r] ?? 260,
        capacity: 10,
        accessible,
      });
      idx += 1;
    }
  }

  const zones: HallZone[] = [
    { id: 'h1', kind: 'heater', point: { x: 305, y: 330 }, radius: 270, strength: 1.0 },
    { id: 'h2', kind: 'heater', point: { x: 1095, y: 330 }, radius: 270, strength: 1.0 },
    { id: 'h3', kind: 'heater', point: { x: 305, y: 750 }, radius: 270, strength: 0.9 },
    { id: 'h4', kind: 'heater', point: { x: 1095, y: 750 }, radius: 270, strength: 0.9 },
    {
      id: 'd1',
      kind: 'draught',
      polygon: [
        { x: 40, y: 960 },
        { x: 40, y: 620 },
        { x: 460, y: 640 },
        { x: 460, y: 960 },
      ],
      strength: 0.85,
    },
    {
      id: 'd2',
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

  return { tables, zones };
}

function buildRepresentativeGuests(count: number): Guest[] {
  const guests: Guest[] = [];
  const wheelchairTarget = Math.max(1, Math.min(12, Math.floor(count * 0.03)));
  const elderTarget = Math.floor(count * 0.14);

  for (let i = 1; i <= count; i += 1) {
    const familyId = `fam-${Math.ceil(i / 4)}`;
    const needs: GuestNeed[] = [];
    if (i <= wheelchairTarget) {
      needs.push('wheelchair');
    } else if (i <= wheelchairTarget + elderTarget) {
      needs.push('elder', 'warm');
    } else if (i % 5 === 0) {
      needs.push('warm');
    }

    const keepApart: string[] = [];
    if (i === 15 && count >= 35) keepApart.push('g-35');
    if (i === 25 && count >= 45) keepApart.push('g-45');
    if (i === 55 && count >= 120) keepApart.push('g-120');
    if (i === 180 && count >= 260) keepApart.push('g-260');

    const keepClose = i % 10 === 2 && i + 1 <= count ? [`g-${i + 1}`] : [];

    guests.push({
      id: `g-${i}`,
      name: `Guest ${i}`,
      familyId,
      needs,
      rsvp: 'confirmed',
      keepApart,
      keepClose,
    });
  }

  return guests;
}

describe('Solver measurable benchmarks (50, 160, 400 guests)', () => {
  const scenarios = [
    { label: 'small (50 guests, 6 tables)', guests: 50, tables: 6, lateCount: 3 },
    { label: 'medium (160 guests, 18 tables)', guests: 160, tables: 18, lateCount: 3 },
    { label: 'demo target (394 + 4 late = 398 guests, 40 tables)', guests: 394, tables: 40, lateCount: 4 },
  ] as const;

  for (const scenario of scenarios) {
    it(`benchmarks solve, evaluate, repair, and DynamoDB payload size for ${scenario.label}`, () => {
      const { tables, zones } = buildBenchmarkHall(scenario.tables);
      const guests = buildRepresentativeGuests(scenario.guests);

      const solveDurations: number[] = [];
      let lastSolve = solveSeating(guests, tables, zones, 100, 20);
      for (let seed = 100; seed < 105; seed += 1) {
        const start = performance.now();
        lastSolve = solveSeating(guests, tables, zones, seed, 20);
        solveDurations.push(performance.now() - start);
        expect(lastSolve.feasible).toBe(true);
        expect(lastSolve.evaluation?.valid).toBe(true);
      }

      if (!lastSolve.plan) {
        throw new Error('Expected valid benchmark plan');
      }

      const evalStart = performance.now();
      const evaluated = evaluatePlan(lastSolve.plan, guests, tables, zones, 20);
      const evalMs = performance.now() - evalStart;
      expect(evaluated.valid).toBe(true);

      const lateGuests: Guest[] = Array.from({ length: scenario.lateCount }, (_, idx) => ({
        id: `late-${idx + 1}`,
        name: `Late Guest ${idx + 1}`,
        familyId: 'fam-late-bench',
        needs: idx === 0 ? ['elder', 'warm'] : [],
        rsvp: 'late',
        keepApart: [],
        keepClose: [],
      }));

      const repairStart = performance.now();
      const repaired = repairLateRsvp(
        lastSolve.plan,
        { addGuests: lateGuests },
        guests,
        tables,
        zones,
        104,
        20,
      );
      const repairMs = performance.now() - repairStart;

      expect(repaired.feasible).toBe(true);
      expect(repaired.bestOption?.evaluation.valid).toBe(true);
      expect(repaired.bestOption?.existingMovedCount ?? 999).toBeLessThanOrEqual(
        Math.max(6, scenario.lateCount * 2),
      );

      // Verify serialized payload sizes stay comfortably below DynamoDB 400 KiB item limit
      const guestsBytes = new TextEncoder().encode(JSON.stringify(guests)).length;
      const planBytes = new TextEncoder().encode(
        JSON.stringify({
          plan: repaired.bestOption?.plan,
          evaluation: repaired.bestOption?.evaluation,
          diff: repaired.bestOption?.movedGuests,
        }),
      ).length;

      expect(guestsBytes).toBeLessThan(300 * 1024);
      expect(planBytes).toBeLessThan(300 * 1024);

      const sortedSolve = [...solveDurations].sort((a, b) => a - b);
      const p50Solve = sortedSolve[Math.floor(sortedSolve.length / 2)] ?? 0;
      const p95Solve = sortedSolve[sortedSolve.length - 1] ?? 0;

      // Record empirical numbers in test output for visibility
      console.info(
        `[BENCH ${scenario.label}] solve p50=${p50Solve.toFixed(1)}ms p95=${p95Solve.toFixed(1)}ms | eval=${evalMs.toFixed(1)}ms | repair=${repairMs.toFixed(1)}ms (moved=${repaired.bestOption?.existingMovedCount}) | guests=${(guestsBytes / 1024).toFixed(1)}KiB plan=${(planBytes / 1024).toFixed(1)}KiB`,
      );

      // Generous regression guardrails (actual numbers reported above)
      expect(p95Solve).toBeLessThan(3000);
      expect(repairMs).toBeLessThan(2000);
      expect(evalMs).toBeLessThan(250);
    });
  }
});

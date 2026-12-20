import type {
  EvaluationResult,
  Guest,
  GuestId,
  HallZone,
  MoveRecord,
  RepairStrategyKind,
  SeatAssignment,
  SeatingPlan,
  SeatingTable,
  SolverOptions,
} from '../domain/types';
import { evaluatePlan } from './evaluate';
import { checkFeasibility } from './feasibility';
import { repairLateRsvp } from './repair';
import { solveSeating } from './solve';

export type SimulatorScenarioCategory =
  | 'environment'
  | 'late_arrival'
  | 'accessibility'
  | 'conflict'
  | 'capacity'
  | 'compound';

export type SimulatorCharacterKey =
  | 'meera'
  | 'kamla-dadi'
  | 'balbir-uncle'
  | 'prakash-uncle'
  | 'late-sharmas'
  | 'farah'
  | 'chintu'
  | 'gupta-ji';

export interface SimulatorScenarioInput {
  readonly basePlan: SeatingPlan;
  readonly guests: readonly Guest[];
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly atHour: number;
  readonly seed: number;
}

export interface SimulatorScenarioMutation {
  readonly nextGuests: readonly Guest[];
  readonly nextTables: readonly SeatingTable[];
  readonly nextZones: readonly HallZone[];
  readonly disruptedPlan: SeatingPlan;
  readonly addedGuests: readonly Guest[];
  readonly removedGuestIds: readonly GuestId[];
  readonly affectedGuestIds: readonly GuestId[];
  readonly affectedTableIds: readonly string[];
  readonly mutationSummary: string;
}

export interface SimulatorScenarioDefinition {
  readonly id: string;
  readonly title: string;
  readonly shortLabel: string;
  readonly category: SimulatorScenarioCategory;
  readonly characterId: SimulatorCharacterKey;
  readonly summary: string;
  readonly triggerDescription: string;
  readonly expectedBehavior: string;
  readonly successCriteria: string;
  readonly apply: (input: SimulatorScenarioInput) => SimulatorScenarioMutation;
}

export interface SimulationRepairCandidate {
  readonly optionId: string;
  readonly strategy: RepairStrategyKind | 'preserve_existing';
  readonly label: string;
  readonly summary: string;
  readonly plan: SeatingPlan;
  readonly evaluation: EvaluationResult;
  readonly movedGuests: readonly MoveRecord[];
  readonly existingMovedCount: number;
  readonly scoreDeltaFromOriginal: number;
  readonly scoreDeltaFromDisrupted: number;
  readonly warmthDeltaFromOriginal: number;
  readonly accessibilityDeltaFromOriginal: number;
  readonly rulesRestored: number;
  readonly valid: boolean;
}

export interface SimulationResult {
  readonly simulationOnly: true;
  readonly scenarioId: string;
  readonly scenarioTitle: string;
  readonly category: SimulatorScenarioCategory;
  readonly characterId: SimulatorCharacterKey;
  readonly seed: number;
  readonly atHour: number;
  readonly runtimeMs: number;
  readonly originalPlan: SeatingPlan;
  readonly originalEvaluation: EvaluationResult;
  readonly disruptedPlan: SeatingPlan;
  readonly disruptedEvaluation: EvaluationResult;
  readonly disruptedGuests: readonly Guest[];
  readonly disruptedTables: readonly SeatingTable[];
  readonly disruptedZones: readonly HallZone[];
  readonly addedGuests: readonly Guest[];
  readonly removedGuestIds: readonly GuestId[];
  readonly affectedGuestIds: readonly GuestId[];
  readonly affectedTableIds: readonly string[];
  readonly mutationSummary: string;
  readonly recovered: boolean;
  readonly repairOptions: readonly SimulationRepairCandidate[];
  readonly bestRepair: SimulationRepairCandidate | null;
  readonly diagnostics: readonly string[];
  readonly explanation: string;
}

function cloneSeats(
  seats: Readonly<Record<GuestId, SeatAssignment>>,
): Record<GuestId, SeatAssignment> {
  const out: Record<GuestId, SeatAssignment> = {};
  for (const [gid, seat] of Object.entries(seats)) {
    out[gid] = { tableId: seat.tableId, seat: seat.seat };
  }
  return out;
}

function clonePlan(plan: SeatingPlan): SeatingPlan {
  return {
    ...plan,
    seats: cloneSeats(plan.seats),
  };
}

function cloneGuests(guests: readonly Guest[]): Guest[] {
  return guests.map((g) => ({
    ...g,
    needs: [...g.needs],
    keepApart: [...g.keepApart],
    keepClose: [...g.keepClose],
    ...(g.preferences ? { preferences: { ...g.preferences } } : {}),
  }));
}

function cloneTables(tables: readonly SeatingTable[]): SeatingTable[] {
  return tables.map((t) => ({ ...t }));
}

function cloneZones(zones: readonly HallZone[]): HallZone[] {
  return zones.map((z) => ({
    ...z,
    ...(z.point ? { point: { ...z.point } } : {}),
    ...(z.polygon ? { polygon: z.polygon.map((p) => ({ ...p })) } : {}),
    ...(z.schedule ? { schedule: z.schedule.map((s) => ({ ...s })) } : {}),
  }));
}

function computeMovesBetweenPlans(
  beforePlan: SeatingPlan,
  afterPlan: SeatingPlan,
  guests: readonly Guest[],
  reasonPrefix: string,
): { moves: MoveRecord[]; existingMovedCount: number } {
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const moves: MoveRecord[] = [];
  let existingMovedCount = 0;

  for (const [guestId, afterSeat] of Object.entries(afterPlan.seats)) {
    const beforeSeat = beforePlan.seats[guestId];
    if (
      !beforeSeat ||
      beforeSeat.tableId !== afterSeat.tableId ||
      beforeSeat.seat !== afterSeat.seat
    ) {
      if (beforeSeat) existingMovedCount += 1;
      moves.push({
        guestId,
        guestName: guestById.get(guestId)?.name ?? guestId,
        fromTableId: beforeSeat?.tableId ?? null,
        fromSeat: beforeSeat?.seat ?? null,
        toTableId: afterSeat.tableId,
        toSeat: afterSeat.seat,
        reason: beforeSeat
          ? `${reasonPrefix}: moved from ${beforeSeat.tableId} (Seat #${beforeSeat.seat}) to ${afterSeat.tableId} (Seat #${afterSeat.seat}).`
          : `${reasonPrefix}: seated new arrival at ${afterSeat.tableId} (Seat #${afterSeat.seat}).`,
      });
    }
  }

  moves.sort((a, b) => a.guestId.localeCompare(b.guestId));
  return { moves, existingMovedCount };
}

function findSeatedGuestsInTables(
  plan: SeatingPlan,
  tableIds: ReadonlySet<string>,
): GuestId[] {
  const ids: GuestId[] = [];
  for (const [gid, seat] of Object.entries(plan.seats)) {
    if (tableIds.has(seat.tableId)) {
      ids.push(gid);
    }
  }
  return ids.sort();
}

export const BUILTIN_SIMULATOR_SCENARIOS: readonly SimulatorScenarioDefinition[] = [
  {
    id: 'door-propped-open',
    title: 'Entrance Door Propped Open (Baraat Rush)',
    shortLabel: 'Door Open',
    category: 'environment',
    characterId: 'kamla-dadi',
    summary:
      'Guests prop the entrance door wide open during baraat arrival, intensifying and widening the cold draught zone across the lower-left tables.',
    triggerDescription:
      'Expands the entrance draught polygon inward and raises draught strength to 1.0 across all evening hours.',
    expectedBehavior:
      'Flags any elder seated in the expanded draught zone as an ELDER_DRAUGHT hard violation and proposes minimal-move relocations to draught-free warm tables.',
    successCriteria:
      'Zero ELDER_DRAUGHT violations with the fewest possible existing guests moved.',
    apply: ({ basePlan, guests, tables, zones }) => {
      const nextZones = cloneZones(zones).map((z) => {
        if (z.kind === 'draught' && z.polygon && z.polygon.some((p) => p.x <= 120)) {
          return {
            ...z,
            strength: 1.0,
            schedule: undefined,
            polygon: [
              { x: 40, y: 960 },
              { x: 40, y: 340 },
              { x: 640, y: 340 },
              { x: 640, y: 960 },
            ],
          };
        }
        return z;
      });
      const disruptedPlan = clonePlan(basePlan);
      const affectedTables = tables
        .filter((t) => t.x <= 640 && t.y >= 340)
        .map((t) => t.id);
      const affectedGuestIds = findSeatedGuestsInTables(
        disruptedPlan,
        new Set(affectedTables),
      ).filter((gid) => {
        const g = guests.find((x) => x.id === gid);
        return Boolean(g?.needs.includes('elder'));
      });

      return {
        nextGuests: cloneGuests(guests),
        nextTables: cloneTables(tables),
        nextZones,
        disruptedPlan,
        addedGuests: [],
        removedGuestIds: [],
        affectedGuestIds,
        affectedTableIds: affectedTables,
        mutationSummary:
          'Entrance draught polygon expanded to cover lower-left tables (x ≤ 640, y ≥ 340) at 100% strength.',
      };
    },
  },
  {
    id: 'heater-trips',
    title: 'Primary Angeethi Heater Trips Mid-Evening',
    shortLabel: 'Heater Trip',
    category: 'environment',
    characterId: 'kamla-dadi',
    summary:
      'Heater H1 near the top-left warm zone trips and loses output, dropping warmth indices for elders and warm-preferring guests in that quadrant.',
    triggerDescription:
      'Sets the first configured heater zone strength to 0 and clears its hourly schedule.',
    expectedBehavior:
      'Recalculates table thermal profiles via computeWarmthMap, surfaces warmth degradation or elder draught exposure, and evaluates warm-seat rebalancing options.',
    successCriteria:
      'Zero hard violations and improved or preserved elder warmth distribution.',
    apply: ({ basePlan, guests, tables, zones }) => {
      let trippedHeater: HallZone | null = null;
      const nextZones = cloneZones(zones).map((z) => {
        if (!trippedHeater && z.kind === 'heater') {
          trippedHeater = z;
          return {
            ...z,
            strength: 0,
            schedule: undefined,
          };
        }
        return z;
      });
      const hPoint = trippedHeater
        ? (trippedHeater as HallZone).point
        : undefined;
      const affectedTableIds = hPoint
        ? tables
            .filter((t) => Math.hypot(t.x - hPoint.x, t.y - hPoint.y) <= 280)
            .map((t) => t.id)
        : [];
      const disruptedPlan = clonePlan(basePlan);
      return {
        nextGuests: cloneGuests(guests),
        nextTables: cloneTables(tables),
        nextZones,
        disruptedPlan,
        addedGuests: [],
        removedGuestIds: [],
        affectedGuestIds: findSeatedGuestsInTables(
          disruptedPlan,
          new Set(affectedTableIds),
        ),
        affectedTableIds,
        mutationSummary: trippedHeater
          ? `Disabled heater "${(trippedHeater as HallZone).id}" (strength set to 0%), impacting ${affectedTableIds.length} nearby table(s).`
          : 'No heater zone found in current venue configuration.',
      };
    },
  },
  {
    id: 'late-family-rush',
    title: 'The Late Sharmas Arrive Unannounced (+4 Guests)',
    shortLabel: 'Late Sharmas',
    category: 'late_arrival',
    characterId: 'late-sharmas',
    summary:
      'Four unexpected Sharma relatives arrive at the doorway, including an elder needing warmth and a keep-apart conflict with a seated guest.',
    triggerDescription:
      'Adds 4 late RSVP guests (fam-sim-late-sharma) to the roster without modifying existing seats.',
    expectedBehavior:
      'Detects 4 UNSEATED_GUEST hard violations and generates up to 3 genuinely distinct repair options (Direct Insertion, Minimal Swap, Local Table Reshuffle).',
    successCriteria:
      'All 4 late guests seated with 0 hard violations and minimal disruption to existing guests.',
    apply: ({ basePlan, guests, tables, zones }) => {
      const firstSeatedId = Object.keys(basePlan.seats)[0];
      const keepApartTarget =
        guests.find((g) => g.keepApart.length > 0)?.id ?? firstSeatedId;
      const addedGuests: Guest[] = [
        {
          id: 'sim-late-sharma-1',
          name: 'Mausaji Harish Sharma',
          familyId: 'fam-sim-late-sharma',
          needs: ['elder', 'warm'],
          rsvp: 'late',
          keepApart: keepApartTarget ? [keepApartTarget] : [],
          keepClose: ['sim-late-sharma-2'],
        },
        {
          id: 'sim-late-sharma-2',
          name: 'Mausiji Savita Sharma',
          familyId: 'fam-sim-late-sharma',
          needs: ['warm'],
          rsvp: 'late',
          keepApart: [],
          keepClose: ['sim-late-sharma-1'],
        },
        {
          id: 'sim-late-sharma-3',
          name: 'Rohan Sharma (Sim)',
          familyId: 'fam-sim-late-sharma',
          needs: [],
          rsvp: 'late',
          keepApart: [],
          keepClose: ['sim-late-sharma-1'],
        },
        {
          id: 'sim-late-sharma-4',
          name: 'Ananya Sharma (Sim)',
          familyId: 'fam-sim-late-sharma',
          needs: [],
          rsvp: 'late',
          keepApart: [],
          keepClose: ['sim-late-sharma-3'],
        },
      ];
      return {
        nextGuests: [...cloneGuests(guests), ...addedGuests],
        nextTables: cloneTables(tables),
        nextZones: cloneZones(zones),
        disruptedPlan: clonePlan(basePlan),
        addedGuests,
        removedGuestIds: [],
        affectedGuestIds: addedGuests.map((g) => g.id),
        affectedTableIds: [],
        mutationSummary:
          'Added 4 unseated late-RSVP Sharma guests (including 1 elder requiring draught-free warm seating and 1 keep-apart constraint).',
      };
    },
  },
  {
    id: 'wheelchair-accessibility-arrival',
    title: 'Surprise Wheelchair Guest Needs Aisle Table',
    shortLabel: 'Wheelchair Arrival',
    category: 'accessibility',
    characterId: 'farah',
    summary:
      'A guest requiring wheelchair-accessible seating arrives late and must be placed at one of the accessible aisle-adjacent tables.',
    triggerDescription:
      'Adds a late guest with the wheelchair accessibility requirement.',
    expectedBehavior:
      'Verifies accessible table availability; if accessible tables are full, executes Minimal Swap to relocate one non-wheelchair guest and seat the arrival cleanly.',
    successCriteria:
      'Wheelchair arrival seated at an accessible table with 0 WHEELCHAIR_ACCESS or AISLE_OBSTRUCTION violations.',
    apply: ({ basePlan, guests, tables, zones }) => {
      const addedGuest: Guest = {
        id: 'sim-late-wheelchair-1',
        name: 'Tariq Chacha (Wheelchair)',
        familyId: 'fam-sim-access',
        needs: ['wheelchair', 'warm'],
        rsvp: 'late',
        keepApart: [],
        keepClose: [],
      };
      const accessibleTableIds = tables.filter((t) => t.accessible).map((t) => t.id);
      return {
        nextGuests: [...cloneGuests(guests), addedGuest],
        nextTables: cloneTables(tables),
        nextZones: cloneZones(zones),
        disruptedPlan: clonePlan(basePlan),
        addedGuests: [addedGuest],
        removedGuestIds: [],
        affectedGuestIds: [addedGuest.id],
        affectedTableIds: accessibleTableIds,
        mutationSummary: `Added wheelchair-requiring guest "${addedGuest.name}" needing one of ${accessibleTableIds.length} accessible aisle table(s).`,
      };
    },
  },
  {
    id: 'feuding-uncles-clash',
    title: 'Feuding Uncles Accidentally Seated Together',
    shortLabel: 'Uncle Feud',
    category: 'conflict',
    characterId: 'balbir-uncle',
    summary:
      'A well-meaning relative swaps two place cards and accidentally seats a keep-apart pair (such as Balbir Uncle and Prakash Uncle) at the exact same table.',
    triggerDescription:
      'Places the second guest of the first keep-apart pair onto the same table as the first guest.',
    expectedBehavior:
      'Immediately flags a hard KEEP_APART violation in evaluatePlan and generates minimal-move separation plans.',
    successCriteria:
      'Zero KEEP_APART violations with minimal seats changed.',
    apply: ({ basePlan, guests, tables, zones }) => {
      const disruptedPlan = clonePlan(basePlan);
      const nextGuests = cloneGuests(guests);
      let guestA: Guest | undefined;
      let guestB: Guest | undefined;

      for (const g of nextGuests) {
        if (g.keepApart.length > 0 && disruptedPlan.seats[g.id]) {
          const rivalId = g.keepApart.find((id) => Boolean(disruptedPlan.seats[id]));
          if (rivalId) {
            guestA = g;
            guestB = nextGuests.find((x) => x.id === rivalId);
            break;
          }
        }
      }

      if (!guestA || !guestB) {
        return {
          nextGuests,
          nextTables: cloneTables(tables),
          nextZones: cloneZones(zones),
          disruptedPlan,
          addedGuests: [],
          removedGuestIds: [],
          affectedGuestIds: [],
          affectedTableIds: [],
          mutationSummary: 'No seated keep-apart pair was found in the current plan.',
        };
      }

      const seatA = disruptedPlan.seats[guestA.id];
      const seatB = disruptedPlan.seats[guestB.id];
      const targetTableId = seatA?.tableId ?? tables[0]?.id ?? 'T1';
      const targetTable = tables.find((t) => t.id === targetTableId);

      // Swap guestB with a non-guestA occupant of targetTable (or take an open seat)
      const occupantsAtTarget = Object.entries(disruptedPlan.seats).filter(
        ([gid, s]) => s.tableId === targetTableId && gid !== guestA.id,
      );
      const usedSeats = new Set(
        Object.values(disruptedPlan.seats)
          .filter((s) => s.tableId === targetTableId)
          .map((s) => s.seat),
      );
      let openSeatNum: number | null = null;
      const cap = targetTable?.capacity ?? 10;
      for (let s = 1; s <= cap; s += 1) {
        if (!usedSeats.has(s)) {
          openSeatNum = s;
          break;
        }
      }

      const affectedGuestIds: GuestId[] = [guestA.id, guestB.id];
      const affectedTableIds = new Set<string>([targetTableId]);
      if (seatB) affectedTableIds.add(seatB.tableId);

      const nextSeats = cloneSeats(disruptedPlan.seats);
      if (openSeatNum !== null) {
        nextSeats[guestB.id] = { tableId: targetTableId, seat: openSeatNum };
      } else if (occupantsAtTarget[0] && seatB) {
        const [swapId, swapSeat] = occupantsAtTarget[0];
        nextSeats[guestB.id] = { ...swapSeat };
        nextSeats[swapId] = { ...seatB };
        affectedGuestIds.push(swapId);
      }

      return {
        nextGuests,
        nextTables: cloneTables(tables),
        nextZones: cloneZones(zones),
        disruptedPlan: { ...disruptedPlan, seats: nextSeats },
        addedGuests: [],
        removedGuestIds: [],
        affectedGuestIds,
        affectedTableIds: [...affectedTableIds],
        mutationSummary: `Seated ${guestB.name} at ${targetTableId} alongside keep-apart rival ${guestA.name}.`,
      };
    },
  },
  {
    id: 'table-unavailable',
    title: 'Table Taken Out of Service (Caterer Spill)',
    shortLabel: 'Table Out',
    category: 'capacity',
    characterId: 'gupta-ji',
    summary:
      'An occupied table suffers a catering spill right before dinner and is removed from service, displacing all guests seated there.',
    triggerDescription:
      'Removes a non-accessible occupied table from the active venue layout and unseats its occupants.',
    expectedBehavior:
      'Flags displaced occupants as UNSEATED_GUEST violations and relocates them across open/swappable seats while preserving all hard constraints.',
    successCriteria:
      'All displaced guests re-seated across remaining tables with 0 hard violations.',
    apply: ({ basePlan, guests, tables, zones }) => {
      const occupancyCount = new Map<string, number>();
      for (const seat of Object.values(basePlan.seats)) {
        occupancyCount.set(seat.tableId, (occupancyCount.get(seat.tableId) ?? 0) + 1);
      }
      // Prefer a non-accessible occupied table with fewest occupants so relocation stays realistic
      const candidateTables = tables
        .filter((t) => (occupancyCount.get(t.id) ?? 0) > 0)
        .sort((a, b) => {
          if (a.accessible !== b.accessible) return a.accessible ? 1 : -1;
          return (occupancyCount.get(a.id) ?? 0) - (occupancyCount.get(b.id) ?? 0);
        });
      const removedTable = candidateTables[0];
      if (!removedTable) {
        return {
          nextGuests: cloneGuests(guests),
          nextTables: cloneTables(tables),
          nextZones: cloneZones(zones),
          disruptedPlan: clonePlan(basePlan),
          addedGuests: [],
          removedGuestIds: [],
          affectedGuestIds: [],
          affectedTableIds: [],
          mutationSummary: 'No occupied table available to take out of service.',
        };
      }

      const nextTables = cloneTables(tables).filter((t) => t.id !== removedTable.id);
      const displacedIds: GuestId[] = [];
      const nextSeats: Record<GuestId, SeatAssignment> = {};
      for (const [gid, seat] of Object.entries(basePlan.seats)) {
        if (seat.tableId === removedTable.id) {
          displacedIds.push(gid);
        } else {
          nextSeats[gid] = { tableId: seat.tableId, seat: seat.seat };
        }
      }

      return {
        nextGuests: cloneGuests(guests),
        nextTables,
        nextZones: cloneZones(zones),
        disruptedPlan: { ...basePlan, seats: nextSeats },
        addedGuests: [],
        removedGuestIds: [],
        affectedGuestIds: displacedIds.sort(),
        affectedTableIds: [removedTable.id],
        mutationSummary: `Removed ${removedTable.label ?? removedTable.id} from service, displacing ${displacedIds.length} seated guest(s).`,
      };
    },
  },
  {
    id: 'compound-chaos',
    title: 'Chintu Compound Chaos (Heater + Draught + Late Guests)',
    shortLabel: 'Compound Chaos',
    category: 'compound',
    characterId: 'chintu',
    summary:
      'Multiple disruptions strike simultaneously: primary heater H1 trips, the entrance draught surges, and 3 late guests arrive with a keep-apart constraint.',
    triggerDescription:
      'Combines heater H1 failure, expanded entrance draught, and 3 unseated late guests in one simulation run.',
    expectedBehavior:
      'Evaluates combined environmental and unseated hard violations simultaneously and produces ranked multi-constraint recovery candidates.',
    successCriteria:
      'Every hard constraint (capacity, warmth/draught, accessibility, keep-apart) satisfied simultaneously.',
    apply: ({ basePlan, guests, tables, zones }) => {
      let heaterTripped = false;
      const nextZones = cloneZones(zones).map((z) => {
        if (!heaterTripped && z.kind === 'heater') {
          heaterTripped = true;
          return { ...z, strength: 0, schedule: undefined };
        }
        if (z.kind === 'draught' && z.polygon && z.polygon.some((p) => p.x <= 120)) {
          return {
            ...z,
            strength: 1.0,
            schedule: undefined,
            polygon: [
              { x: 40, y: 960 },
              { x: 40, y: 480 },
              { x: 560, y: 480 },
              { x: 560, y: 960 },
            ],
          };
        }
        return z;
      });

      const rival = guests.find((g) => g.keepApart.length > 0)?.id;
      const addedGuests: Guest[] = [
        {
          id: 'sim-compound-1',
          name: 'Chacha Rajeev (Sim)',
          familyId: 'fam-sim-compound',
          needs: ['elder', 'warm'],
          rsvp: 'late',
          keepApart: rival ? [rival] : [],
          keepClose: ['sim-compound-2'],
        },
        {
          id: 'sim-compound-2',
          name: 'Chachi Rekha (Sim)',
          familyId: 'fam-sim-compound',
          needs: ['warm'],
          rsvp: 'late',
          keepApart: [],
          keepClose: ['sim-compound-1'],
        },
        {
          id: 'sim-compound-3',
          name: 'Karan (Sim)',
          familyId: 'fam-sim-compound',
          needs: [],
          rsvp: 'late',
          keepApart: [],
          keepClose: ['sim-compound-1'],
        },
      ];

      const affectedTableIds = tables
        .filter((t) => t.x <= 560 && t.y >= 480)
        .map((t) => t.id);

      return {
        nextGuests: [...cloneGuests(guests), ...addedGuests],
        nextTables: cloneTables(tables),
        nextZones,
        disruptedPlan: clonePlan(basePlan),
        addedGuests,
        removedGuestIds: [],
        affectedGuestIds: addedGuests.map((g) => g.id),
        affectedTableIds,
        mutationSummary:
          'Tripped heater H1, intensified entrance draught, and added 3 late-RSVP guests (including 1 elder needing warmth).',
      };
    },
  },
  {
    id: 'infeasible-crowd-surge',
    title: 'Impossible Crowd Surge (+40 Guests Over Capacity)',
    shortLabel: 'Capacity Overflow',
    category: 'capacity',
    characterId: 'gupta-ji',
    summary:
      'Adversarial stress test: 40 unannounced guests arrive when total hall capacity cannot accommodate everyone.',
    triggerDescription:
      'Adds 40 late guests exceeding total available seating capacity.',
    expectedBehavior:
      'Proves mathematical capacity infeasibility honestly, refuses to weaken hard constraints, reports exact seat shortage, and keeps the original plan untouched.',
    successCriteria:
      'Honest infeasibility report (recovered = false) with exact shortage diagnostics and intact original plan.',
    apply: ({ basePlan, guests, tables, zones }) => {
      const totalCapacity = tables.reduce((sum, t) => sum + t.capacity, 0);
      const overflowNeeded = Math.max(10, totalCapacity - guests.length + 25);
      const count = Math.min(overflowNeeded, 50);
      const addedGuests: Guest[] = Array.from({ length: count }, (_, idx) => ({
        id: `sim-overflow-${idx + 1}`,
        name: `Unannounced Guest ${idx + 1}`,
        familyId: `fam-sim-overflow-${Math.floor(idx / 5) + 1}`,
        needs: idx === 0 ? ['elder', 'warm'] : [],
        rsvp: 'late',
        keepApart: [],
        keepClose: [],
      }));

      return {
        nextGuests: [...cloneGuests(guests), ...addedGuests],
        nextTables: cloneTables(tables),
        nextZones: cloneZones(zones),
        disruptedPlan: clonePlan(basePlan),
        addedGuests,
        removedGuestIds: [],
        affectedGuestIds: addedGuests.map((g) => g.id),
        affectedTableIds: [],
        mutationSummary: `Added ${count} unannounced guests (${guests.length + count} total vs ${totalCapacity} hall seats) to verify honest infeasibility reporting.`,
      };
    },
  },
];

/**
 * Deterministic Chintu Chaos Simulation Engine.
 *
 * Strictly reuses canonical shared solver modules (`evaluatePlan`, `checkFeasibility`,
 * `repairLateRsvp`, `solveSeating`), keeps the original plan 100% immutable, and never
 * fabricates recovery when hard constraints remain violated.
 */
export function runChaosSimulation(
  input: SimulatorScenarioInput,
  scenario: SimulatorScenarioDefinition,
  options?: SolverOptions,
): SimulationResult {
  const startedAt =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  // 1. Freeze/clone original snapshot & evaluate baseline independently
  const originalPlan = clonePlan(input.basePlan);
  const originalGuests = cloneGuests(input.guests);
  const originalTables = cloneTables(input.tables);
  const originalZones = cloneZones(input.zones);

  const originalEvaluation = evaluatePlan(
    originalPlan,
    originalGuests,
    originalTables,
    originalZones,
    input.atHour,
    options,
  );

  // 2. Apply scenario changes strictly to an isolated copy
  const mutation = scenario.apply({
    basePlan: clonePlan(originalPlan),
    guests: cloneGuests(originalGuests),
    tables: cloneTables(originalTables),
    zones: cloneZones(originalZones),
    atHour: input.atHour,
    seed: input.seed,
  });

  // 3. Evaluate the disrupted plan independently
  const disruptedEvaluation = evaluatePlan(
    mutation.disruptedPlan,
    mutation.nextGuests,
    mutation.nextTables,
    mutation.nextZones,
    input.atHour,
    options,
  );

  // 4. Run feasibility check on the disrupted domain state
  const feasibility = checkFeasibility(
    mutation.nextGuests,
    mutation.nextTables,
    mutation.nextZones,
    input.atHour,
    disruptedEvaluation.warmthMap,
    options?.warmthPolicy,
  );

  const candidates: SimulationRepairCandidate[] = [];
  const seenFingerprints = new Set<string>();
  const diagnostics: string[] = [...feasibility.diagnostics];

  const fingerprintPlan = (p: SeatingPlan): string =>
    Object.entries(p.seats)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([gid, s]) => `${gid}:${s.tableId}`)
      .join('|');

  const pushCandidateIfValid = (
    optionId: string,
    strategy: RepairStrategyKind | 'preserve_existing',
    label: string,
    summary: string,
    candidatePlan: SeatingPlan,
    reasonPrefix: string,
  ) => {
    const evalCheck = evaluatePlan(
      candidatePlan,
      mutation.nextGuests,
      mutation.nextTables,
      mutation.nextZones,
      input.atHour,
      options,
    );
    if (!evalCheck.valid || evalCheck.hardViolationCount > 0) {
      return;
    }
    const fp = fingerprintPlan(candidatePlan);
    if (seenFingerprints.has(fp)) return;
    seenFingerprints.add(fp);

    const { moves, existingMovedCount } = computeMovesBetweenPlans(
      originalPlan,
      candidatePlan,
      mutation.nextGuests,
      reasonPrefix,
    );
    candidates.push({
      optionId,
      strategy,
      label,
      summary,
      plan: candidatePlan,
      evaluation: evalCheck,
      movedGuests: moves,
      existingMovedCount,
      scoreDeltaFromOriginal: evalCheck.score - originalEvaluation.score,
      scoreDeltaFromDisrupted: evalCheck.score - disruptedEvaluation.score,
      warmthDeltaFromOriginal:
        evalCheck.subscores.warmth - originalEvaluation.subscores.warmth,
      accessibilityDeltaFromOriginal:
        evalCheck.subscores.accessibility -
        originalEvaluation.subscores.accessibility,
      rulesRestored: Math.max(
        0,
        disruptedEvaluation.hardViolationCount - evalCheck.hardViolationCount,
      ),
      valid: true,
    });
  };

  if (feasibility.feasible) {
    // If disrupted plan still satisfies all hard constraints (e.g., warmth degradation only),
    // include the 0-move baseline honestly alongside a warm-rebalance improvement candidate.
    if (disruptedEvaluation.valid && disruptedEvaluation.hardViolationCount === 0) {
      pushCandidateIfValid(
        'preserve-existing',
        'preserve_existing',
        'Keep Existing Seats (0 Moves)',
        'All hard constraints remain satisfied after the disruption; no guest moves strictly required.',
        clonePlan(mutation.disruptedPlan),
        'No move required',
      );
    }

    // Identify guests that must be (re)seated: unseated guests + guests involved in hard violations
    const guestsToReseatIds = new Set<GuestId>();
    for (const g of mutation.nextGuests) {
      if (!mutation.disruptedPlan.seats[g.id]) {
        guestsToReseatIds.add(g.id);
      }
    }
    for (const v of disruptedEvaluation.violations) {
      if (v.code === 'KEEP_APART' && v.guestIds.length >= 2) {
        // Relocate the second guest in the feuding pair
        const secondId = v.guestIds[1];
        if (secondId) guestsToReseatIds.add(secondId);
      } else if (
        v.code === 'ELDER_DRAUGHT' ||
        v.code === 'MANDATORY_WARMTH' ||
        v.code === 'WHEELCHAIR_ACCESS' ||
        v.code === 'TABLE_CAPACITY' ||
        v.code === 'INVALID_TABLE' ||
        v.code === 'DUPLICATE_SEAT'
      ) {
        for (const gid of v.guestIds) {
          guestsToReseatIds.add(gid);
        }
      }
    }

    // If no hard violations occurred (e.g. heater trip reduced soft warmth only), pick up to 6
    // warm-preferring guests in the affected zone to test minimal-move warmth recovery!
    if (guestsToReseatIds.size === 0 && mutation.affectedTableIds.length > 0) {
      const affectedSet = new Set(mutation.affectedTableIds);
      for (const g of mutation.nextGuests) {
        const seat = mutation.disruptedPlan.seats[g.id];
        if (
          seat &&
          affectedSet.has(seat.tableId) &&
          (g.needs.includes('elder') || g.needs.includes('warm'))
        ) {
          guestsToReseatIds.add(g.id);
          if (guestsToReseatIds.size >= 6) break;
        }
      }
    }

    if (guestsToReseatIds.size > 0) {
      const cleanSeats: Record<GuestId, SeatAssignment> = {};
      for (const [gid, seat] of Object.entries(mutation.disruptedPlan.seats)) {
        if (!guestsToReseatIds.has(gid)) {
          cleanSeats[gid] = { tableId: seat.tableId, seat: seat.seat };
        }
      }
      const cleanBasePlan: SeatingPlan = {
        ...mutation.disruptedPlan,
        seats: cleanSeats,
      };
      const remainingSeated = mutation.nextGuests.filter(
        (g) => !guestsToReseatIds.has(g.id),
      );
      const toSeat = mutation.nextGuests.filter((g) => guestsToReseatIds.has(g.id));

      const repair = repairLateRsvp(
        cleanBasePlan,
        { addGuests: toSeat },
        remainingSeated,
        mutation.nextTables,
        mutation.nextZones,
        input.seed,
        input.atHour,
        options,
      );

      for (const opt of repair.options) {
        pushCandidateIfValid(
          opt.optionId,
          opt.strategy,
          opt.label,
          opt.explanation.summary,
          opt.plan,
          opt.label,
        );
      }
    }

    // Bounded full rebalance fallback if local repair found no valid candidate despite feasibility
    if (candidates.length === 0) {
      const fullSolve = solveSeating(
        mutation.nextGuests,
        mutation.nextTables,
        mutation.nextZones,
        input.seed + 77,
        input.atHour,
        originalPlan.version + 1,
        {
          ...options,
          searchBudget: { maxRestarts: 2, maxLocalSearchIterations: 80 },
        },
      );
      if (fullSolve.feasible && fullSolve.plan) {
        pushCandidateIfValid(
          'bounded-rebalance',
          'bounded_rebalance',
          'Bounded Rebalance (Fallback)',
          'Full constrained rebalance when local strategies could not simultaneously clear all hard violations.',
          fullSolve.plan,
          'Bounded rebalance',
        );
      } else {
        diagnostics.push(
          `Bounded solver could not find a valid recovery within its search budget (${fullSolve.status}).`,
        );
      }
    }
  }

  // Deterministic ranking: valid candidates sorted by fewest existing moves (when hard violations existed)
  // or highest score for soft-only disruptions, breaking ties by score desc then optionId asc.
  candidates.sort((a, b) => {
    if (disruptedEvaluation.hardViolationCount > 0) {
      if (a.existingMovedCount !== b.existingMovedCount) {
        return a.existingMovedCount - b.existingMovedCount;
      }
      if (a.evaluation.score !== b.evaluation.score) {
        return b.evaluation.score - a.evaluation.score;
      }
    } else {
      if (a.evaluation.score !== b.evaluation.score) {
        return b.evaluation.score - a.evaluation.score;
      }
      if (a.existingMovedCount !== b.existingMovedCount) {
        return a.existingMovedCount - b.existingMovedCount;
      }
    }
    return a.optionId.localeCompare(b.optionId);
  });

  const bestRepair = candidates[0] ?? null;
  const recovered = bestRepair !== null && bestRepair.valid;
  const endedAt =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  const explanation = recovered && bestRepair
    ? `Simulation "${scenario.title}" caused ${disruptedEvaluation.hardViolationCount} hard violation(s) (score ${originalEvaluation.score} → ${disruptedEvaluation.score}). Best recovery "${bestRepair.label}" restores 0 hard violations with ${bestRepair.existingMovedCount} existing guest(s) moved (score ${bestRepair.evaluation.score}/100).`
    : `Simulation "${scenario.title}" could not be recovered under hard constraints (${diagnostics[0] ?? 'infeasible configuration'}). Original plan v${originalPlan.version} remains completely untouched.`;

  return {
    simulationOnly: true,
    scenarioId: scenario.id,
    scenarioTitle: scenario.title,
    category: scenario.category,
    characterId: scenario.characterId,
    seed: input.seed,
    atHour: input.atHour,
    runtimeMs: Math.round((endedAt - startedAt) * 100) / 100,
    originalPlan,
    originalEvaluation,
    disruptedPlan: mutation.disruptedPlan,
    disruptedEvaluation,
    disruptedGuests: mutation.nextGuests,
    disruptedTables: mutation.nextTables,
    disruptedZones: mutation.nextZones,
    addedGuests: mutation.addedGuests,
    removedGuestIds: mutation.removedGuestIds,
    affectedGuestIds: mutation.affectedGuestIds,
    affectedTableIds: mutation.affectedTableIds,
    mutationSummary: mutation.mutationSummary,
    recovered,
    repairOptions: candidates,
    bestRepair,
    diagnostics,
    explanation,
  };
}

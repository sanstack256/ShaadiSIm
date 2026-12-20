import type { EvaluationResult, Guest, HallZone, Point2D, SeatingPlan, SeatingTable } from '../../../domain/types';
import type { FamilyMeta } from '../../../fixtures/demoWedding';
import { DOOR, getHallViewBox, OPEN_SIDE } from '../hallGeometry';

export const PRINT_SECTIONS = [
  ['blueprint', 'Blueprint map'],
  ['family', 'Seating by family'],
  ['table', 'Seating by table'],
  ['waiting', 'Waiting list'],
  ['reference', 'Quick reference'],
] as const;

export type PrintSection = (typeof PRINT_SECTIONS)[number][0];

export interface PrintOptions {
  readonly sections: Readonly<Record<PrintSection, boolean>>;
  readonly showFamilies: boolean;
  readonly environment: boolean;
  readonly classic: boolean;
  readonly care: boolean;
}

export const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  sections: { blueprint: true, family: true, table: true, waiting: true, reference: true },
  showFamilies: true,
  environment: true,
  classic: false,
  care: false,
};

export interface CommittedPrintPlan {
  readonly plan: SeatingPlan;
  readonly guests: readonly Guest[];
  readonly families: Readonly<Record<string, FamilyMeta>>;
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly evaluation: EvaluationResult;
  readonly weddingName: string;
}

export const MAJOR_GRID = 100;
export const MINOR_GRID = 20;
export const VIOLATION_TEXT = (count: number) => `${count} hard-rule violation${count === 1 ? '' : 's'}`;

export function blueprintGrid(tables: readonly SeatingTable[]) {
  const box = getHallViewBox(tables);
  // Keep the screen's crop, expanded to include the real exterior fixtures.
  const left = Math.min(box.x, DOOR.point.x);
  const right = Math.max(box.x + box.width, OPEN_SIDE.x);
  const top = Math.min(box.y, DOOR.point.y);
  const bottom = Math.max(box.y + box.height, DOOR.point.y);
  return {
    left, right, top, bottom,
    originX: Math.floor(left / MAJOR_GRID) * MAJOR_GRID,
    originY: Math.floor(top / MAJOR_GRID) * MAJOR_GRID,
  };
}

export type BlueprintGrid = ReturnType<typeof blueprintGrid>;

export function gridColumn(index: number): string {
  return index >= 26 ? gridColumn(Math.floor(index / 26) - 1) + gridColumn(index % 26) : String.fromCharCode(65 + index);
}

export function mapReference(point: Point2D, grid: BlueprintGrid) {
  const column = Math.floor((point.x - grid.originX) / MAJOR_GRID);
  const row = Math.floor((point.y - grid.originY) / MAJOR_GRID) + 1;
  return `${gridColumn(column)}${row}`;
}

export function truncateFamily(name: string) {
  const letters = Array.from(name);
  return letters.length <= 16 ? name : `${letters.slice(0, 15).join('')}…`;
}

export function preparePrintData({ tables, plan, guests, families }: CommittedPrintPlan) {
  const orderedTables = [...tables].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  const byTable = new Map(orderedTables.map((table) => [table.id, [] as Guest[]]));
  const byFamily = new Map<string, { name: string; guests: Guest[]; tableIds: Set<string> }>();
  const waiting: Guest[] = [];
  const familyName = (guest: Guest) => (guest.familyId && families[guest.familyId]?.name) || 'Individual guests';

  for (const guest of guests) {
    const assignment = plan.seats[guest.id];
    const occupants = assignment && byTable.get(assignment.tableId);
    if (!occupants) {
      waiting.push(guest);
      continue;
    }
    occupants.push(guest);
    const key = guest.familyId && families[guest.familyId] ? guest.familyId : '';
    const family = byFamily.get(key) ?? { name: familyName(guest), guests: [], tableIds: new Set<string>() };
    family.guests.push(guest);
    family.tableIds.add(assignment.tableId);
    byFamily.set(key, family);
  }

  const grid = blueprintGrid(tables);
  const refs = new Map(orderedTables.map((table) => [table.id, mapReference(table, grid)]));
  return {
    orderedTables, byTable, waiting, grid, refs, familyName,
    familyRows: [...byFamily.values()].sort((a, b) => a.name.localeCompare(b.name)).map((family) => ({
      ...family, tables: orderedTables.filter((table) => family.tableIds.has(table.id)),
    })),
  };
}

export type PreparedPrintData = ReturnType<typeof preparePrintData>;

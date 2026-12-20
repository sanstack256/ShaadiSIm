import type { SeatingTable } from '../../domain/types';
import { VENUE_AISLE_BOUNDS, VENUE_DOOR_POINT, VENUE_OPEN_SIDE_X } from '../../fixtures/demoWedding';

export const TABLE_RADIUS = 52;
export const SEAT_RING_RADIUS = 50;
const VIEWBOX_PADDING = 24;
const TABLE_OUTER_EXTENT = 60;
export const MANDAP = { x: 560, y: 72, width: 480, height: 98 } as const;
export const AISLE = { ...VENUE_AISLE_BOUNDS, screenEnd: 900, labelY: 922 } as const;
export const DOOR = { point: VENUE_DOOR_POINT, marker: { x: 136, y: 890, width: 176, height: 40 } } as const;
export const OPEN_SIDE = { x: VENUE_OPEN_SIDE_X, screenX: 1478, screenStart: 195, screenEnd: 915 } as const;

export function getHallViewBox(tables: readonly SeatingTable[]) {
  let minX: number = DOOR.marker.x;
  let maxX = OPEN_SIDE.screenX + 6;
  let minY: number = MANDAP.y;
  let maxY = DOOR.marker.y + DOOR.marker.height + 2;
  for (const table of tables) {
    minX = Math.min(minX, table.x - TABLE_OUTER_EXTENT);
    maxX = Math.max(maxX, table.x + TABLE_OUTER_EXTENT);
    minY = Math.min(minY, table.y - TABLE_OUTER_EXTENT);
    maxY = Math.max(maxY, table.y + TABLE_OUTER_EXTENT);
  }
  const x = minX - VIEWBOX_PADDING;
  const y = minY - VIEWBOX_PADDING;
  const width = maxX + VIEWBOX_PADDING - x;
  const height = maxY + VIEWBOX_PADDING - y;
  return { x, y, width, height, value: `${x} ${y} ${width} ${height}` };
}

export function getSeatPosition(index: number, capacity: number) {
  const angle = (index / Math.max(1, capacity)) * Math.PI * 2 - Math.PI / 2;
  return { angle, x: Math.cos(angle) * SEAT_RING_RADIUS, y: Math.sin(angle) * SEAT_RING_RADIUS };
}

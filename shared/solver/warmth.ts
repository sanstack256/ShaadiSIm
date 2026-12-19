import type {
  HallZone,
  Point2D,
  SeatingTable,
  TableThermalProfile,
  WarmthMap,
} from '../domain/types';

export const DRAUGHT_THRESHOLD = 35;
export const WARM_TABLE_THRESHOLD = 25;
const DEFAULT_HEATER_RADIUS = 260;
const DRAUGHT_EDGE_FALLOFF = 65;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function distance(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function pointToSegmentDistance(p: Point2D, v: Point2D, w: Point2D): number {
  const lenSq = (w.x - v.x) ** 2 + (w.y - v.y) ** 2;
  if (lenSq === 0) {
    return distance(p, v);
  }
  const t = clamp(
    ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / lenSq,
    0,
    1,
  );
  return distance(p, {
    x: v.x + t * (w.x - v.x),
    y: v.y + t * (w.y - v.y),
  });
}

export function pointInPolygon(
  point: Point2D,
  polygon: readonly Point2D[],
): boolean {
  if (polygon.length < 3) {
    return false;
  }
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (!pi || !pj) {
      continue;
    }
    const intersects =
      pi.y > point.y !== pj.y > point.y &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y) + pi.x;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function distanceToPolygon(
  point: Point2D,
  polygon: readonly Point2D[],
): number {
  if (pointInPolygon(point, polygon)) {
    return 0;
  }
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (!a || !b) {
      continue;
    }
    const d = pointToSegmentDistance(point, a, b);
    if (d < best) {
      best = d;
    }
  }
  return best;
}

export function getZoneStrengthAtHour(zone: HallZone, atHour: number): number {
  if (!zone.schedule || zone.schedule.length === 0) {
    return Math.max(0, zone.strength);
  }
  for (const slot of zone.schedule) {
    if (atHour >= slot.fromHour && atHour < slot.toHour) {
      return Math.max(0, slot.strength);
    }
  }
  const last = zone.schedule[zone.schedule.length - 1];
  if (last && atHour >= last.toHour) {
    return Math.max(0, last.strength);
  }
  return Math.max(0, zone.strength);
}

/**
 * Computes deterministic per-table warmth and draught exposure scores for a
 * given hour of the evening (e.g., 19 = 7 PM baraat arrival, 20 = 8 PM dinner).
 */
export function computeWarmthMap(
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
): WarmthMap {
  const heaters = zones.filter((zone) => zone.kind === 'heater');
  const draughts = zones.filter((zone) => zone.kind === 'draught');

  const tableProfiles: Record<string, TableThermalProfile> = {};
  const warmTableIds: string[] = [];
  const draughtTableIds: string[] = [];

  for (const table of tables) {
    const center: Point2D = { x: table.x, y: table.y };
    let warmthSum = 0;
    let nearestHeaterDist: number | null = null;

    for (const heater of heaters) {
      if (!heater.point) {
        continue;
      }
      const dist = distance(center, heater.point);
      if (nearestHeaterDist === null || dist < nearestHeaterDist) {
        nearestHeaterDist = dist;
      }
      const radius = heater.radius ?? DEFAULT_HEATER_RADIUS;
      if (dist < radius && radius > 0) {
        const activeStrength = getZoneStrengthAtHour(heater, atHour);
        const normalized = 1 - dist / radius;
        warmthSum += activeStrength * 100 * normalized ** 1.15;
      }
    }

    let draughtSum = 0;
    for (const draught of draughts) {
      const activeStrength = getZoneStrengthAtHour(draught, atHour);
      if (draught.polygon && draught.polygon.length >= 3) {
        const dist = distanceToPolygon(center, draught.polygon);
        if (dist === 0) {
          draughtSum += activeStrength * 100;
        } else if (dist < DRAUGHT_EDGE_FALLOFF) {
          const factor = 1 - dist / DRAUGHT_EDGE_FALLOFF;
          draughtSum += activeStrength * 60 * factor;
        }
      } else if (draught.point) {
        const radius = draught.radius ?? 220;
        const dist = distance(center, draught.point);
        if (dist < radius && radius > 0) {
          const factor = 1 - dist / radius;
          draughtSum += activeStrength * 100 * factor;
        }
      }
    }

    const warmthScore = Math.round(clamp(warmthSum, 0, 100));
    const draughtScore = Math.round(clamp(draughtSum, 0, 100));
    const netWarmth = clamp(warmthScore - draughtScore, -100, 100);
    const isInDraught = draughtScore >= DRAUGHT_THRESHOLD;
    const isWarm = !isInDraught && warmthScore >= WARM_TABLE_THRESHOLD;

    tableProfiles[table.id] = {
      tableId: table.id,
      warmthScore,
      draughtScore,
      netWarmth,
      isInDraught,
      isWarm,
      nearestHeaterDist:
        nearestHeaterDist === null ? null : Math.round(nearestHeaterDist),
    };

    if (isInDraught) {
      draughtTableIds.push(table.id);
    } else if (isWarm) {
      warmTableIds.push(table.id);
    }
  }

  return {
    atHour,
    tables: tableProfiles,
    warmTableIds,
    draughtTableIds,
  };
}

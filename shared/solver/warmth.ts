import type {
  EnvironmentDataCompleteness,
  HallZone,
  Point2D,
  SeatingTable,
  TableId,
  TableThermalProfile,
  ThermalSuitability,
  WarmthMap,
  WarmthPolicy,
  ZoneContribution,
} from '../domain/types';
import {
  DRAUGHT_THRESHOLD,
  resolveWarmthPolicy,
  WARM_TABLE_THRESHOLD,
} from './policy';

export { DRAUGHT_THRESHOLD, WARM_TABLE_THRESHOLD };

const DEFAULT_HEATER_RADIUS = 260;
const DEFAULT_DRAUGHT_POINT_RADIUS = 220;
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

function distanceToPolygonEdges(
  point: Point2D,
  polygon: readonly Point2D[],
): number {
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

function distanceToPolygon(
  point: Point2D,
  polygon: readonly Point2D[],
): number {
  if (pointInPolygon(point, polygon)) {
    return 0;
  }
  return distanceToPolygonEdges(point, polygon);
}

/**
 * Returns true if `point` lies strictly in the interior of `polygon` (not on
 * its boundary edge within `boundaryTolerance` virtual units). Used to detect
 * tables obstructing a configured accessibility aisle while allowing tables
 * that border the aisle edge.
 */
export function isStrictlyInsidePolygon(
  point: Point2D,
  polygon: readonly Point2D[],
  boundaryTolerance = 1,
): boolean {
  if (!pointInPolygon(point, polygon)) {
    return false;
  }
  return distanceToPolygonEdges(point, polygon) > boundaryTolerance;
}

/**
 * Finds tables whose center lies strictly inside a configured `aisle` zone polygon.
 */
export function findAisleObstructingTables(
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
): readonly { readonly tableId: TableId; readonly zoneId: string }[] {
  const aisles = zones.filter(
    (z) => z.kind === 'aisle' && z.polygon && z.polygon.length >= 3,
  );
  if (aisles.length === 0) {
    return [];
  }
  const obstructions: { readonly tableId: TableId; readonly zoneId: string }[] = [];
  for (const table of tables) {
    const pt: Point2D = { x: table.x, y: table.y };
    for (const aisle of aisles) {
      if (aisle.polygon && isStrictlyInsidePolygon(pt, aisle.polygon)) {
        obstructions.push({ tableId: table.id, zoneId: aisle.id });
      }
    }
  }
  return obstructions;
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
  const first = zone.schedule[0];
  if (first && atHour < first.fromHour) {
    return Math.max(0, first.strength);
  }
  const last = zone.schedule[zone.schedule.length - 1];
  if (last && atHour >= last.toHour) {
    return Math.max(0, last.strength);
  }
  return Math.max(0, zone.strength);
}

/**
 * Computes deterministic per-table warmth and draught exposure indices (0-100
 * dimensionless model indices, NOT physical °C temperatures or airflow speeds)
 * from the configured heaters, draught polygons/points, and evening schedule.
 */
export function computeWarmthMap(
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour = 20,
  partialPolicy?: Partial<WarmthPolicy>,
): WarmthMap {
  const policy = resolveWarmthPolicy(partialPolicy);
  const heaters = zones.filter((zone) => zone.kind === 'heater' && Boolean(zone.point));
  const draughts = zones.filter(
    (zone) =>
      zone.kind === 'draught' &&
      ((zone.polygon && zone.polygon.length >= 3) || Boolean(zone.point)),
  );

  const dataCompleteness: EnvironmentDataCompleteness =
    heaters.length > 0 && draughts.length > 0
      ? 'complete'
      : heaters.length > 0 || draughts.length > 0
        ? 'partial'
        : 'no_environment';

  const modelDisclaimer =
    dataCompleteness === 'no_environment'
      ? 'No heaters or draught zones are configured; thermal suitability is unknown (no physical temperature measurements available).'
      : 'Warmth and draught indices (0-100) are deterministic geometric outputs derived from configured zone assumptions—not measured temperatures (°C) or airflow velocities.';

  const tableProfiles: Record<TableId, TableThermalProfile> = {};
  const warmTableIds: TableId[] = [];
  const draughtTableIds: TableId[] = [];

  for (const table of tables) {
    const center: Point2D = { x: table.x, y: table.y };
    let warmthSum = 0;
    let nearestHeaterDist: number | null = null;
    const heaterContributions: ZoneContribution[] = [];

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
        const contribution = activeStrength * 100 * normalized ** 1.15;
        warmthSum += contribution;
        if (contribution > 0) {
          heaterContributions.push({
            zoneId: heater.id,
            kind: 'heater',
            activeStrength,
            contribution: Math.round(contribution * 10) / 10,
            distanceUnits: Math.round(dist),
            basis: 'configured_assumption',
          });
        }
      }
    }

    let draughtSum = 0;
    const draughtContributions: ZoneContribution[] = [];

    for (const draught of draughts) {
      const activeStrength = getZoneStrengthAtHour(draught, atHour);
      let contribution = 0;
      let dist = 0;

      if (draught.polygon && draught.polygon.length >= 3) {
        dist = distanceToPolygon(center, draught.polygon);
        if (dist === 0) {
          contribution = activeStrength * 100;
        } else if (dist < DRAUGHT_EDGE_FALLOFF) {
          const factor = 1 - dist / DRAUGHT_EDGE_FALLOFF;
          contribution = activeStrength * 60 * factor;
        }
      } else if (draught.point) {
        const radius = draught.radius ?? DEFAULT_DRAUGHT_POINT_RADIUS;
        dist = distance(center, draught.point);
        if (dist < radius && radius > 0) {
          const factor = 1 - dist / radius;
          contribution = activeStrength * 100 * factor;
        }
      }

      if (contribution > 0) {
        draughtSum += contribution;
        draughtContributions.push({
          zoneId: draught.id,
          kind: 'draught',
          activeStrength,
          contribution: Math.round(contribution * 10) / 10,
          distanceUnits: Math.round(dist),
          basis: 'configured_assumption',
        });
      }
    }

    const warmthScore = Math.round(clamp(warmthSum, 0, 100));
    const draughtScore = Math.round(clamp(draughtSum, 0, 100));
    const netWarmth = clamp(warmthScore - draughtScore, -100, 100);
    const isInDraught = draughtScore >= policy.draughtThreshold;
    const isWarm = !isInDraught && warmthScore >= policy.warmTableThreshold;

    let suitability: ThermalSuitability;
    if (dataCompleteness === 'no_environment') {
      suitability = 'unknown';
    } else if (isInDraught) {
      suitability = 'draught';
    } else if (isWarm) {
      suitability = 'warm';
    } else {
      suitability = 'sheltered';
    }

    const modelNote =
      dataCompleteness === 'no_environment'
        ? 'Environmental zones are not configured for this venue; thermal exposure is unknown.'
        : isInDraught
          ? `Classified as draught-exposed (draught index ${draughtScore}/100 >= configured threshold ${policy.draughtThreshold}).`
          : isWarm
            ? `Classified as warm (warmth index ${warmthScore}/100 >= ${policy.warmTableThreshold}, draught index ${draughtScore}/100).`
            : `Classified as sheltered (warmth index ${warmthScore}/100, draught index ${draughtScore}/100).`;

    tableProfiles[table.id] = {
      tableId: table.id,
      warmthScore,
      draughtScore,
      netWarmth,
      isInDraught,
      isWarm,
      nearestHeaterDist:
        nearestHeaterDist === null ? null : Math.round(nearestHeaterDist),
      suitability,
      dataCompleteness,
      heaterContributions,
      draughtContributions,
      modelNote,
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
    dataCompleteness,
    policy,
    modelDisclaimer,
  };
}

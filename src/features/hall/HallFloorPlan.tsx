import { useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import {
  Accessibility,
  Flame,
  LayoutGrid,
  List,
  Maximize2,
  Minus,
  Plus,
  Snowflake,
  Swords,
} from 'lucide-react';
import type {
  ConstraintViolation,
  EvaluationResult,
  Guest,
  HallZone,
  SeatingPlan,
  SeatingTable,
} from '../../domain/types';
import {
  buildSymmetricKeepApartMap,
  getZoneStrengthAtHour,
} from '../../../shared/solver';
import {
  VENUE_AISLE_BOUNDS,
  VENUE_DOOR_POINT,
  VENUE_OPEN_SIDE_X,
  type FamilyMeta,
} from '../../fixtures/demoWedding';
import { cn } from '../../utils/cn';
import {
  evaluateTableDropCompatibility,
  type TableCompatibilityResult,
} from './hallLogic';
import {
  HallTableNode,
  type DragTargetStatus,
  type SeatSlotOccupant,
} from './HallTableNode';
import { HallListView } from './HallListView';
import './HallFloorPlan.css';

export interface HallOverlayFlags {
  readonly warmth: boolean;
  readonly draught: boolean;
  readonly accessibility: boolean;
  readonly feuds: boolean;
}

export interface HallFloorPlanProps {
  readonly historyControls?: ReactNode;
  readonly movedTableCue?: { id: string; sequence: number } | null;
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly guests: readonly Guest[];
  readonly families: Readonly<Record<string, FamilyMeta>>;
  readonly plan: SeatingPlan;
  readonly evaluation: EvaluationResult;
  readonly atHour: number;
  readonly overlays: HallOverlayFlags;
  readonly onToggleOverlay: (key: keyof HallOverlayFlags) => void;
  readonly viewMode: 'canvas' | 'list';
  readonly onChangeViewMode: (mode: 'canvas' | 'list') => void;
  readonly selectedTableId: string | null;
  readonly onSelectTable: (tableId: string) => void;
  readonly selectedGuestId: string | null;
  readonly relatedGuestIds: ReadonlySet<string>;
  readonly highlightedTableIds: ReadonlySet<string>;
  readonly draggingGuestId: string | null;
  readonly onDropGuestOnTable: (guestId: string, tableId: string) => void;
  readonly onSeatSelectedGuestAtTable: (tableId: string) => void;
}

const VIEWBOX_PADDING = 24;
const TABLE_OUTER_EXTENT = 60;
const VISUAL_OPEN_SIDE_X = 1478;
const VISUAL_DOOR_X = 136;

export function HallFloorPlan({
  historyControls,
  movedTableCue,
  tables,
  zones,
  guests,
  families,
  plan,
  evaluation,
  atHour,
  overlays,
  onToggleOverlay,
  viewMode,
  onChangeViewMode,
  selectedTableId,
  onSelectTable,
  selectedGuestId,
  relatedGuestIds,
  highlightedTableIds,
  draggingGuestId,
  onDropGuestOnTable,
  onSeatSelectedGuestAtTable,
}: HallFloorPlanProps) {
  const [zoom, setZoom] = useState(1);
  const [hoveredTableId, setHoveredTableId] = useState<string | null>(null);
  const [dragOverTableId, setDragOverTableId] = useState<string | null>(null);

  const canvasRef = useRef<SVGSVGElement>(null);

  // Fit viewBox tightly around tables + Mandap + Door + Open Side so everything fits large at 100%
  const viewBoxMetrics = useMemo(() => {
    let minX = VISUAL_DOOR_X;
    let maxX = VISUAL_OPEN_SIDE_X + 6;
    let minY = 72; // mandap top edge
    let maxY = 932; // door & aisle label bottom edge

    for (const t of tables) {
      minX = Math.min(minX, t.x - TABLE_OUTER_EXTENT);
      maxX = Math.max(maxX, t.x + TABLE_OUTER_EXTENT);
      minY = Math.min(minY, t.y - TABLE_OUTER_EXTENT);
      maxY = Math.max(maxY, t.y + TABLE_OUTER_EXTENT);
    }

    const x = minX - VIEWBOX_PADDING;
    const y = minY - VIEWBOX_PADDING;
    const width = maxX + VIEWBOX_PADDING - x;
    const height = maxY + VIEWBOX_PADDING - y;
    return { x, y, width, height, value: `${x} ${y} ${width} ${height}` };
  }, [tables]);

  const guestById = useMemo(
    () => new Map(guests.map((g) => [g.id, g])),
    [guests],
  );
  const tableById = useMemo(
    () => new Map(tables.map((t) => [t.id, t])),
    [tables],
  );

  // Paint selected table last so its 4-unit ring and elevation always sit above neighbours
  const orderedTables = useMemo(() => {
    if (!selectedTableId) return tables;
    const rest: SeatingTable[] = [];
    let selectedTable: SeatingTable | null = null;
    for (const table of tables) {
      if (table.id === selectedTableId) {
        selectedTable = table;
      } else {
        rest.push(table);
      }
    }
    return selectedTable ? [...rest, selectedTable] : tables;
  }, [tables, selectedTableId]);

  // Build 10-seat slot arrays per table (memoised per plan change)
  const slotsByTable = useMemo(() => {
    const map = new Map<
      string,
      {
        slots: SeatSlotOccupant[];
        occupiedCount: number;
        familyNames: string[];
        guestNames: string[];
      }
    >();
    const seatLookup = new Map<string, Map<number, Guest>>();
    for (const [gid, assignment] of Object.entries(plan.seats)) {
      const guest = guestById.get(gid);
      if (!guest) continue;
      let tMap = seatLookup.get(assignment.tableId);
      if (!tMap) {
        tMap = new Map();
        seatLookup.set(assignment.tableId, tMap);
      }
      tMap.set(assignment.seat, guest);
    }

    for (const table of tables) {
      const tMap = seatLookup.get(table.id);
      const slots: SeatSlotOccupant[] = [];
      let occupiedCount = 0;
      const famSet = new Set<string>();
      const guestNames: string[] = [];
      for (let s = 1; s <= table.capacity; s += 1) {
        const guest = tMap?.get(s) ?? null;
        if (guest) {
          occupiedCount += 1;
          const fam = families[guest.familyId];
          famSet.add(fam?.name ?? guest.familyId);
          guestNames.push(guest.name);
          slots.push({ seat: s, guest, family: fam });
        } else {
          slots.push({ seat: s, guest: null });
        }
      }
      map.set(table.id, {
        slots,
        occupiedCount,
        familyNames: [...famSet],
        guestNames,
      });
    }
    return map;
  }, [tables, plan.seats, guestById, families]);

  // Group violations per table
  const violationsByTable = useMemo(() => {
    const map = new Map<string, ConstraintViolation[]>();
    for (const v of evaluation.violations) {
      if (!v.tableId) continue;
      const list = map.get(v.tableId) ?? [];
      list.push(v);
      map.set(v.tableId, list);
    }
    return map;
  }, [evaluation.violations]);

  // Precompute drag drop compatibility for all 40 tables ONLY while dragging a guest
  const dragCompatibilityByTable = useMemo(() => {
    const map = new Map<string, TableCompatibilityResult>();
    if (!draggingGuestId) return map;
    for (const table of tables) {
      map.set(
        table.id,
        evaluateTableDropCompatibility(
          plan,
          draggingGuestId,
          table,
          guests,
          tables,
          zones,
          atHour,
        ),
      );
    }
    return map;
  }, [draggingGuestId, plan, guests, tables, zones, atHour]);

  // Compute keep-apart tether coordinates for Feuds overlay
  const feudTethers = useMemo(() => {
    const keepApartMap = buildSymmetricKeepApartMap(guests);
    const tethers: Array<{
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      violated: boolean;
      label: string;
    }> = [];

    for (const guest of guests) {
      const enemies = keepApartMap.get(guest.id);
      if (!enemies) continue;
      const seatA = plan.seats[guest.id];
      if (!seatA) continue;
      const tableA = tableById.get(seatA.tableId);
      if (!tableA) continue;

      for (const enemyId of enemies) {
        if (guest.id >= enemyId) continue;
        const seatB = plan.seats[enemyId];
        if (!seatB) continue;
        const tableB = tableById.get(seatB.tableId);
        if (!tableB) continue;
        const enemy = guestById.get(enemyId);
        tethers.push({
          id: `${guest.id}-${enemyId}`,
          x1: tableA.x,
          y1: tableA.y,
          x2: tableB.x,
          y2: tableB.y,
          violated: tableA.id === tableB.id,
          label: `${guest.name} ↔ ${enemy?.name ?? enemyId}`,
        });
      }
    }
    return tethers;
  }, [guests, plan.seats, tableById, guestById]);

  const heaters = useMemo(
    () => zones.filter((z) => z.kind === 'heater' && z.point),
    [zones],
  );
  const draughtZones = useMemo(
    () => zones.filter((z) => z.kind === 'draught'),
    [zones],
  );
  const accessibleTables = useMemo(
    () => tables.filter((t) => t.accessible),
    [tables],
  );
  const wheelchairViolations = useMemo(
    () => evaluation.violations.filter((v) => v.code === 'WHEELCHAIR_ACCESS'),
    [evaluation.violations],
  );

  const handleDropOnTable = (tableId: string, event: DragEvent<SVGGElement>) => {
    setDragOverTableId(null);
    const guestId =
      event.dataTransfer.getData('text/plain') || draggingGuestId;
    if (guestId) {
      onDropGuestOnTable(guestId, tableId);
    }
  };

  const hoveredTable = hoveredTableId ? tableById.get(hoveredTableId) : null;
  const hoveredSlotData = hoveredTableId ? slotsByTable.get(hoveredTableId) : null;
  const hoveredThermal = hoveredTableId
    ? evaluation.warmthMap.tables[hoveredTableId]
    : undefined;
  const hoveredViolations = hoveredTableId
    ? violationsByTable.get(hoveredTableId) ?? []
    : [];

  const dragOverCompat = dragOverTableId
    ? dragCompatibilityByTable.get(dragOverTableId)
    : undefined;
  const draggingGuest = draggingGuestId ? guestById.get(draggingGuestId) : null;

  return (
    <section
      className="hall-floor"
      data-overlay-density={Object.values(overlays).filter(Boolean).length > 2 ? 'high' : 'normal'}
      aria-label="Interactive wedding hall floor plan"
    >
      {/* Toolbar: 4 environmental overlays + View toggle + Zoom */}
      <div className="hall-floor__toolbar">
        <div
          className="hall-floor__group"
          role="group"
          aria-label="Environmental overlays"
        >
          <span className="hall-floor__toolbar-label">Show on map</span>
          <button
            type="button"
            className={cn(
              'hall-floor__chip-btn',
              overlays.warmth && 'hall-floor__chip-btn--warm',
            )}
            aria-pressed={overlays.warmth}
            onClick={() => onToggleOverlay('warmth')}
          >
            <Flame size={14} aria-hidden="true" />
            <span>Warmth</span>
          </button>

          <button
            type="button"
            className={cn(
              'hall-floor__chip-btn',
              overlays.draught && 'hall-floor__chip-btn--cold',
            )}
            aria-pressed={overlays.draught}
            onClick={() => onToggleOverlay('draught')}
          >
            <Snowflake size={14} aria-hidden="true" />
            <span>Draught</span>
          </button>

          <button
            type="button"
            className={cn(
              'hall-floor__chip-btn',
              overlays.accessibility && 'hall-floor__chip-btn--cold',
            )}
            aria-pressed={overlays.accessibility}
            onClick={() => onToggleOverlay('accessibility')}
          >
            <Accessibility size={14} aria-hidden="true" />
            <span>Accessibility</span>
          </button>

          <button
            type="button"
            className={cn(
              'hall-floor__chip-btn',
              overlays.feuds && 'hall-floor__chip-btn--feud',
            )}
            aria-pressed={overlays.feuds}
            onClick={() => onToggleOverlay('feuds')}
          >
            <Swords size={14} aria-hidden="true" />
            <span>Feuds</span>
          </button>
        </div>

        <div className="hall-floor__group">
          <div role="group" aria-label="Floor view mode" className="hall-floor__group">
            <span className="hall-floor__toolbar-label">View</span>
            <button
              type="button"
              className={cn(
                'hall-floor__zoom-btn',
                viewMode === 'canvas' && 'hall-floor__chip-btn--warm',
              )}
              aria-pressed={viewMode === 'canvas'}
              onClick={() => onChangeViewMode('canvas')}
            >
              <LayoutGrid size={14} aria-hidden="true" />
              <span>Canvas</span>
            </button>
            <button
              type="button"
              className={cn(
                'hall-floor__zoom-btn',
                viewMode === 'list' && 'hall-floor__chip-btn--warm',
              )}
              aria-pressed={viewMode === 'list'}
              onClick={() => onChangeViewMode('list')}
            >
              <List size={14} aria-hidden="true" />
              <span>List</span>
            </button>
          </div>

          {viewMode === 'canvas' && (
            <div className="hall-floor__group" role="group" aria-label="Canvas zoom controls">
              <button
                type="button"
                className="hall-floor__zoom-btn"
                onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}
                aria-label="Zoom out hall canvas"
              >
                <Minus size={14} aria-hidden="true" />
              </button>
              <span className="tabular-nums hall-floor__zoom-level">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                className="hall-floor__zoom-btn"
                onClick={() => setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))}
                aria-label="Zoom in hall canvas"
              >
                <Plus size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="hall-floor__zoom-btn"
                onClick={() => setZoom(1)}
                aria-label="Fit hall canvas"
              >
                <Maximize2 size={14} aria-hidden="true" />
              </button>
            </div>
          )}
          <div className="hall-floor__history" role="group" aria-label="Seating history">
            {historyControls}
          </div>
        </div>
      </div>

      {/* Live drag feedback banner */}
      {draggingGuest && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'hall-floor__drag-banner',
            dragOverCompat && !dragOverCompat.compatible && 'hall-floor__drag-banner--error pattern-hatch-violation',
          )}
        >
          <span>
            Dragging <strong>{draggingGuest.name}</strong>:{' '}
            {dragOverCompat
              ? dragOverCompat.reason
              : 'Drop onto any teal-outlined compatible table.'}
          </span>
        </div>
      )}

      {viewMode === 'list' ? (
        <HallListView
          tables={tables}
          slotsByTable={slotsByTable}
          evaluation={evaluation}
          violationsByTable={violationsByTable}
          selectedTableId={selectedTableId}
          selectedGuest={selectedGuestId ? guestById.get(selectedGuestId) ?? null : null}
          onSelectTable={onSelectTable}
          onSeatSelectedGuestAtTable={onSeatSelectedGuestAtTable}
        />
      ) : (
        <>
          <div
            className={cn(
              'hall-floor__viewport',
              zoom > 1 && 'hall-floor__viewport--zoomed',
            )}
          >
            <svg
              ref={canvasRef}
              viewBox={viewBoxMetrics.value}
              className="hall-floor__svg"
              data-show-initials={zoom >= 1.6 ? 'true' : 'false'}
              data-overlay-warmth={overlays.warmth ? 'true' : 'false'}
              data-overlay-draught={overlays.draught ? 'true' : 'false'}
              data-overlay-accessibility={overlays.accessibility ? 'true' : 'false'}
              style={
                zoom !== 1
                  ? { width: `${Math.round(zoom * 100)}%`, height: 'auto' }
                  : undefined
              }
              role="img"
              aria-label={`Wedding hall floor plan with ${tables.length} tables and 400 seats`}
            >
              <defs>
                <radialGradient id="hallHeaterGrad" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#FF666D" stopOpacity="0.28" />
                  <stop offset="65%" stopColor="#FBBEBF" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#FBBEBF" stopOpacity="0" />
                </radialGradient>
                <pattern
                  id="hallTileGrid"
                  width="60"
                  height="60"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="1" cy="1" r="1.5" fill="var(--ink)" opacity=".06" />
                </pattern>
                <pattern
                  id="violationHatch"
                  width="10"
                  height="10"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="10" height="10" fill="#FFFDF8" />
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="10"
                    stroke="#D3575B"
                    strokeWidth="3"
                    strokeOpacity="0.4"
                  />
                </pattern>
              </defs>

              {/* Floor reference grid */}
              <rect
                x={viewBoxMetrics.x}
                y={viewBoxMetrics.y}
                width={viewBoxMetrics.width}
                height={viewBoxMetrics.height}
                fill="url(#hallTileGrid)"
              />

              {/* Mandap / stage at centre top */}
              <g data-venue-element="mandap">
                <rect
                  x={560}
                  y={72}
                  width={480}
                  height={98}
                  rx={20}
                  fill="var(--app-panel-2)"
                  stroke="var(--app-line-strong)"
                  strokeWidth={1.5}
                />
                <text
                  x={800}
                  y={116}
                  textAnchor="middle"
                  fill="#2B1A1C"
                  fontFamily="Inter, sans-serif"
                  fontSize={28}
                  fontWeight={700}
                >
                  MANDAP
                </text>
                <text
                  x={800}
                  y={146}
                  textAnchor="middle"
                  fill="#6B5558"
                  fontFamily="Inter, sans-serif"
                  fontSize={15}
                  fontWeight={600}
                >
                  Front Stage · Warm Anchor
                </text>
              </g>

              {/* Central Accessibility Aisle (below tables, 6% opacity, no dashed border) */}
              <g data-venue-element="central-aisle">
                <rect
                  x={VENUE_AISLE_BOUNDS.xStart}
                  y={VENUE_AISLE_BOUNDS.yStart}
                  width={VENUE_AISLE_BOUNDS.xEnd - VENUE_AISLE_BOUNDS.xStart}
                  height={900 - VENUE_AISLE_BOUNDS.yStart}
                  rx={18}
                  fill={wheelchairViolations.length > 0 ? '#D3575B' : '#066A70'}
                  fillOpacity={0.06}
                  stroke="none"
                />
                <text
                  x={800}
                  y={922}
                  textAnchor="middle"
                  fill={wheelchairViolations.length > 0 ? '#A8363B' : '#066A70'}
                  fontFamily="Inter, sans-serif"
                  fontSize={16}
                  fontWeight={700}
                >
                  {wheelchairViolations.length > 0
                    ? `ACCESSIBILITY ALERT (${wheelchairViolations.length} VIOLATION)`
                    : 'FARAH’S CENTRAL ACCESSIBILITY AISLE'}
                </text>
              </g>

              {/* Warmth Overlay (data-driven from zones + active hour strength) */}
              {overlays.warmth && (
                <g data-overlay="warmth">
                  {heaters.map((heater) => {
                    const pt = heater.point;
                    if (!pt) return null;
                    const strength = getZoneStrengthAtHour(heater, atHour);
                    const radius = (heater.radius ?? 260) * (0.75 + strength * 0.25) * 0.8;
                    return (
                      <g key={heater.id}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={radius}
                          fill="url(#hallHeaterGrad)"
                          opacity={Math.min(1, 0.35 + strength * 0.65)}
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={18}
                          fill="#FF666D"
                          stroke="#2B1A1C"
                          strokeWidth={2}
                        />
                        <text
                          x={pt.x}
                          y={pt.y + 5}
                          textAnchor="middle"
                          fill="#2B1A1C"
                          fontFamily="Inter, sans-serif"
                          fontSize={12}
                          fontWeight={800}
                        >
                          H
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Draught Overlay (derived from configured draught zones + animated flow paths) */}
              {overlays.draught && (
                <g data-overlay="draught">
                  {draughtZones.map((zone) => {
                    if (!zone.polygon || zone.polygon.length < 3) return null;
                    const pointsStr = zone.polygon
                      .map((p) => `${p.x},${p.y}`)
                      .join(' ');
                    return (
                      <polygon
                        key={zone.id}
                        points={pointsStr}
                        fill="var(--st-info-bg)"
                        fillOpacity={0.7}
                        stroke="var(--st-info)"
                        strokeWidth={1.5}
                        strokeDasharray="8 6"
                      />
                    );
                  })}

                  {/* Animated entrance door wind streamlines */}
                  <path
                    d={`M ${VENUE_DOOR_POINT.x} ${VENUE_DOOR_POINT.y} Q 190 800 420 675`}
                    fill="none"
                    stroke="#066A70"
                    strokeWidth={3}
                    strokeLinecap="round"
                    className="hall-floor__draught-flow"
                    opacity={0.75}
                  />
                  <path
                    d={`M ${VENUE_DOOR_POINT.x + 20} ${VENUE_DOOR_POINT.y - 40} Q 210 730 435 760`}
                    fill="none"
                    stroke="#1CFFFF"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    className="hall-floor__draught-flow"
                    opacity={0.85}
                  />

                  {/* Animated open-side winter inflow */}
                  {[280, 460, 640, 820].map((yPos) => (
                    <path
                      key={`open-flow-${yPos}`}
                      d={`M ${VENUE_OPEN_SIDE_X} ${yPos} C 1470 ${yPos - 18}, 1390 ${yPos + 18}, 1310 ${yPos}`}
                      fill="none"
                      stroke="#066A70"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      className="hall-floor__draught-flow"
                      opacity={0.7}
                    />
                  ))}
                </g>
              )}

              {/* Entrance Door & Open Side structural markers (tucked close to table grid for max scale) */}
              <g data-venue-element="entrance-door">
                <rect
                  x={VISUAL_DOOR_X}
                  y={890}
                  width={176}
                  height={40}
                  rx={10}
                  fill="var(--app-panel-2)"
                  stroke="var(--app-line-strong)"
                  strokeWidth={2}
                />
                <text
                  x={VISUAL_DOOR_X + 88}
                  y={915}
                  textAnchor="middle"
                  fill="var(--text-secondary)"
                  fontFamily="Inter, sans-serif"
                  fontSize={15}
                  fontWeight={700}
                >
                  ❄ DOOR (60,930)
                </text>
              </g>

              <g data-venue-element="open-side">
                <line
                  x1={VISUAL_OPEN_SIDE_X}
                  y1={195}
                  x2={VISUAL_OPEN_SIDE_X}
                  y2={915}
                  stroke="var(--app-line-strong)"
                  strokeWidth={5}
                  strokeDasharray="14 8"
                />
                <text
                  x={VISUAL_OPEN_SIDE_X - 18}
                  y={555}
                  textAnchor="middle"
                  fill="var(--text-secondary)"
                  fontFamily="Inter, sans-serif"
                  fontSize={15}
                  fontWeight={700}
                  transform={`rotate(-90 ${VISUAL_OPEN_SIDE_X - 18} 555)`}
                >
                  OPEN WINTER SIDE (x=1560)
                </text>
              </g>

              {/* Accessibility Overlay: route from entrance door into central aisle & 6 accessible tables */}
              {overlays.accessibility && (
                <g data-overlay="accessibility">
                  <path
                    d={`M ${VENUE_DOOR_POINT.x + 60} ${VENUE_DOOR_POINT.y - 10} L 800 920 L 800 260`}
                    fill="none"
                    stroke={wheelchairViolations.length > 0 ? '#D3575B' : '#066A70'}
                    strokeWidth={4}
                    strokeDasharray="10 8"
                    strokeLinecap="round"
                  />
                  {accessibleTables.map((t) => (
                    <line
                      key={`acc-branch-${t.id}`}
                      x1={800}
                      y1={t.y}
                      x2={t.x}
                      y2={t.y}
                      stroke="#066A70"
                      strokeWidth={3}
                      strokeDasharray="5 5"
                    />
                  ))}
                </g>
              )}

              {/* 40 Memoised Round Tables (selected table raised last in paint order) */}
              <g data-venue-element="tables-layer">
                {orderedTables.map((table) => {
                  const slotData = slotsByTable.get(table.id);
                  const dragCompat = dragCompatibilityByTable.get(table.id);
                  const dragStatus: DragTargetStatus = !draggingGuestId
                    ? 'none'
                    : dragCompat?.compatible
                      ? 'compatible'
                      : 'incompatible';

                  return (
                    <HallTableNode
                      key={table.id}
                      table={table}
                      pulseKey={movedTableCue?.id === table.id ? movedTableCue.sequence : undefined}
                      slots={slotData?.slots ?? []}
                      occupiedCount={slotData?.occupiedCount ?? 0}
                      thermal={evaluation.warmthMap.tables[table.id]}
                      violations={violationsByTable.get(table.id) ?? []}
                      selected={selectedTableId === table.id}
                      highlighted={highlightedTableIds.has(table.id)}
                      selectedGuestId={selectedGuestId}
                      relatedGuestIds={relatedGuestIds}
                      dragStatus={dragStatus}
                      isDragOver={dragOverTableId === table.id}
                      onSelect={onSelectTable}
                      onHover={setHoveredTableId}
                      onDragEnterTable={setDragOverTableId}
                      onDragLeaveTable={(id) =>
                        setDragOverTableId((prev) => (prev === id ? null : prev))
                      }
                      onDropOnTable={handleDropOnTable}
                    />
                  );
                })}
              </g>

              {/* Feuds Overlay (rendered above tables for clear visibility) */}
              {overlays.feuds && (
                <g data-overlay="feuds" pointerEvents="none">
                  {feudTethers.map((tether) => {
                    const midX = (tether.x1 + tether.x2) / 2;
                    const midY = (tether.y1 + tether.y2) / 2 - 35;
                    return (
                      <g key={tether.id} data-feud-violated={tether.violated ? 'true' : 'false'}>
                        <path
                          d={`M ${tether.x1} ${tether.y1} Q ${midX} ${midY} ${tether.x2} ${tether.y2}`}
                          fill="none"
                          stroke={tether.violated ? '#D3575B' : '#A8363B'}
                          strokeWidth={2}
                          strokeDasharray={tether.violated ? undefined : '8 6'}
                          opacity={tether.violated ? 1 : 0.72}
                        />
                        {tether.violated && (
                          <circle
                            cx={tether.x1}
                            cy={tether.y1 - 56}
                            r={6}
                            fill="#D3575B"
                            stroke="#2B1A1C"
                            strokeWidth={2}
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              )}
            </svg>

            {/* Table Hover Context Card — shows seated guest names on hover */}
            {hoveredTable && hoveredSlotData && (
              <div className="hall-floor__hover-card" role="status" aria-live="polite">
                <div className="hall-floor__hover-title">
                  <span>{hoveredTable.label ?? hoveredTable.id}</span>
                  <span className="tabular-nums">
                    {hoveredSlotData.occupiedCount}/{hoveredTable.capacity} seated (
                    {hoveredTable.capacity - hoveredSlotData.occupiedCount} open)
                  </span>
                </div>
                <div>
                  <strong>Guests:</strong>{' '}
                  {hoveredSlotData.guestNames.length > 0
                    ? hoveredSlotData.guestNames.join(', ')
                    : 'No guests seated yet'}
                </div>
                <div>
                  <strong>Thermal:</strong>{' '}
                  {hoveredThermal
                    ? hoveredThermal.isInDraught
                      ? `Draught zone (draught ${hoveredThermal.draughtScore}/100, warmth ${hoveredThermal.warmthScore}/100)`
                      : hoveredThermal.isWarm
                        ? `Warm zone (warmth ${hoveredThermal.warmthScore}/100, draught ${hoveredThermal.draughtScore}/100)`
                        : `Sheltered (warmth ${hoveredThermal.warmthScore}/100, draught ${hoveredThermal.draughtScore}/100)`
                    : 'Unavailable'}
                </div>
                <div>
                  <strong>Access:</strong>{' '}
                  {hoveredTable.accessible ? 'Wheelchair accessible (aisle)' : 'Standard table'}
                </div>
                <div>
                  <strong>Families:</strong>{' '}
                  {hoveredSlotData.familyNames.length > 0
                    ? hoveredSlotData.familyNames.slice(0, 3).join(', ') +
                      (hoveredSlotData.familyNames.length > 3
                        ? ` +${hoveredSlotData.familyNames.length - 3} more`
                        : '')
                    : 'None yet'}
                </div>
                {hoveredViolations.length > 0 && (
                  <div style={{ color: 'var(--coral-700)', fontWeight: 700 }}>
                    Violations: {hoveredViolations.map((v) => v.message).join(' ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Legend explaining every colour that can appear on the map */}
          <div className="hall-floor__legend" aria-label="Map legend">
            <span data-tone="neutral">○ OK / Empty</span>
            <span data-tone="warn">○ Attention / Elder</span>
            <span data-tone="bad">● Violation</span>
            <span data-tone="info">○ Wheelchair</span>
            <span data-tone="selected">● Selected</span>
            {overlays.warmth && <span data-tone="warm">● Warm tint</span>}
            {overlays.draught && <span data-tone="draught">┅ Draught tint</span>}
          </div>
        </>
      )}
    </section>
  );
}

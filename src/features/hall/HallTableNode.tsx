import { memo, type DragEvent } from 'react';
import type {
  ConstraintViolation,
  Guest,
  SeatingTable,
  TableThermalProfile,
} from '../../domain/types';
import type { FamilyMeta } from '../../fixtures/demoWedding';
import { isElder, needsWheelchair } from '../../../shared/solver';

export type DragTargetStatus = 'none' | 'compatible' | 'incompatible';

export interface SeatSlotOccupant {
  readonly seat: number;
  readonly guest: Guest | null;
  readonly family?: FamilyMeta;
}

export interface HallTableNodeProps {
  readonly table: SeatingTable;
  readonly slots: readonly SeatSlotOccupant[];
  readonly occupiedCount: number;
  readonly thermal?: TableThermalProfile;
  readonly violations: readonly ConstraintViolation[];
  readonly selected: boolean;
  readonly pulseKey?: number;
  readonly highlighted: boolean;
  readonly selectedGuestId: string | null;
  readonly relatedGuestIds: ReadonlySet<string>;
  readonly dragStatus: DragTargetStatus;
  readonly isDragOver: boolean;
  readonly onSelect: (tableId: string) => void;
  readonly onHover: (tableId: string | null) => void;
  readonly onDragEnterTable: (tableId: string) => void;
  readonly onDragLeaveTable: (tableId: string) => void;
  readonly onDropOnTable: (tableId: string, event: DragEvent<SVGGElement>) => void;
}

const TABLE_RADIUS = 52;
const SEAT_RING_RADIUS = 50;
const SEAT_DOT_RADIUS = 6.5;
const BADGE_RADIUS = 8;

function guestInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    return (parts[0] ?? 'G').slice(0, 2).toUpperCase();
  }
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

function renderFamilyShapeGlyph(
  shape: FamilyMeta['shape'] | undefined,
  cx: number,
  cy: number,
) {
  switch (shape) {
    case 'square':
      return (
        <rect
          x={cx - 2.2}
          y={cy - 2.2}
          width={4.4}
          height={4.4}
          fill="#2B1A1C"
        />
      );
    case 'triangle':
      return (
        <polygon
          points={`${cx},${cy - 2.6} ${cx + 2.5},${cy + 2.2} ${cx - 2.5},${cy + 2.2}`}
          fill="#2B1A1C"
        />
      );
    case 'diamond':
      return (
        <polygon
          points={`${cx},${cy - 2.6} ${cx + 2.5},${cy} ${cx},${cy + 2.6} ${cx - 2.5},${cy}`}
          fill="#2B1A1C"
        />
      );
    default:
      return <circle cx={cx} cy={cy} r={2.2} fill="#2B1A1C" />;
  }
}

export const HallTableNode = memo(function HallTableNode({
  table,
  slots,
  occupiedCount,
  thermal,
  violations,
  selected,
  pulseKey,
  highlighted,
  selectedGuestId,
  relatedGuestIds,
  dragStatus,
  isDragOver,
  onSelect,
  onHover,
  onDragEnterTable,
  onDragLeaveTable,
  onDropOnTable,
}: HallTableNodeProps) {
  const hasViolation = violations.length > 0;
  const isWarm = thermal?.isWarm ?? false;
  const isInDraught = thermal?.isInDraught ?? false;
  const isEmpty = occupiedCount === 0;
  const needsAttention = !hasViolation && !isEmpty && occupiedCount < table.capacity;

  const ringStroke = hasViolation
    ? 'var(--st-bad)'
    : needsAttention
      ? 'var(--st-warn)'
      : 'rgba(43, 26, 28, 0.22)';

  const discStroke = selected ? 'var(--coral-700)' : ringStroke;
  const discStrokeWidth = selected || hasViolation ? 4 : 3;

  const warmthLabel = isInDraught
    ? `Draught zone (${thermal?.draughtScore ?? 0}/100)`
    : isWarm
      ? `Warm zone (${thermal?.warmthScore ?? 0}/100)`
      : 'Sheltered zone';

  const accessibleAria = `${table.label ?? table.id}, ${occupiedCount} of ${table.capacity} seats occupied, ${warmthLabel}${table.accessible ? ', wheelchair accessible' : ''}${hasViolation ? `, ${violations.length} violation(s)` : ''}`;

  return (
    <g
      className="hall-table-node"
      transform={`translate(${table.x}, ${table.y})`}
      role="button"
      tabIndex={0}
      aria-label={accessibleAria}
      aria-pressed={selected}
      data-table-id={table.id}
      data-accessible={table.accessible ? 'true' : 'false'}
      data-warmth-state={isInDraught ? 'draught' : isWarm ? 'warm' : 'neutral'}
      data-drag-status={dragStatus}
      onClick={() => onSelect(table.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(table.id);
        }
      }}
      onMouseEnter={() => onHover(table.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(table.id)}
      onBlur={() => onHover(null)}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect =
          dragStatus === 'incompatible' ? 'none' : 'move';
        onDragEnterTable(table.id);
      }}
      onDragEnter={(event) => {
        event.preventDefault();
        onDragEnterTable(table.id);
      }}
      onDragLeave={() => onDragLeaveTable(table.id)}
      onDrop={(event) => {
        event.preventDefault();
        onDropOnTable(table.id, event);
      }}
      style={{ cursor: 'pointer' }}
    >
      {/* Selection / highlight / drag halo */}
      {(selected || highlighted || dragStatus !== 'none') && (
        <circle
          className="hall-table__halo"
          cx={0}
          cy={0}
          r={TABLE_RADIUS + (isDragOver ? 12 : 8)}
          fill={
            dragStatus === 'incompatible'
              ? 'url(#violationHatch)'
              : 'none'
          }
          stroke={
            dragStatus === 'incompatible'
              ? 'var(--st-bad)'
              : dragStatus === 'compatible'
                ? 'var(--st-info)'
                : selected
                  ? 'rgba(168, 54, 59, 0.24)'
                  : 'var(--st-info)'
          }
          strokeWidth={isDragOver ? 3 : 1.5}
          strokeDasharray={dragStatus !== 'none' ? '6 4' : undefined}
        />
      )}

      {pulseKey !== undefined && (
        <circle
          key={pulseKey}
          className="hall-table-pulse"
          aria-hidden="true"
          r={TABLE_RADIUS + 8}
          fill="none"
          stroke="var(--st-info)"
          strokeWidth={2}
        />
      )}

      <circle
        className="hall-table-hover-ring"
        r={TABLE_RADIUS + 5}
        fill="none"
        stroke="rgba(43, 26, 28, 0.18)"
        strokeWidth={1.5}
      />

      {/* Solid white table disc so aisle band never shows through */}
      <circle
        className="hall-table__disc"
        r={TABLE_RADIUS}
        fill="#FFFFFF"
        stroke={discStroke}
        strokeWidth={discStrokeWidth}
        strokeDasharray={isEmpty && !selected ? '4 3' : undefined}
      />

      {/* Table ID and occupancy — pure SVG user units, crisp & readable inside white disc */}
      <text
        className="hall-table__label"
        x={0}
        y={-4}
        textAnchor="middle"
        fill="#2B1A1C"
        fontFamily="Inter, sans-serif"
        fontSize={22}
        fontWeight={700}
      >
        {table.id}
      </text>
      <text
        className="hall-table__occupancy"
        x={0}
        y={16}
        textAnchor="middle"
        fill="var(--text-secondary)"
        fontFamily="Inter, sans-serif"
        fontSize={15}
        fontWeight={600}
      >
        {occupiedCount}/{table.capacity}
      </text>

      {/* Accessible badge (top-right rim, visible only when Accessibility overlay is on) */}
      {table.accessible && (
        <g
          className="hall-table__badge hall-table__badge--accessible"
          transform="translate(34, -36)"
          aria-hidden="true"
        >
          <circle
            cx={0}
            cy={0}
            r={BADGE_RADIUS}
            fill="#E0F7F7"
            stroke="var(--st-info)"
            strokeWidth={1.6}
          />
          <text
            x={0}
            y={3}
            textAnchor="middle"
            fill="var(--st-info)"
            fontFamily="Inter, sans-serif"
            fontSize={9}
            fontWeight={700}
          >
            ♿
          </text>
        </g>
      )}

      {/* Draught snowflake badge (top-left rim, visible only when Draught overlay is on) */}
      {isInDraught && (
        <g
          className="hall-table__badge hall-table__badge--draught"
          transform="translate(-34, -36)"
          aria-hidden="true"
        >
          <circle
            cx={0}
            cy={0}
            r={BADGE_RADIUS}
            fill="#E0F7F7"
            stroke="var(--st-info)"
            strokeWidth={1.6}
          />
          <text
            x={0}
            y={3}
            textAnchor="middle"
            fill="var(--st-info)"
            fontFamily="Inter, sans-serif"
            fontSize={9}
            fontWeight={700}
          >
            ❄
          </text>
        </g>
      )}

      {/* Violation alert badge (bottom rim, always visible when violated) */}
      {hasViolation && (
        <g
          className="hall-table__badge hall-table__badge--violation"
          transform="translate(0, 36)"
          aria-hidden="true"
        >
          <circle
            cx={0}
            cy={0}
            r={BADGE_RADIUS}
            fill="var(--st-bad)"
            stroke="#FFFFFF"
            strokeWidth={1.4}
          />
          <text
            x={0}
            y={3.2}
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="Inter, sans-serif"
            fontSize={10}
            fontWeight={800}
          >
            !
          </text>
        </g>
      )}

      {/* 10 Distinct Seat Positions around circumference */}
      {slots.map((slot, index) => {
        const angle = (index / Math.max(1, table.capacity)) * Math.PI * 2 - Math.PI / 2;
        const sx = Math.cos(angle) * SEAT_RING_RADIUS;
        const sy = Math.sin(angle) * SEAT_RING_RADIUS;
        const seatId = `${table.id}-S${slot.seat}`;

        if (!slot.guest) {
          return (
            <g key={seatId} data-seat-id={seatId} data-occupied="false">
              <circle
                className="hall-seat__empty"
                cx={sx}
                cy={sy}
                r={SEAT_DOT_RADIUS}
                fill="#FBF7EF"
                stroke="rgba(43, 26, 28, 0.22)"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
            </g>
          );
        }

        const g = slot.guest;
        const isSelectedGuest = g.id === selectedGuestId;
        const isRelated = relatedGuestIds.has(g.id);
        const elder = isElder(g);
        const wc = needsWheelchair(g);
        const late = g.rsvp === 'late';

        const seatStroke = isSelectedGuest
          ? 'var(--coral-700)'
          : wc
            ? 'var(--st-info)'
            : elder
              ? 'var(--st-warn)'
              : 'none';

        const seatStrokeWidth = isSelectedGuest
          ? 2.5
          : wc || elder
            ? 1.5
            : 0;

        const clipId = `seat-clip-${seatId}`;

        return (
          <g
            key={seatId}
            data-seat-id={seatId}
            data-guest-id={g.id}
            data-occupied="true"
            data-related={isRelated ? 'true' : 'false'}
          >
            <clipPath id={clipId}>
              <circle cx={sx} cy={sy} r={SEAT_DOT_RADIUS - 0.4} />
            </clipPath>
            <circle
              className="hall-seat__dot"
              cx={sx}
              cy={sy}
              r={SEAT_DOT_RADIUS}
              fill="#efe9dd"
              stroke={seatStroke}
              strokeWidth={seatStrokeWidth}
            />
            <text
              className="hall-seat__initials"
              x={sx}
              y={sy + 2.3}
              textAnchor="middle"
              fill="#2B1A1C"
              fontFamily="Inter, sans-serif"
              fontSize={6.5}
              fontWeight={600}
              clipPath={`url(#${clipId})`}
              pointerEvents="none"
            >
              {guestInitials(g.name)}
            </text>
            {/* Family polygon/vertex glyph hidden by default; shown only on hover or selected table */}
            <g className="hall-seat__family-glyph" aria-hidden="true">
              {renderFamilyShapeGlyph(
                slot.family?.shape,
                sx + Math.cos(angle) * 8.5,
                sy + Math.sin(angle) * 8.5,
              )}
            </g>
            {/* Late RSVP or Wheelchair micro marker hidden by default to keep map quiet */}
            {(wc || late) && (
              <circle
                className="hall-seat__micro-marker"
                cx={sx + 5}
                cy={sy - 5}
                r={2.4}
                fill={wc ? 'var(--st-info)' : 'var(--coral-700)'}
                stroke="#FFFFFF"
                strokeWidth={0.8}
              />
            )}
          </g>
        );
      })}
    </g>
  );
});

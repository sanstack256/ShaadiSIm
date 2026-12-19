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

const TABLE_RADIUS = 46;
const SEAT_RING_RADIUS = 44;
const SEAT_DOT_RADIUS = 9.5;

function guestInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    return (parts[0] ?? 'G').slice(0, 2).toUpperCase();
  }
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

function familyFill(tint: FamilyMeta['tint'] | undefined): string {
  switch (tint) {
    case 'blush':
      return '#FBBEBF';
    case 'ice':
      return '#B5F5F4';
    default:
      return '#FFFDF8';
  }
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

  const ringStroke = hasViolation
    ? '#D3575B'
    : dragStatus === 'compatible'
      ? '#FF666D'
      : dragStatus === 'incompatible'
        ? '#D3575B'
        : isInDraught
          ? '#066A70'
          : isWarm
            ? '#FF666D'
            : '#C7B8AE';

  const fillFraction = Math.min(1, occupiedCount / Math.max(1, table.capacity));
  const arcRadius = 28;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const arcDashOffset = arcCircumference * (1 - fillFraction);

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
          cx={0}
          cy={0}
          r={TABLE_RADIUS + (isDragOver ? 13 : 9)}
          fill={
            dragStatus === 'compatible'
              ? 'rgba(255, 102, 109, 0.22)'
              : dragStatus === 'incompatible'
                ? 'url(#violationHatch)'
                : selected
                  ? 'rgba(255, 102, 109, 0.16)'
                  : 'rgba(6, 106, 112, 0.14)'
          }
          stroke={
            dragStatus === 'incompatible'
              ? '#D3575B'
              : selected || dragStatus === 'compatible'
                ? '#FF666D'
                : '#066A70'
          }
          strokeWidth={isDragOver ? 3.5 : 2.5}
          strokeDasharray={dragStatus === 'incompatible' ? '6 4' : undefined}
        />
      )}

      {/* Main table disc */}
      <circle
        cx={0}
        cy={0}
        r={TABLE_RADIUS}
        fill={hasViolation ? 'url(#violationHatch)' : '#FFFDF8'}
        stroke={ringStroke}
        strokeWidth={selected ? 6.5 : 5}
      />

      {/* Inner occupancy meter arc */}
      <circle
        cx={0}
        cy={0}
        r={arcRadius}
        fill="none"
        stroke="rgba(43, 26, 28, 0.08)"
        strokeWidth={4}
      />
      <circle
        cx={0}
        cy={0}
        r={arcRadius}
        fill="none"
        stroke={hasViolation ? '#D3575B' : isInDraught ? '#066A70' : '#FF666D'}
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray={arcCircumference}
        strokeDashoffset={arcDashOffset}
        transform="rotate(-90)"
      />

      {/* Table ID and occupancy */}
      <text
        x={0}
        y={-3}
        textAnchor="middle"
        fill="#2B1A1C"
        fontFamily="Inter, sans-serif"
        fontSize="13"
        fontWeight="700"
      >
        {table.id}
      </text>
      <text
        x={0}
        y={13}
        textAnchor="middle"
        fill="#6B5558"
        fontFamily="Inter, sans-serif"
        fontSize="10.5"
        fontWeight="600"
      >
        {occupiedCount}/{table.capacity}
      </text>

      {/* Accessible badge (top-right rim) */}
      {table.accessible && (
        <g transform="translate(26, -30)" aria-hidden="true">
          <circle cx={0} cy={0} r={10} fill="#B5F5F4" stroke="#066A70" strokeWidth={1.6} />
          <text
            x={0}
            y={3.5}
            textAnchor="middle"
            fill="#066A70"
            fontFamily="Inter, sans-serif"
            fontSize="10"
            fontWeight="700"
          >
            ♿
          </text>
        </g>
      )}

      {/* Draught snowflake badge (top-left rim) */}
      {isInDraught && (
        <g transform="translate(-26, -30)" aria-hidden="true">
          <circle cx={0} cy={0} r={10} fill="#B5F5F4" stroke="#066A70" strokeWidth={1.6} />
          <text
            x={0}
            y={3.5}
            textAnchor="middle"
            fill="#066A70"
            fontFamily="Inter, sans-serif"
            fontSize="10.5"
            fontWeight="700"
          >
            ❄
          </text>
        </g>
      )}

      {/* Violation alert badge (bottom rim) */}
      {hasViolation && (
        <g transform="translate(0, 32)" aria-hidden="true">
          <circle cx={0} cy={0} r={10} fill="#D3575B" stroke="#2B1A1C" strokeWidth={1.5} />
          <text
            x={0}
            y={3.5}
            textAnchor="middle"
            fill="#2B1A1C"
            fontFamily="Inter, sans-serif"
            fontSize="11"
            fontWeight="800"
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
                cx={sx}
                cy={sy}
                r={SEAT_DOT_RADIUS - 1}
                fill="#FBF7EF"
                stroke="#6B5558"
                strokeWidth={1.2}
                strokeDasharray="3 2"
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
          ? '#2B1A1C'
          : isRelated
            ? '#066A70'
            : elder
              ? '#A8363B'
              : wc
                ? '#066A70'
                : '#6B5558';

        return (
          <g
            key={seatId}
            data-seat-id={seatId}
            data-guest-id={g.id}
            data-occupied="true"
          >
            <circle
              cx={sx}
              cy={sy}
              r={isSelectedGuest ? SEAT_DOT_RADIUS + 2 : SEAT_DOT_RADIUS}
              fill={late ? '#FF666D' : familyFill(slot.family?.tint)}
              stroke={seatStroke}
              strokeWidth={isSelectedGuest ? 2.6 : elder || wc ? 2 : 1.2}
            />
            <text
              x={sx}
              y={sy + 3}
              textAnchor="middle"
              fill="#2B1A1C"
              fontFamily="Inter, sans-serif"
              fontSize="7.5"
              fontWeight="700"
              pointerEvents="none"
            >
              {guestInitials(g.name)}
            </text>
            {/* Non-colour family shape glyph tucked on outer edge */}
            <g aria-hidden="true">
              {renderFamilyShapeGlyph(
                slot.family?.shape,
                sx + Math.cos(angle) * 9.5,
                sy + Math.sin(angle) * 9.5,
              )}
            </g>
            {/* Late RSVP or Wheelchair micro marker */}
            {(wc || late) && (
              <circle
                cx={sx + 7}
                cy={sy - 7}
                r={3.5}
                fill={wc ? '#066A70' : '#A8363B'}
                stroke="#FFFDF8"
                strokeWidth={1}
              />
            )}
          </g>
        );
      })}
    </g>
  );
});

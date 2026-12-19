import type {
  ConstraintViolation,
  EvaluationResult,
  Guest,
  SeatingTable,
} from '../../domain/types';
import { Button, StatusChip } from '../../components';
import { cn } from '../../utils/cn';
import type { SeatSlotOccupant } from './HallTableNode';

export interface HallListViewProps {
  readonly tables: readonly SeatingTable[];
  readonly slotsByTable: ReadonlyMap<
    string,
    {
      readonly slots: readonly SeatSlotOccupant[];
      readonly occupiedCount: number;
      readonly familyNames: readonly string[];
    }
  >;
  readonly evaluation: EvaluationResult;
  readonly violationsByTable: ReadonlyMap<string, readonly ConstraintViolation[]>;
  readonly selectedTableId: string | null;
  readonly selectedGuest: Guest | null;
  readonly onSelectTable: (tableId: string) => void;
  readonly onSeatSelectedGuestAtTable: (tableId: string) => void;
}

export function HallListView({
  tables,
  slotsByTable,
  evaluation,
  violationsByTable,
  selectedTableId,
  selectedGuest,
  onSelectTable,
  onSeatSelectedGuestAtTable,
}: HallListViewProps) {
  return (
    <div
      className="hall-list-view"
      role="region"
      aria-label="Accessible list view of all 40 wedding tables"
    >
      {tables.map((table) => {
        const data = slotsByTable.get(table.id);
        const thermal = evaluation.warmthMap.tables[table.id];
        const violations = violationsByTable.get(table.id) ?? [];
        const isSelected = selectedTableId === table.id;
        const occupiedCount = data?.occupiedCount ?? 0;

        return (
          <article
            key={table.id}
            className={cn(
              'hall-list-card',
              isSelected && 'hall-list-card--selected',
              violations.length > 0 && 'hall-list-card--violation',
            )}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={() => onSelectTable(table.id)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  textAlign: 'left',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 'var(--t-body)',
                }}
              >
                {table.label ?? table.id}
              </button>
              <span className="tabular-nums" style={{ fontSize: 'var(--t-micro)', fontWeight: 600 }}>
                {occupiedCount}/{table.capacity}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {thermal?.isInDraught ? (
                <StatusChip variant="cold" label={`Draught ${thermal.draughtScore}`} />
              ) : thermal?.isWarm ? (
                <StatusChip variant="warm" label={`Warm ${thermal.warmthScore}`} />
              ) : (
                <StatusChip variant="info" label="Sheltered" />
              )}
              {table.accessible && <StatusChip variant="wheelchair" label="Accessible" />}
              {violations.length > 0 && (
                <StatusChip variant="violation" label={`${violations.length} violation`} />
              )}
            </div>

            <ul className="hall-list-card__seats">
              {(data?.slots ?? []).map((slot) => (
                <li
                  key={`${table.id}-S${slot.seat}`}
                  data-seat-id={`${table.id}-S${slot.seat}`}
                  className="hall-list-card__seat"
                >
                  <strong>S{slot.seat}:</strong> {slot.guest ? slot.guest.name : 'Open'}
                </li>
              ))}
            </ul>

            {selectedGuest && occupiedCount < table.capacity && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onSeatSelectedGuestAtTable(table.id)}
              >
                Seat {selectedGuest.name} here
              </Button>
            )}
          </article>
        );
      })}
    </div>
  );
}

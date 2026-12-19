import { useMemo } from 'react';
import { CheckCircle2, UserMinus, XCircle } from 'lucide-react';
import type {
  EvaluationResult,
  Guest,
  HallZone,
  SeatingPlan,
  SeatingTable,
} from '../../domain/types';
import { Button, Modal, StatusChip } from '../../components';
import { evaluateTableDropCompatibility } from './hallLogic';

export interface MoveGuestModalProps {
  readonly open: boolean;
  readonly guest: Guest | null;
  readonly plan: SeatingPlan;
  readonly guests: readonly Guest[];
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly evaluation: EvaluationResult;
  readonly atHour: number;
  readonly onClose: () => void;
  readonly onConfirmMove: (guestId: string, tableId: string) => void;
  readonly onUnseatGuest: (guestId: string) => void;
}

export function MoveGuestModal({
  open,
  guest,
  plan,
  guests,
  tables,
  zones,
  evaluation,
  atHour,
  onClose,
  onConfirmMove,
  onUnseatGuest,
}: MoveGuestModalProps) {
  const currentSeat = guest ? plan.seats[guest.id] ?? null : null;

  const evaluatedTables = useMemo(() => {
    if (!guest) return [];
    const list = tables.map((table) => {
      const compat = evaluateTableDropCompatibility(
        plan,
        guest.id,
        table,
        guests,
        tables,
        zones,
        atHour,
      );
      const thermal = evaluation.warmthMap.tables[table.id];
      return { table, compat, thermal };
    });

    // Compatible tables first, then warmest first
    list.sort((a, b) => {
      if (a.compat.compatible !== b.compat.compatible) {
        return a.compat.compatible ? -1 : 1;
      }
      return (b.thermal?.warmthScore ?? 0) - (a.thermal?.warmthScore ?? 0);
    });
    return list;
  }, [guest, plan, guests, tables, zones, evaluation.warmthMap.tables, atHour]);

  return (
    <Modal
      open={open && Boolean(guest)}
      onClose={onClose}
      title={guest ? `Move ${guest.name}` : 'Move Guest'}
      description={
        currentSeat
          ? `Currently at ${currentSeat.tableId} (seat ${currentSeat.seat}). Select any constraint-valid table below.`
          : 'Currently unseated. Select any constraint-valid table below.'
      }
      footer={
        <>
          {guest && currentSeat && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<UserMinus size={15} aria-hidden="true" />}
              onClick={() => {
                onUnseatGuest(guest.id);
                onClose();
              }}
            >
              Unseat guest
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      {guest && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-2)',
            maxHeight: 380,
            overflowY: 'auto',
          }}
        >
          {evaluatedTables.map(({ table, compat, thermal }) => {
            const isCurrent = currentSeat?.tableId === table.id;
            return (
              <div
                key={table.id}
                style={{
                  padding: 'var(--space-3)',
                  borderRadius: 'var(--r-input)',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: compat.compatible
                    ? 'var(--bg-page)'
                    : 'rgba(211, 87, 91, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 'var(--space-3)',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>{table.label ?? table.id}</strong>
                    {thermal?.isWarm && <StatusChip variant="warm" label={`Warm ${thermal.warmthScore}`} />}
                    {thermal?.isInDraught && <StatusChip variant="cold" label={`Draught ${thermal.draughtScore}`} />}
                    {table.accessible && <StatusChip variant="wheelchair" label="Accessible" />}
                  </div>
                  <span style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)' }}>
                    {compat.reason}
                  </span>
                </div>

                <Button
                  size="sm"
                  variant={compat.compatible ? 'primary' : 'danger'}
                  disabled={!compat.compatible || isCurrent}
                  leftIcon={
                    compat.compatible ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <XCircle size={14} aria-hidden="true" />
                    )
                  }
                  onClick={() => {
                    onConfirmMove(guest.id, table.id);
                    onClose();
                  }}
                >
                  {isCurrent ? 'Current' : compat.compatible ? 'Place here' : 'Blocked'}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

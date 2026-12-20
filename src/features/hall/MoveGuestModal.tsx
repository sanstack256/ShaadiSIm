import { useCallback, useId, useMemo, useState } from 'react';
import { UserMinus } from 'lucide-react';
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
  const choiceName = useId();
  const [choice, setChoice] = useState<{ guestId: string; tableId: string } | null>(null);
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

  const choices = evaluatedTables.filter(({ table, compat }) => compat.compatible && table.id !== currentSeat?.tableId);
  const selected = (choice?.guestId === guest?.id
    ? choices.find(({ table }) => table.id === choice?.tableId)
    : undefined) ?? choices[0];
  const close = useCallback(() => { setChoice(null); onClose(); }, [onClose]);

  return (
    <Modal appSize="standard"
      open={open && Boolean(guest)}
      onClose={close}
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
              variant="danger"
              size="sm"
              leftIcon={<UserMinus size={15} aria-hidden="true" />}
              onClick={() => {
                onUnseatGuest(guest.id);
                close();
              }}
            >
              Unseat guest
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={close}>
            Cancel
          </Button>
          {guest && <Button size="md" disabled={!selected} onClick={() => {
            if (!selected) return;
            onConfirmMove(guest.id, selected.table.id);
            close();
          }}>Move {guest.name}</Button>}
        </>
      }
    >
      {guest && <div className="move-guest-choices" role="radiogroup" aria-label="Table choices">
        {evaluatedTables.map(({ table, compat }) => {
          const current = currentSeat?.tableId === table.id;
          const checked = selected?.table.id === table.id;
          return <label key={table.id} className="move-guest-choice" data-selected={checked}>
            <input type="radio" name={choiceName} value={table.id} checked={checked}
              disabled={!compat.compatible || current}
              onChange={() => setChoice({ guestId: guest.id, tableId: table.id })} />
            <span className="move-guest-choice__copy">
              <strong>{table.label ?? table.id}</strong><span>{compat.reason}</span>
            </span>
            <StatusChip variant={current ? 'info' : compat.compatible ? 'valid' : 'violation'}
              label={current ? 'Current' : compat.compatible ? 'Available' : 'Blocked'} />
          </label>;
        })}
      </div>}
    </Modal>
  );
}

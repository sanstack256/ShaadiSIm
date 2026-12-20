import { Cloud, RotateCcw } from 'lucide-react';
import type { HallZone } from '../../domain/types';
import { appEnv } from '../../config/env';
import { Button, Modal, StatusChip } from '../../components';

export interface HallSettingsModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly fixtureLabel: string;
  readonly seed: number;
  readonly zones: readonly HallZone[];
  readonly undoDepth: number;
  readonly historyLimit: number;
  readonly onResetDemo: () => void;
}

export function HallSettingsModal({
  open,
  onClose,
  fixtureLabel,
  seed,
  zones,
  undoDepth,
  historyLimit,
  onResetDemo,
}: HallSettingsModalProps) {
  return (
    <Modal appSize="standard"
      open={open}
      onClose={onClose}
      title="Hall Settings & Venue Configuration"
      description="Inspect dataset provenance, evening schedule parameters, history depth, and AWS backend connection."
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RotateCcw size={15} aria-hidden="true" />}
            onClick={() => {
              onResetDemo();
              onClose();
            }}
          >
            Reset Sample Wedding
          </Button>
          <Button variant="primary" size="sm" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', fontSize: 'var(--t-small)' }}>
        <div
          style={{
            padding: 'var(--space-3)',
            borderRadius: 'var(--r-input)',
            backgroundColor: 'var(--bg-page)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong>Active Dataset</strong>
            <StatusChip variant="info" label="Synthetic Sample Data" />
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--t-micro)' }}>
            {fixtureLabel} (reproducible seed: <code>{seed}</code>). Sample
            guest data is synthetic and strictly separated from persistent AWS
            records.
          </p>
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--t-micro)' }}>
            Undo history entries: <strong>{undoDepth}</strong> / {historyLimit}
          </p>
        </div>

        <div
          style={{
            padding: 'var(--space-3)',
            borderRadius: 'var(--r-input)',
            backgroundColor: 'var(--bg-page)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Cloud size={15} aria-hidden="true" />
              AWS Backend Integration
            </strong>
            <StatusChip
              variant={appEnv.isApiConfigured ? 'valid' : 'info'}
              label={appEnv.isApiConfigured ? 'API Configured' : 'Local Evaluation Mode'}
            />
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--t-micro)' }}>
            {appEnv.apiBaseUrl
              ? `Configured endpoint: ${appEnv.apiBaseUrl}`
              : 'Manual moves use the shared deterministic solver locally. Authoritative Auto-seat and Late RSVP workflows connect to AWS Step Functions in Stage 3.'}
          </p>
        </div>

        <div>
          <strong>Configured Environmental Schedules (Model Index 0–1)</strong>
          <ul
            style={{
              margin: '8px 0 0',
              paddingLeft: 18,
              fontSize: 'var(--t-micro)',
              color: 'var(--text-secondary)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            {zones
              .filter((z) => z.kind !== 'aisle')
              .map((zone) => (
                <li key={zone.id}>
                  <code>{zone.id}</code> ({zone.kind}):{' '}
                  {zone.schedule
                    ? zone.schedule
                        .map(
                          (slot) =>
                            `${slot.fromHour}:00–${slot.toHour}:00 (${Math.round(slot.strength * 100)}%)`,
                        )
                        .join(', ')
                    : `constant ${Math.round(zone.strength * 100)}%`}
                </li>
              ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}

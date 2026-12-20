import { useEffect, useState } from 'react';
import { Eye, History, ShieldCheck } from 'lucide-react';
import type { PersistedPlanRecord } from '../../domain/types';
import { apiClient } from '../../api/client';
import { Button, Modal, StatusChip } from '../../components';

export interface PlanVersionModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly weddingId: string | null;
  readonly latestVersion: number;
  readonly onInspectVersionLocally: (record: PersistedPlanRecord) => void;
}

export function PlanVersionModal({
  open,
  onClose,
  weddingId,
  latestVersion,
  onInspectVersionLocally,
}: PlanVersionModalProps) {
  const [records, setRecords] = useState<readonly PersistedPlanRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !weddingId || latestVersion < 1 || !apiClient.isConfigured) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    const versionsToLoad = Array.from(
      { length: Math.min(latestVersion, 10) },
      (_, idx) => latestVersion - idx,
    );

    Promise.all(
      versionsToLoad.map((v) =>
        apiClient.getPlanVersion(weddingId, v).catch(() => null),
      ),
    )
      .then((loaded) => {
        if (cancelled) return;
        setRecords(loaded.filter((r): r is PersistedPlanRecord => r !== null));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load plan history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, weddingId, latestVersion]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Persisted Plan Version History"
      description="Every AWS Auto-seat and Late RSVP commit creates a new immutable version in DynamoDB without overwriting previous versions."
      footer={
        <Button variant="primary" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        {!weddingId || latestVersion < 1 ? (
          <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
            No persisted AWS plan versions exist in this session yet. Run Auto-seat (AWS) first to create Plan v1.
          </p>
        ) : loading ? (
          <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
            Loading immutable versions from DynamoDB…
          </p>
        ) : error ? (
          <p role="alert" style={{ fontSize: 'var(--t-small)', color: 'var(--coral-700)' }}>
            {error}
          </p>
        ) : (
          records.map((rec) => (
            <div
              key={rec.plan.version}
              style={{
                padding: 'var(--space-3)',
                borderRadius: 'var(--r-card)',
                border: '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-page)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <History size={15} aria-hidden="true" />
                  <strong>Plan v{rec.plan.version}</strong>
                  {rec.plan.version === latestVersion && (
                    <StatusChip variant="valid" label="Active Latest" />
                  )}
                  <StatusChip
                    variant="warm"
                    label={`Score ${rec.evaluation.score}/100`}
                  />
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Eye size={14} aria-hidden="true" />}
                  onClick={() => {
                    onInspectVersionLocally(rec);
                    onClose();
                  }}
                >
                  Load into Canvas (Undoable)
                </Button>
              </div>
              <div style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)' }}>
                Parent v{rec.parentVersion} · Execution <code>{rec.executionId}</code> ·{' '}
                {Object.keys(rec.plan.seats).length} seated ·{' '}
                {rec.existingMovedCount !== undefined
                  ? `${rec.existingMovedCount} existing guest(s) moved`
                  : 'Full Auto-seat plan'}
              </div>
              {rec.diff && rec.diff.length > 0 && (
                <div style={{ fontSize: 'var(--t-micro)', color: 'var(--text-primary)' }}>
                  <ShieldCheck size={12} aria-hidden="true" /> Changes:{' '}
                  {rec.diff
                    .slice(0, 4)
                    .map(
                      (m) =>
                        `${m.guestName} (${m.fromTableId ?? 'New'} → ${m.toTableId})`,
                    )
                    .join('; ')}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}

import { useEffect, useState } from 'react';
import { Eye, History, RotateCcw, ShieldCheck } from 'lucide-react';
import type { PersistedPlanRecord } from '../../domain/types';
import { apiClient } from '../../api/client';
import { Button, Modal, StatusChip } from '../../components';

export interface PlanVersionModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly weddingId: string | null;
  readonly latestVersion: number;
  readonly onInspectVersionLocally: (record: PersistedPlanRecord) => void;
  readonly onRestoreVersionAsNew?: (sourceVersion: number) => Promise<void>;
}

export function PlanVersionModal({
  open,
  onClose,
  weddingId,
  latestVersion,
  onInspectVersionLocally,
  onRestoreVersionAsNew,
}: PlanVersionModalProps) {
  const [records, setRecords] = useState<readonly PersistedPlanRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRestoreVersion, setConfirmRestoreVersion] = useState<number | null>(
    null,
  );
  const [restoringVersion, setRestoringVersion] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !weddingId || latestVersion < 1 || !apiClient.isConfigured) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setConfirmRestoreVersion(null);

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

  const handleConfirmRestore = async (sourceVersion: number) => {
    if (!onRestoreVersionAsNew) return;
    setRestoringVersion(sourceVersion);
    setError(null);
    try {
      await onRestoreVersionAsNew(sourceVersion);
      setConfirmRestoreVersion(null);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to restore historical plan version.',
      );
    } finally {
      setRestoringVersion(null);
    }
  };

  return (
    <Modal appSize="wide"
      open={open}
      onClose={onClose}
      title="Persisted Plan Version History"
      description="Every Auto-seat, Late RSVP commit, and historical restore creates a new immutable forward version in DynamoDB without overwriting previous versions."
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
        ) : (
          <>
            {error && (
              <p
                role="alert"
                style={{
                  fontSize: 'var(--t-small)',
                  color: 'var(--coral-700)',
                  fontWeight: 600,
                  margin: 0,
                }}
              >
                {error}
              </p>
            )}

            {records.map((rec) => {
              const isLatest = rec.plan.version === latestVersion;
              const isConfirming = confirmRestoreVersion === rec.plan.version;
              const isRestoring = restoringVersion === rec.plan.version;
              return (
                <div
                  key={rec.plan.version}
                  style={{
                    padding: 'var(--space-3)',
                    borderRadius: 'var(--r-card)',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-page)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <History size={15} aria-hidden="true" />
                      <strong>Plan v{rec.plan.version}</strong>
                      {isLatest && (
                        <StatusChip variant="valid" label="Active Latest" />
                      )}
                      {rec.restoredFromVersion !== undefined && (
                        <StatusChip
                          variant="info"
                          label={`Restored from v${rec.restoredFromVersion}`}
                        />
                      )}
                      <StatusChip
                        variant="warm"
                        label={`Score ${rec.evaluation.score}/100`}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<Eye size={14} aria-hidden="true" />}
                        onClick={() => {
                          onInspectVersionLocally(rec);
                          onClose();
                        }}
                      >
                        Inspect Locally
                      </Button>
                      {!isLatest && onRestoreVersionAsNew && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={restoringVersion !== null}
                          leftIcon={<RotateCcw size={14} aria-hidden="true" />}
                          onClick={() => setConfirmRestoreVersion(rec.plan.version)}
                        >
                          Restore as v{latestVersion + 1}
                        </Button>
                      )}
                    </div>
                  </div>

                  {isConfirming && (
                    <div
                      role="region"
                      aria-label={`Confirm restore of Plan v${rec.plan.version}`}
                      style={{
                        padding: 'var(--space-3)',
                        borderRadius: 'var(--r-input)',
                        backgroundColor: 'rgba(251, 190, 191, 0.3)',
                        border: '1px solid var(--coral-deep)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <p style={{ margin: 0, fontSize: 'var(--t-small)', color: 'var(--ink)' }}>
                        <strong>Confirm immutable forward restore:</strong> Restoring{' '}
                        <strong>Plan v{rec.plan.version}</strong> creates a brand-new{' '}
                        <strong>Plan v{latestVersion + 1}</strong> in DynamoDB after
                        independent hard-constraint validation. Versions v1–v{latestVersion}{' '}
                        remain completely unchanged.
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <Button
                          size="sm"
                          variant="primary"
                          loading={isRestoring}
                          loadingLabel={`Creating Plan v${latestVersion + 1}`}
                          onClick={() => {
                            void handleConfirmRestore(rec.plan.version);
                          }}
                        >
                          Confirm Restore (Create v{latestVersion + 1})
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isRestoring}
                          onClick={() => setConfirmRestoreVersion(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  <div style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)' }}>
                    Parent v{rec.parentVersion} · Execution <code>{rec.executionId}</code> ·{' '}
                    {Object.keys(rec.plan.seats).length} seated ·{' '}
                    {rec.restoredFromVersion !== undefined
                      ? `Forward restore from v${rec.restoredFromVersion}`
                      : rec.existingMovedCount !== undefined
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
              );
            })}
          </>
        )}
      </div>
    </Modal>
  );
}

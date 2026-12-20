import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type {
  CharacterExpression,
  CharacterId,
  Guest,
  GuestNeed,
  HallZone,
  RepairOption,
  RepairStrategyAuditEntry,
  SeatingPlan,
  SeatingTable,
} from '../../domain/types';
import { checkFeasibility } from '../../../shared/solver';
import type { FamilyMeta } from '../../fixtures/demoWedding';
import { CharacterFigure } from '../../characters';
import { Button, Modal, StatusChip } from '../../components';
import { cn } from '../../utils/cn';
import './LateRsvpModal.css';

export type LateRsvpPhase =
  | 'form'
  | 'review'
  | 'submitting'
  | 'running'
  | 'comparing'
  | 'committing'
  | 'failed';

export interface LateRsvpFailureState {
  readonly category:
    | 'INFEASIBLE'
    | 'STALE_REVISION'
    | 'UNAUTHORIZED'
    | 'INVALID_INPUT'
    | 'INFRASTRUCTURE';
  readonly message: string;
  readonly diagnostics?: readonly string[];
}

export interface LateRsvpModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly phase: LateRsvpPhase;
  readonly currentPlan: SeatingPlan;
  readonly persistedVersion: number;
  readonly persistedRevision: number;
  readonly guests: readonly Guest[];
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly families: Readonly<Record<string, FamilyMeta>>;
  readonly atHour: number;
  readonly isApiConfigured: boolean;
  readonly executionId?: string;
  readonly currentStep?: string;
  readonly options: readonly RepairOption[];
  readonly strategyAudit: readonly RepairStrategyAuditEntry[];
  readonly selectedOptionId: string | null;
  readonly previewOptionId: string | null;
  readonly failure: LateRsvpFailureState | null;
  readonly onSubmitRepair: (guest: Guest) => void;
  readonly onSelectOption: (optionId: string) => void;
  readonly onPreviewOption: (option: RepairOption) => void;
  readonly onConfirmCommit: (option: RepairOption) => void;
  readonly onRefreshStalePlan: () => void;
  readonly onResetFlow: () => void;
}

const NEW_FAMILY_SENTINEL = '__new_late_family__';

function sanitizeGuestId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return `late-${slug || 'guest'}-${Date.now().toString(36).slice(-5)}`;
}

function strategyLabel(strategy: RepairOption['strategy']): string {
  switch (strategy) {
    case 'direct_insertion':
      return 'Strategy A · Direct Insertion';
    case 'minimal_swap':
      return 'Strategy B · Minimal Swap';
    case 'local_reshuffle':
      return 'Strategy C · Local Table Reshuffle';
    case 'bounded_rebalance':
      return 'Fallback · Bounded Rebalance';
  }
}

function affectedTableIdsForOption(option: RepairOption): readonly string[] {
  const set = new Set<string>();
  for (const m of option.movedGuests) {
    if (m.fromTableId) set.add(m.fromTableId);
    set.add(m.toTableId);
  }
  return [...set].sort();
}

export function LateRsvpModal({
  open,
  onClose,
  phase,
  currentPlan,
  persistedVersion,
  persistedRevision,
  guests,
  tables,
  zones,
  families,
  atHour,
  isApiConfigured,
  executionId,
  currentStep,
  options,
  strategyAudit,
  selectedOptionId,
  previewOptionId,
  failure,
  onSubmitRepair,
  onSelectOption,
  onPreviewOption,
  onConfirmCommit,
  onRefreshStalePlan,
  onResetFlow,
}: LateRsvpModalProps) {
  const [guestName, setGuestName] = useState('');
  const [familyChoice, setFamilyChoice] = useState<string>('fam-late-sharmas');
  const [newFamilySlug, setNewFamilySlug] = useState('fam-late-arrival');
  const [needs, setNeeds] = useState<ReadonlySet<GuestNeed>>(() => new Set());
  const [keepApartIds, setKeepApartIds] = useState<ReadonlySet<string>>(() => new Set());
  const [keepCloseIds, setKeepCloseIds] = useState<ReadonlySet<string>>(() => new Set());
  const [relSearch, setRelSearch] = useState('');
  const [localReviewStep, setLocalReviewStep] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const familyOptions = useMemo(() => {
    const entries = Object.values(families);
    return entries.sort((a, b) => a.name.localeCompare(b.name));
  }, [families]);

  const searchableGuests = useMemo(() => {
    const q = relSearch.trim().toLowerCase();
    const list = q
      ? guests.filter((g) => g.name.toLowerCase().includes(q))
      : guests.slice(0, 18);
    return list.slice(0, 24);
  }, [guests, relSearch]);

  const resolvedFamilyId =
    familyChoice === NEW_FAMILY_SENTINEL
      ? newFamilySlug.trim().replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 48) ||
        'fam-late-guest'
      : familyChoice;

  const draftGuest: Guest = useMemo(
    () => ({
      id: sanitizeGuestId(guestName || 'guest'),
      name: guestName.trim(),
      familyId: resolvedFamilyId,
      needs: [...needs],
      rsvp: 'late',
      keepApart: [...keepApartIds],
      keepClose: [...keepCloseIds],
    }),
    [guestName, resolvedFamilyId, needs, keepApartIds, keepCloseIds],
  );

  // Fast advisory local feasibility preview (authoritative check still runs in AWS!)
  const advisoryFeasibility = useMemo(() => {
    if (!guestName.trim()) return null;
    return checkFeasibility([...guests, draftGuest], tables, zones, atHour);
  }, [guestName, guests, draftGuest, tables, zones, atHour]);

  const toggleNeed = (need: GuestNeed) => {
    setNeeds((prev) => {
      const next = new Set(prev);
      if (next.has(need)) next.delete(need);
      else next.add(need);
      return next;
    });
  };

  const toggleKeepApart = (id: string) => {
    setKeepApartIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else {
        next.add(id);
        setKeepCloseIds((c) => {
          const copy = new Set(c);
          copy.delete(id);
          return copy;
        });
      }
      return next;
    });
  };

  const toggleKeepClose = (id: string) => {
    setKeepCloseIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else {
        next.add(id);
        setKeepApartIds((a) => {
          const copy = new Set(a);
          copy.delete(id);
          return copy;
        });
      }
      return next;
    });
  };

  const handleProceedToReview = () => {
    const trimmed = guestName.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setValidationError('Enter a guest name between 2 and 80 characters.');
      return;
    }
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(resolvedFamilyId)) {
      setValidationError(
        'Family ID must contain 1–64 letters, numbers, hyphens, or underscores.',
      );
      return;
    }
    setValidationError(null);
    setLocalReviewStep(true);
  };

  const handleDispatch = () => {
    if (!guestName.trim()) {
      setValidationError('Guest name is required.');
      return;
    }
    setValidationError(null);
    onSubmitRepair(draftGuest);
  };

  const selectedOption =
    options.find((o) => o.optionId === selectedOptionId) ?? options[0] ?? null;

  // Context-driven character selection per Section 11
  const headerCharacter: { id: CharacterId; expression: CharacterExpression; caption: string } =
    useMemo(() => {
      if (phase === 'failed') {
        return {
          id: 'gupta-ji',
          expression: 'worried',
          caption: 'Gupta ji flagged a workflow or constraint block. Your saved plan is untouched.',
        };
      }
      if (phase === 'submitting' || phase === 'running' || phase === 'committing') {
        return {
          id: 'gupta-ji',
          expression: 'neutral',
          caption: 'AWS Step Functions is running all three repair strategies on your live plan…',
        };
      }
      if (phase === 'comparing') {
        if (needs.has('wheelchair')) {
          return {
            id: 'farah',
            expression: 'happy',
            caption: 'Farah verified accessible seating options. Preview before committing.',
          };
        }
        if (needs.has('elder') || needs.has('warm')) {
          return {
            id: 'kamla-dadi',
            expression: 'happy',
            caption: 'Kamla Dadi checked warmth and draught safety for the proposed seats.',
          };
        }
        if (keepApartIds.size > 0) {
          return {
            id: 'balbir-uncle',
            expression: 'neutral',
            caption: 'Keep-apart conflicts are strictly enforced across every alternative.',
          };
        }
        return {
          id: 'meera',
          expression: 'happy',
          caption: 'Compare the AWS repair alternatives below. Preview any option on the Hall canvas before confirming.',
        };
      }
      return {
        id: 'late-sharmas',
        expression: 'worried',
        caption: `Adding a late guest to existing Plan v${persistedVersion || currentPlan.version}. Existing valid seats are preserved wherever possible.`,
      };
    }, [phase, needs, keepApartIds.size, persistedVersion, currentPlan.version]);

  const isBusy =
    phase === 'submitting' || phase === 'running' || phase === 'committing';

  return (
    <Modal appSize="wide"
      open={open}
      onClose={onClose}
      title="Late RSVP Minimal-Move Repair"
      description={`Late addition to Plan v${persistedVersion || currentPlan.version} (rev ${persistedRevision || 1}) · Authoritative AWS Step Functions repair`}
      footer={
        <>
          {phase === 'form' && !localReviewStep && (
            <>
              <Button variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<ArrowRight size={15} aria-hidden="true" />}
                onClick={handleProceedToReview}
              >
                Review Late Guest
              </Button>
            </>
          )}

          {phase === 'form' && localReviewStep && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLocalReviewStep(false)}
              >
                Edit Guest
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!isApiConfigured}
                leftIcon={<Sparkles size={15} aria-hidden="true" />}
                onClick={handleDispatch}
              >
                {isApiConfigured
                  ? 'Calculate Repair Options (AWS)'
                  : 'Configure VITE_API_BASE_URL'}
              </Button>
            </>
          )}

          {phase === 'comparing' && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLocalReviewStep(false);
                  onResetFlow();
                }}
              >
                Reject &amp; Edit Guest
              </Button>
              {selectedOption && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<CheckCircle2 size={15} aria-hidden="true" />}
                  onClick={() => onConfirmCommit(selectedOption)}
                >
                  Confirm &amp; Commit Option ({selectedOption.existingMovedCount}{' '}
                  moved)
                </Button>
              )}
            </>
          )}

          {phase === 'failed' && (
            <>
              <Button variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
              {failure?.category === 'STALE_REVISION' && (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<RefreshCw size={15} aria-hidden="true" />}
                  onClick={onRefreshStalePlan}
                >
                  Reload Latest Plan
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setLocalReviewStep(false);
                  onResetFlow();
                }}
              >
                Back to Guest Form
              </Button>
            </>
          )}

          {isBusy && (
            <Button variant="ghost" size="sm" disabled>
              Working on AWS…
            </Button>
          )}
        </>
      }
    >
      <div className="late-rsvp">
        <ol className="late-rsvp__stepper" aria-label="Late RSVP progress">
          {['Guest details', 'Compare repairs', 'Confirm'].map((label, index) => {
            const step = phase === 'committing' ? 2 : phase === 'comparing' || isBusy ? 1 : 0;
            return <li key={label} aria-current={step === index ? 'step' : undefined}>{index + 1}. {label}</li>;
          })}
        </ol>
        {/* Character-guided contextual banner */}
        <div className="late-rsvp__header-strip">
          <CharacterFigure
            characterId={headerCharacter.id}
            expression={headerCharacter.expression}
            size="sm"
            alt={`${headerCharacter.id} guide`}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <StatusChip variant="late" label="Late RSVP Addition" />
              <StatusChip
                variant="info"
                label={`Base Plan v${persistedVersion || currentPlan.version}`}
              />
            </div>
            <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)', margin: 0 }}>
              {headerCharacter.caption}
            </p>
          </div>
        </div>

        {/* PHASE 1: ENTRY FORM */}
        {phase === 'form' && !localReviewStep && (
          <div className="late-rsvp__grid">
            <div className="late-rsvp__field late-rsvp__field--full">
              <label htmlFor="late-guest-name" className="late-rsvp__label">
                Late Guest Full Name
              </label>
              <input
                id="late-guest-name"
                type="text"
                className="late-rsvp__input"
                placeholder="e.g. Mausaji Harish Sharma"
                maxLength={80}
                value={guestName}
                onChange={(e) => {
                  setGuestName(e.target.value);
                  setValidationError(null);
                }}
              />
            </div>

            <div className="late-rsvp__field">
              <label htmlFor="late-guest-family" className="late-rsvp__label">
                Family / Household
              </label>
              <select
                id="late-guest-family"
                className="late-rsvp__select"
                value={familyChoice}
                onChange={(e) => setFamilyChoice(e.target.value)}
              >
                {familyOptions.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
                <option value={NEW_FAMILY_SENTINEL}>+ New Late Household</option>
              </select>
            </div>

            {familyChoice === NEW_FAMILY_SENTINEL && (
              <div className="late-rsvp__field">
                <label htmlFor="late-new-family-id" className="late-rsvp__label">
                  New Household ID
                </label>
                <input
                  id="late-new-family-id"
                  type="text"
                  className="late-rsvp__input"
                  value={newFamilySlug}
                  onChange={(e) => setNewFamilySlug(e.target.value)}
                  placeholder="fam-late-sharmas"
                />
              </div>
            )}

            <div className="late-rsvp__field late-rsvp__field--full">
              <span className="late-rsvp__label">Seating Requirements</span>
              <div className="late-rsvp__checks" role="group" aria-label="Late guest seating needs">
                {(
                  [
                    { key: 'elder', label: 'Elder (avoid draught)' },
                    { key: 'wheelchair', label: 'Wheelchair accessible table' },
                    { key: 'warm', label: 'Prefer warm table' },
                  ] as const
                ).map((item) => {
                  const active = needs.has(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={active}
                      className={cn(
                        'late-rsvp__check-pill',
                        active && 'late-rsvp__check-pill--active',
                      )}
                      onClick={() => toggleNeed(item.key)}
                    >
                      <span>{active ? '✓' : '+'}</span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="late-rsvp__field late-rsvp__field--full">
              <label htmlFor="late-rel-search" className="late-rsvp__label">
                Relationships: Keep Apart (Hard) / Seat With (Keep Close)
              </label>
              <input
                id="late-rel-search"
                type="search"
                className="late-rsvp__input"
                placeholder="Search existing guests to mark keep-apart or seat-with…"
                value={relSearch}
                onChange={(e) => setRelSearch(e.target.value)}
              />
              <div className="late-rsvp__rel-list" aria-label="Relationship guest selector">
                {searchableGuests.map((g) => {
                  const isApart = keepApartIds.has(g.id);
                  const isClose = keepCloseIds.has(g.id);
                  return (
                    <div key={g.id} style={{ display: 'inline-flex', gap: 4 }}>
                      <button
                        type="button"
                        aria-pressed={isApart}
                        className={cn(
                          'late-rsvp__rel-btn',
                          isApart && 'late-rsvp__rel-btn--apart',
                        )}
                        onClick={() => toggleKeepApart(g.id)}
                        title={`Keep apart from ${g.name}`}
                      >
                        ✕ Apart: {g.name}
                      </button>
                      <button
                        type="button"
                        aria-pressed={isClose}
                        className={cn(
                          'late-rsvp__rel-btn',
                          isClose && 'late-rsvp__rel-btn--close',
                        )}
                        onClick={() => toggleKeepClose(g.id)}
                        title={`Seat with ${g.name}`}
                      >
                        ★ With: {g.name}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {validationError && (
              <div
                className="late-rsvp__field late-rsvp__field--full"
                role="alert"
                style={{ color: 'var(--coral-700)', fontWeight: 600, fontSize: 'var(--t-small)' }}
              >
                <AlertTriangle size={15} aria-hidden="true" /> {validationError}
              </div>
            )}
          </div>
        )}

        {/* PHASE 1B: REVIEW BEFORE SUBMIT */}
        {phase === 'form' && localReviewStep && (
          <div className="late-rsvp__review-box">
            <strong>Review Late RSVP Addition Before Submitting to AWS</strong>
            <div>
              <strong>Guest:</strong> {draftGuest.name} (<code>{draftGuest.id}</code>)
            </div>
            <div>
              <strong>Household:</strong>{' '}
              {families[draftGuest.familyId]?.name ?? draftGuest.familyId}
            </div>
            <div>
              <strong>Requirements:</strong>{' '}
              {draftGuest.needs.length > 0 ? draftGuest.needs.join(', ') : 'Standard seating'}
            </div>
            <div>
              <strong>Keep apart (hard):</strong>{' '}
              {draftGuest.keepApart.length > 0
                ? draftGuest.keepApart
                    .map((id) => guests.find((g) => g.id === id)?.name ?? id)
                    .join(', ')
                : 'None'}
            </div>
            <div>
              <strong>Seat with (keep close):</strong>{' '}
              {draftGuest.keepClose.length > 0
                ? draftGuest.keepClose
                    .map((id) => guests.find((g) => g.id === id)?.name ?? id)
                    .join(', ')
                : 'None'}
            </div>

            {advisoryFeasibility && !advisoryFeasibility.feasible && (
              <div
                role="alert"
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--r-input)',
                  backgroundColor: 'rgba(211, 87, 91, 0.14)',
                  border: '1px solid var(--coral-700)',
                  color: 'var(--ink)',
                }}
              >
                <strong>Advisory pre-check warning ({advisoryFeasibility.status}):</strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                  {advisoryFeasibility.diagnostics.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
            )}

            <p style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)', margin: 0 }}>
              Submitting invokes the deployed AWS Step Functions Late RSVP workflow in preview mode.
              Your persisted Plan v{persistedVersion || currentPlan.version} will NOT be modified until you compare options and click Confirm.
            </p>
          </div>
        )}

        {/* PHASE 2: LIVE AWS EXECUTION STATES */}
        {isBusy && (
          <div className="late-rsvp__status-box" role="status" aria-live="polite">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <StatusChip
                variant="info"
                label={
                  phase === 'submitting'
                    ? 'Submitting to AWS API Gateway'
                    : phase === 'committing'
                      ? 'Committing Selected Plan to DynamoDB'
                      : `Step Functions Running (${currentStep ?? 'REPAIRING_LATE_RSVP'})`
                }
              />
              {executionId && <code style={{ fontSize: 'var(--t-micro)' }}>{executionId}</code>}
            </div>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              {phase === 'committing'
                ? 'Verifying optimistic concurrency lock and writing immutable next plan version…'
                : 'Evaluating Direct Insertion, Minimal Swap, and Local Table Reshuffle strategies in AWS Lambda…'}
            </p>
          </div>
        )}

        {/* PHASE 3: COMPARISON OF REAL AWS ALTERNATIVES */}
        {phase === 'comparing' && (
          <div className="late-rsvp__options" aria-label="Late RSVP repair alternatives">
            {executionId && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)' }}>
                  Authoritative AWS Execution: <code>{executionId}</code>
                </span>
                <StatusChip
                  variant="valid"
                  label={`${options.length} distinct valid option${options.length === 1 ? '' : 's'}`}
                />
              </div>
            )}

            {options.map((opt, index) => {
              const isSelected = selectedOption?.optionId === opt.optionId;
              const isPreviewing = previewOptionId === opt.optionId;
              const affectedTables = affectedTableIdsForOption(opt);
              return (
                <article
                  key={opt.optionId}
                  className={cn(
                    'late-rsvp__option-card',
                    isSelected && 'late-rsvp__option-card--selected',
                  )}
                >
                  <div className="late-rsvp__option-head">
                    <div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <strong>{opt.label}</strong>
                        {index === 0 && <StatusChip variant="info" label="Recommended" />}
                        <StatusChip variant="info" label={strategyLabel(opt.strategy)} />
                        {isPreviewing && (
                          <StatusChip variant="warm" label="Previewing on Canvas" />
                        )}
                      </div>
                      <p style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)', margin: '4px 0 0' }}>
                        {opt.explanation.summary}
                      </p>
                    </div>
                    <StatusChip
                      variant="valid"
                      label={`Score ${opt.evaluation.score}/100 (${opt.scoreDelta >= 0 ? `+${opt.scoreDelta}` : opt.scoreDelta})`}
                    />
                  </div>

                  <div className="late-rsvp__metrics">
                    <StatusChip
                      variant={opt.existingMovedCount === 0 ? 'valid' : 'warm'}
                      label={`${opt.existingMovedCount} existing guest${opt.existingMovedCount === 1 ? '' : 's'} moved`}
                    />
                    <details className="late-rsvp__extra"><summary>Details</summary>
                    <StatusChip
                      variant="info"
                      label={`${affectedTables.length} table${affectedTables.length === 1 ? '' : 's'} affected (${affectedTables.join(', ')})`}
                    />
                    <StatusChip
                      variant="valid"
                      label={
                        opt.optimalityGuarantee === 'proven_zero_move_minimum'
                          ? 'Proven 0-move minimum'
                          : 'Bounded search best'
                      }
                    />
                    <StatusChip
                      variant="valid"
                      label="0 hard violations"
                    />
                    </details>
                  </div>

                  {/* Before / After Move Records */}
                  <ul className="late-rsvp__diff-list" aria-label={`Seat changes for ${opt.label}`}>
                    {opt.newGuestAssignments.map((m) => (
                      <li
                        key={`new-${m.guestId}`}
                        className="late-rsvp__diff-item late-rsvp__diff-item--new"
                      >
                        <strong>
                          <UserPlus size={12} aria-hidden="true" /> New Arrival · {m.guestName}: Unseated → {m.toTableId} (Seat #{m.toSeat})
                        </strong>
                        <span style={{ color: 'var(--text-secondary)' }}>{m.reason}</span>
                      </li>
                    ))}
                    {opt.existingGuestsMoved.map((m) => (
                      <li
                        key={`move-${m.guestId}`}
                        className="late-rsvp__diff-item late-rsvp__diff-item--moved"
                      >
                        <strong>
                          Moved · {m.guestName}: {m.fromTableId} (Seat #{m.fromSeat}) → {m.toTableId} (Seat #{m.toSeat})
                        </strong>
                        <span style={{ color: 'var(--text-secondary)' }}>{m.reason}</span>
                      </li>
                    ))}
                    {opt.existingGuestsMoved.length === 0 && (
                      <li className="late-rsvp__diff-item">
                        <span>
                          <ShieldCheck size={12} aria-hidden="true" /> All existing seated guests stay in their exact original seats.
                        </span>
                      </li>
                    )}
                  </ul>

                  <div className="late-rsvp__option-actions">
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Eye size={14} aria-hidden="true" />}
                      onClick={() => onPreviewOption(opt)}
                    >
                      {isPreviewing ? 'Inspecting on Hall' : 'Preview on Hall Canvas'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-pressed={isSelected}
                      onClick={() => onSelectOption(opt.optionId)}
                    >
                      {isSelected ? 'Selected' : 'Select Alternative'}
                    </Button>
                  </div>
                </article>
              );
            })}

            {strategyAudit.length > 0 && (
              <div className="late-rsvp__audit" aria-label="Repair strategy evaluation audit">
                <strong>Strategy transparency log (all three strategies evaluated):</strong>
                <ul>
                  {strategyAudit.map((entry, idx) => (
                    <li key={`${entry.strategy}-${idx}`}>
                      <strong>{entry.strategy}</strong> ({entry.status}): {entry.note}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* PHASE 4: FAILURE / INFEASIBILITY / STALE CONFLICT */}
        {phase === 'failed' && failure && (
          <div className="late-rsvp__status-box" role="alert">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <StatusChip variant="violation" label={failure.category} />
              <strong>Original Plan v{persistedVersion || currentPlan.version} preserved unchanged</strong>
            </div>
            <p style={{ margin: 0 }}>{failure.message}</p>
            {failure.diagnostics && failure.diagnostics.length > 0 && (
              <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                {failure.diagnostics.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

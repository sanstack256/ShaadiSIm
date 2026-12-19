import { ArrowRightLeft } from 'lucide-react';
import type {
  CharacterExpression,
  EvaluationResult,
  Guest,
  SeatingPlan,
  SeatingTable,
} from '../../domain/types';
import { isElder, needsWheelchair } from '../../../shared/solver';
import type { FamilyMeta } from '../../fixtures/demoWedding';
import { CharacterFigure, MeeraCoach, type MeeraCoachAction } from '../../characters';
import {
  Button,
  ProgressBar,
  ProgressRing,
  StatusChip,
} from '../../components';
import { cn } from '../../utils/cn';
import type { HallRuleId, RuleSummaryItem } from './hallLogic';
import './InsightsPanel.css';

export type InsightsTabKey = 'rules' | 'score' | 'why';

export interface InsightsPanelProps {
  readonly activeTab: InsightsTabKey;
  readonly onChangeTab: (tab: InsightsTabKey) => void;
  readonly rules: readonly RuleSummaryItem[];
  readonly activeRuleId: HallRuleId | null;
  readonly onSelectRule: (rule: RuleSummaryItem) => void;
  readonly evaluation: EvaluationResult;
  readonly plan: SeatingPlan;
  readonly guests: readonly Guest[];
  readonly tables: readonly SeatingTable[];
  readonly families: Readonly<Record<string, FamilyMeta>>;
  readonly selectedGuest: Guest | null;
  readonly selectedTable: SeatingTable | null;
  readonly onOpenMoveModal: (guestId: string) => void;
  readonly onSelectGuest: (guestId: string) => void;
  readonly meeraExpression: CharacterExpression;
  readonly meeraMessage: string;
  readonly meeraMenuActions: readonly MeeraCoachAction[];
  readonly recentActionSucceeded: boolean;
}

export function InsightsPanel({
  activeTab,
  onChangeTab,
  rules,
  activeRuleId,
  onSelectRule,
  evaluation,
  plan,
  guests,
  tables,
  families,
  selectedGuest,
  selectedTable,
  onOpenMoveModal,
  onSelectGuest,
  meeraExpression,
  meeraMessage,
  meeraMenuActions,
  recentActionSucceeded,
}: InsightsPanelProps) {
  const elderRule = rules.find((r) => r.id === 'elders-warm');
  const feudRule = rules.find((r) => r.id === 'keep-apart');
  const wcRule = rules.find((r) => r.id === 'wheelchair-access');

  const dadiExpr: CharacterExpression =
    elderRule?.status === 'fail'
      ? 'worried'
      : recentActionSucceeded
        ? 'happy'
        : 'neutral';
  const uncleExpr: CharacterExpression =
    feudRule?.status === 'fail'
      ? 'worried'
      : recentActionSucceeded
        ? 'happy'
        : 'neutral';
  const farahExpr: CharacterExpression =
    wcRule?.status === 'fail'
      ? 'worried'
      : recentActionSucceeded
        ? 'happy'
        : 'neutral';

  const selectedGuestSeat = selectedGuest ? plan.seats[selectedGuest.id] : undefined;
  const selectedGuestTable = selectedGuestSeat
    ? tables.find((t) => t.id === selectedGuestSeat.tableId) ?? null
    : null;
  const inspectedTable = selectedTable ?? selectedGuestTable;
  const inspectedThermal = inspectedTable
    ? evaluation.warmthMap.tables[inspectedTable.id]
    : undefined;
  const inspectedTableOccupants = inspectedTable
    ? guests.filter((g) => plan.seats[g.id]?.tableId === inspectedTable.id)
    : [];
  const inspectedTableViolations = inspectedTable
    ? evaluation.violations.filter((v) => v.tableId === inspectedTable.id)
    : [];

  return (
    <div className="insights-panel">
      <div className="insights-tabs" role="tablist" aria-label="Insights panels">
        {(['rules', 'score', 'why'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`insights-tab-${tab}`}
            aria-selected={activeTab === tab}
            aria-controls={`insights-panel-${tab}`}
            className={cn(
              'insights-tabs__btn',
              activeTab === tab && 'insights-tabs__btn--active',
            )}
            onClick={() => onChangeTab(tab)}
          >
            {tab === 'rules' ? 'Rules' : tab === 'score' ? 'Score' : 'Why?'}
          </button>
        ))}
      </div>

      {/* A. Rules tab */}
      {activeTab === 'rules' && (
        <div
          role="tabpanel"
          id="insights-panel-rules"
          aria-labelledby="insights-tab-rules"
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
        >
          <ul className="insights-rules">
            {rules.map((rule) => {
              const isSelected = activeRuleId === rule.id;
              return (
                <li key={rule.id}>
                  <button
                    type="button"
                    className={cn(
                      'insights-rule-btn',
                      isSelected && 'insights-rule-btn--active',
                    )}
                    aria-pressed={isSelected}
                    onClick={() => onSelectRule(rule)}
                  >
                    <div className="insights-rule-btn__top">
                      <strong style={{ fontSize: 'var(--t-small)' }}>
                        {rule.name}
                      </strong>
                      <StatusChip
                        variant={
                          rule.status === 'fail'
                            ? 'violation'
                            : rule.status === 'warn'
                              ? 'cold'
                              : 'valid'
                        }
                        label={
                          rule.violatedCount > 0
                            ? `${rule.violatedCount} issue${rule.violatedCount === 1 ? '' : 's'}`
                            : `${rule.satisfiedCount}/${rule.totalCount}`
                        }
                      />
                    </div>
                    <span className="insights-rule-btn__summary">
                      {rule.summary}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Character state reaction strip driven strictly by evaluation */}
          <div className="insights-cast-strip" aria-label="Constraint character status">
            <div className="insights-cast-item">
              <CharacterFigure
                characterId="kamla-dadi"
                expression={dadiExpr}
                size="xs"
                alt={`Kamla Dadi (${dadiExpr})`}
              />
              <span>Warmth</span>
            </div>
            <div className="insights-cast-item">
              <CharacterFigure
                characterId="balbir-uncle"
                expression={uncleExpr}
                size="xs"
                alt={`Balbir Uncle (${uncleExpr})`}
              />
              <span>Keep-apart</span>
            </div>
            <div className="insights-cast-item">
              <CharacterFigure
                characterId="farah"
                expression={farahExpr}
                size="xs"
                alt={`Farah (${farahExpr})`}
              />
              <span>Access</span>
            </div>
          </div>
        </div>
      )}

      {/* B. Score tab (strictly driven by evaluatePlan output) */}
      {activeTab === 'score' && (
        <div
          role="tabpanel"
          id="insights-panel-score"
          aria-labelledby="insights-tab-score"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 'var(--space-4)',
          }}
        >
          <ProgressRing
            value={evaluation.score}
            max={100}
            size={132}
            strokeWidth={11}
            label="Overall seating quality score"
            displayText={`${evaluation.score}`}
            caption="/ 100"
          />

          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <ProgressBar
              value={evaluation.subscores.warmth}
              label="Warmth"
              tone="warm"
            />
            <ProgressBar
              value={evaluation.subscores.harmony}
              label="Harmony"
              tone="warm"
            />
            <ProgressBar
              value={evaluation.subscores.accessibility}
              label="Accessibility"
              tone="cold"
            />
            <ProgressBar
              value={evaluation.subscores.togetherness}
              label="Togetherness"
              tone="warm"
            />
            <ProgressBar
              value={evaluation.subscores.warmFairness}
              label="Warm-table fairness"
              tone="warm"
            />
          </div>
        </div>
      )}

      {/* C. Why? tab (evidence-backed explanations strictly from evaluation + model) */}
      {activeTab === 'why' && (
        <div
          role="tabpanel"
          id="insights-panel-why"
          aria-labelledby="insights-tab-why"
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
        >
          {selectedGuest && (
            <div className="insights-why-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong>{selectedGuest.name}</strong>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<ArrowRightLeft size={14} aria-hidden="true" />}
                  onClick={() => onOpenMoveModal(selectedGuest.id)}
                >
                  Move
                </Button>
              </div>
              <p style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)' }}>
                {evaluation.guestExplanations[selectedGuest.id] ??
                  'Explanation unavailable for this guest.'}
              </p>
              <ul className="insights-why-list">
                <li>
                  Family: {families[selectedGuest.familyId]?.name ?? selectedGuest.familyId}
                </li>
                <li>
                  Needs:{' '}
                  {selectedGuest.needs.length > 0
                    ? selectedGuest.needs.join(', ')
                    : 'No special seating needs'}
                </li>
                {selectedGuest.keepApart.length > 0 && (
                  <li>
                    Keep-apart rule: must not share a table with{' '}
                    {selectedGuest.keepApart
                      .map((id) => guests.find((g) => g.id === id)?.name ?? id)
                      .join(', ')}
                    .
                  </li>
                )}
              </ul>
            </div>
          )}

          {inspectedTable ? (
            <div className="insights-why-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong>{inspectedTable.label ?? inspectedTable.id}</strong>
                <span className="tabular-nums" style={{ fontSize: 'var(--t-micro)' }}>
                  {inspectedTableOccupants.length}/{inspectedTable.capacity} seats
                </span>
              </div>
              <ul className="insights-why-list">
                <li>
                  Thermal model (hour {evaluation.warmthMap.atHour}:00):{' '}
                  {inspectedThermal
                    ? `warmth index ${inspectedThermal.warmthScore}/100, draught index ${inspectedThermal.draughtScore}/100 (${
                        inspectedThermal.isInDraught
                          ? 'in draught zone — unsuitable for elders'
                          : inspectedThermal.isWarm
                            ? 'warm zone'
                            : 'sheltered zone'
                      }). Physical °C temperature is not modelled.`
                    : 'Thermal data unavailable.'}
                </li>
                <li>
                  Accessibility:{' '}
                  {inspectedTable.accessible
                    ? 'Tagged accessible along the central aisle.'
                    : 'Standard table (unsuitable for wheelchair users).'}
                </li>
                {inspectedTableViolations.length > 0 ? (
                  inspectedTableViolations.map((v, idx) => (
                    <li key={`${v.code}-${idx}`} style={{ color: 'var(--coral-700)', fontWeight: 600 }}>
                      Violation: {v.message}
                    </li>
                  ))
                ) : (
                  <li>No active hard constraint violations at this table.</li>
                )}
              </ul>

              {inspectedTableOccupants.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                  {inspectedTableOccupants.map((occ) => (
                    <button
                      key={occ.id}
                      type="button"
                      onClick={() => onSelectGuest(occ.id)}
                      style={{
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 8,
                        padding: '3px 8px',
                        backgroundColor:
                          selectedGuest?.id === occ.id
                            ? 'var(--blush)'
                            : 'var(--bg-surface)',
                        color: 'var(--ink)',
                        fontSize: '0.72rem',
                        cursor: 'pointer',
                      }}
                    >
                      {occ.name}
                      {isElder(occ) ? ' · Elder' : ''}
                      {needsWheelchair(occ) ? ' · ♿' : ''}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="insights-why-box">
              <strong>Select a guest or table</strong>
              <p style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)' }}>
                Click any guest in the left panel or any table on the floor plan
                to inspect why they are seated there, thermal indices, and active
                constraint evidence.
              </p>
              <ul className="insights-why-list">
                {evaluation.explanations.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: 'auto' }}>
        <MeeraCoach
          variant="docked"
          expression={meeraExpression}
          message={meeraMessage}
          menuActions={meeraMenuActions}
        />
      </div>
    </div>
  );
}

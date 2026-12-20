import { Accessibility, AlertTriangle, ArrowRightLeft, CheckCircle2, ChevronDown, Ellipsis, Flame, Grid2X2, Snowflake, Swords, Users, XCircle } from 'lucide-react';
import type {
  CharacterExpression,
  EvaluationResult,
  Guest,
  SeatingPlan,
  SeatingTable,
} from '../../domain/types';
import {
  explainGuestPlacement,
  explainTableSuitability,
  isElder,
  needsWheelchair,
} from '../../../shared/solver';
import type { FamilyMeta } from '../../fixtures/demoWedding';
import { CharacterFigure, type MeeraCoachAction } from '../../characters';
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
  const inspectedTableOccupants = inspectedTable
    ? guests.filter((g) => plan.seats[g.id]?.tableId === inspectedTable.id)
    : [];
  const guestExplanation = selectedGuest
    ? explainGuestPlacement(selectedGuest.id, plan, evaluation, guests, tables)
    : null;
  const tableExplanation = inspectedTable
    ? explainTableSuitability(inspectedTable.id, plan, evaluation, guests, tables)
    : null;

  const hardRules = rules.filter((rule) => rule.kind === 'Hard rule');
  const softRules = rules.filter((rule) => rule.kind !== 'Hard rule');
  const passing = hardRules.filter((rule) => rule.status === 'pass').length;
  const scoreTone = hardRules.some((rule) => rule.status === 'fail') ? 'bad' : evaluation.score < 80 ? 'warn' : 'ok';
  const ruleIcons = {
    capacity: Grid2X2, 'elders-warm': Snowflake, 'keep-apart': Swords,
    'wheelchair-access': Accessibility, 'families-together': Users, 'warm-fairness': Flame,
  };

  return (
    <div className="insights-panel">
      <div className="insights-header">
        <h2>Insights</h2>
        <details className="insights-coach">
          <summary aria-label="Meera help menu"><Ellipsis size={20} aria-hidden="true" /></summary>
          <div className="insights-coach__menu">
            <p className="font-note">{meeraMessage}</p>
            {meeraMenuActions.map((action) => <Button key={action.label} variant="ghost" size="sm" onClick={(event) => {
              event.currentTarget.closest('details')?.removeAttribute('open');
              action.onClick();
            }}>{action.label}</Button>)}
          </div>
        </details>
      </div>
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
          <div className="insights-rule-summary">
            <div><strong>Hard rules</strong><span>{passing} of {hardRules.length} passing</span></div>
            <div className="insights-rule-meter" aria-hidden="true">
              {hardRules.map((rule) => <i key={rule.id} data-status={rule.status} />)}
            </div>
            <div><strong>Soft goals</strong><span>{softRules.filter((rule) => rule.status !== 'pass').length} to improve</span></div>
          </div>
          {[
            { label: 'Must-haves', items: hardRules },
            { label: 'Nice-to-haves', items: softRules },
          ].map(({ label, items }) => <section key={label} className="insights-rule-section">
            <h3>{label}</h3>
            <ul className="insights-rules">
              {[...items].sort((a, b) => ['fail', 'warn', 'pass'].indexOf(a.status) - ['fail', 'warn', 'pass'].indexOf(b.status)).map((rule) => {
                const isSelected = activeRuleId === rule.id;
                const Icon = rule.status === 'fail' ? XCircle : rule.status === 'warn' ? AlertTriangle : CheckCircle2;
                const Category = ruleIcons[rule.id] ?? Users;
                return <li key={rule.id}>
                  <button type="button" className={cn('insights-rule-btn', isSelected && 'insights-rule-btn--active')}
                    data-status={rule.status} aria-expanded={isSelected} aria-pressed={isSelected} onClick={() => onSelectRule(rule)}>
                    <Icon className="insights-rule-status" size={20} aria-hidden="true" />
                    <span className="insights-rule-btn__content">
                      <strong><Category size={14} aria-hidden="true" />{rule.name}</strong>
                      <span className="insights-rule-btn__summary">{rule.summary}</span>
                    </span>
                    <StatusChip variant={rule.status === 'fail' ? 'violation' : rule.status === 'warn' ? 'warm' : 'valid'}
                      icon={false} label={rule.violatedCount > 0
                        ? `${rule.violatedCount} issue${rule.violatedCount === 1 ? '' : 's'}` : `${rule.satisfiedCount}/${rule.totalCount}`} />
                    <ChevronDown size={14} aria-hidden="true" />
                  </button>
                </li>;
              })}
            </ul>
          </section>)}

          {/* Character state reaction strip driven strictly by evaluation */}
          <div className="insights-cast-strip" aria-label="Constraint character status">
            <div className="insights-cast-item">
              <CharacterFigure
                characterId="kamla-dadi"
                expression={dadiExpr}
                size="xs"
                alt={`Kamla Dadi (${dadiExpr})`}
              />
            </div>
            <div className="insights-cast-item">
              <CharacterFigure
                characterId="balbir-uncle"
                expression={uncleExpr}
                size="xs"
                alt={`Balbir Uncle (${uncleExpr})`}
              />
            </div>
            <div className="insights-cast-item">
              <CharacterFigure
                characterId="farah"
                expression={farahExpr}
                size="xs"
                alt={`Farah (${farahExpr})`}
              />
            </div>
            <span>Rules guided by Dadi · Balbir uncle · Farah</span>
          </div>
        </div>
      )}

      {/* B. Score tab (strictly driven by evaluatePlan output) */}
      {activeTab === 'score' && (
        <div
          role="tabpanel"
          id="insights-panel-score" data-score-tone={scoreTone}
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
            size={96}
            strokeWidth={8}
            label="Overall seating quality score"
            displayText={`${evaluation.score}`}
            caption="/ 100"
          />

          <div className="insights-score-header">
            <p>Overall plan quality</p>
            {evaluation.hardViolationCount > 0 && (() => {
              const unseatedCount = evaluation.violations.filter(
                (v) => v.code === 'UNSEATED_GUEST',
              ).length;
              const otherHardCount = evaluation.hardViolationCount - unseatedCount;
              const penalty = evaluation.hardViolationCount * 20;
              const reasonText =
                otherHardCount === 0
                  ? `${unseatedCount} unseated ${unseatedCount === 1 ? 'guest' : 'guests'} (−${penalty} penalty). Seat waiting guests to unlock the full score.`
                  : unseatedCount === 0
                    ? `${otherHardCount} hard ${otherHardCount === 1 ? 'violation' : 'violations'} (−${penalty} penalty). Resolve hard rules to unlock the full score.`
                    : `${evaluation.hardViolationCount} hard violations (${unseatedCount} unseated, ${otherHardCount} rule ${otherHardCount === 1 ? 'conflict' : 'conflicts'}; −${penalty} penalty). Resolve them to unlock the full score.`;
              return (
                <p className="insights-score-penalty" role="status">
                  Score capped: {reasonText}
                </p>
              );
            })()}
          </div>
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

          <p
            style={{
              fontSize: 'var(--t-micro)',
              color: 'var(--text-secondary)',
              width: '100%',
            }}
          >
            {evaluation.fairnessDetail.interpretation}
          </p>
        </div>
      )}

      {/* C. Why? tab (evidence-backed explanations strictly from shared/solver/explain.ts) */}
      {activeTab === 'why' && (
        <div
          role="tabpanel"
          id="insights-panel-why"
          aria-labelledby="insights-tab-why"
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
        >
          <p>See why a guest is seated here or what makes a table suitable.</p>
          {selectedGuest && guestExplanation && (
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
                {guestExplanation.summary}
              </p>
              <ul className="insights-why-list">
                <li>
                  Family: {families[selectedGuest.familyId]?.name ?? selectedGuest.familyId}
                </li>
                {guestExplanation.evidence.map((item) => (
                  <li key={item}>{item}</li>
                ))}
                {guestExplanation.unavailable.map((item) => (
                  <li key={item} style={{ color: 'var(--text-secondary)' }}>
                    Unavailable: {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {inspectedTable && tableExplanation ? (
            <div className="insights-why-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong>{inspectedTable.label ?? inspectedTable.id}</strong>
                <span className="tabular-nums" style={{ fontSize: 'var(--t-micro)' }}>
                  {inspectedTableOccupants.length}/{inspectedTable.capacity} seats
                </span>
              </div>
              <ul className="insights-why-list">
                {tableExplanation.evidence.filter((line) => !line.startsWith('Violation')).map((line) => (
                  <li
                    key={line}
                    style={
                      line.startsWith('Violation')
                        ? { color: 'var(--coral-700)', fontWeight: 600 }
                        : undefined
                    }
                  >
                    {line}
                  </li>
                ))}
                {tableExplanation.unavailable.map((line) => (
                  <li key={line} style={{ color: 'var(--text-secondary)' }}>
                    Note: {line}
                  </li>
                ))}
              </ul>

              {tableExplanation.evidence.some((line) => line.startsWith('Violation')) && (
                <details>
                  <summary>Technical details</summary>
                  <ul className="insights-why-list">
                    {tableExplanation.evidence.filter((line) => line.startsWith('Violation')).map((line) => <li key={line}>{line}</li>)}
                  </ul>
                </details>
              )}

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

    </div>
  );
}

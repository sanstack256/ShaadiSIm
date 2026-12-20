import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Flame,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Users,
  Zap,
} from 'lucide-react';
import type { CharacterExpression, EvaluationResult, SeatingPlan, SeatingTable } from '../domain/types';
import {
  BUILTIN_SIMULATOR_SCENARIOS,
  evaluatePlan,
  runChaosSimulation,
  solveSeating,
  type SimulationRepairCandidate,
  type SimulationResult,
  type SimulatorScenarioCategory,
  type SimulatorScenarioDefinition,
} from '../../shared/solver';
import { CharacterFigure } from '../characters';
import { AppNav, Button, Card, StatusChip } from '../components';
import { createDemoWeddingFixture, DEMO_DEFAULT_HOUR } from '../fixtures/demoWedding';
import { cn } from '../utils/cn';
import './SimulatorPage.css';

type PlanViewStage = 'original' | 'disrupted' | 'repaired';

const SEED_OPTIONS = [2026, 2127, 2228] as const;

function categoryLabel(category: SimulatorScenarioCategory): string {
  switch (category) {
    case 'environment':
      return 'Winter Environment';
    case 'late_arrival':
      return 'Late RSVP Rush';
    case 'accessibility':
      return 'Accessibility';
    case 'conflict':
      return 'Keep-Apart Feud';
    case 'capacity':
      return 'Capacity & Tables';
    case 'compound':
      return 'Multi-Disruption';
  }
}

function categoryIcon(category: SimulatorScenarioCategory) {
  switch (category) {
    case 'environment':
      return <Snowflake size={14} aria-hidden="true" />;
    case 'late_arrival':
      return <Users size={14} aria-hidden="true" />;
    case 'accessibility':
      return <ShieldCheck size={14} aria-hidden="true" />;
    case 'conflict':
      return <Flame size={14} aria-hidden="true" />;
    case 'capacity':
      return <AlertTriangle size={14} aria-hidden="true" />;
    case 'compound':
      return <Zap size={14} aria-hidden="true" />;
  }
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

interface MiniFloorMapProps {
  readonly tables: readonly SeatingTable[];
  readonly plan: SeatingPlan;
  readonly evaluation: EvaluationResult;
  readonly affectedTableIds: ReadonlySet<string>;
  readonly movedToTableIds: ReadonlySet<string>;
  readonly stageLabel: string;
}

function SimulatorFloorMap({
  tables,
  plan,
  evaluation,
  affectedTableIds,
  movedToTableIds,
  stageLabel,
}: MiniFloorMapProps) {
  const occupancyByTable = useMemo(() => {
    const counts = new Map<string, number>();
    for (const seat of Object.values(plan.seats)) {
      counts.set(seat.tableId, (counts.get(seat.tableId) ?? 0) + 1);
    }
    return counts;
  }, [plan.seats]);

  const violationTables = useMemo(() => {
    const set = new Set<string>();
    for (const v of evaluation.violations) {
      if (v.tableId) set.add(v.tableId);
    }
    return set;
  }, [evaluation.violations]);

  return (
    <div className="sim-map-wrap">
      <svg
        className="sim-map-svg"
        viewBox="0 0 1600 960"
        role="img"
        aria-label={`Simulated hall floor plan for ${stageLabel}: ${tables.length} tables, ${evaluation.hardViolationCount} hard violations`}
      >
        <rect x="20" y="20" width="1560" height="920" rx="28" fill="#12171C" stroke="rgba(181,245,244,0.2)" strokeWidth="2" />
        {/* Mandap */}
        <rect x="560" y="44" width="480" height="84" rx="20" fill="var(--app-panel)" stroke="var(--app-line-strong)" strokeWidth="2" />
        <text x="800" y="94" textAnchor="middle" fill="#FFFDF8" fontSize="24" fontWeight="700">
          MANDAP
        </text>
        {/* Central Accessibility Aisle */}
        <rect x="742" y="160" width="116" height="740" rx="12" fill="var(--app-panel)" stroke="var(--app-line-strong)" strokeDasharray="10 8" strokeWidth="2" />
        <text x="800" y="924" textAnchor="middle" fill="#B5F5F4" fontSize="18" fontWeight="600">
          ACCESSIBILITY AISLE
        </text>

        {tables.map((table) => {
          const occ = occupancyByTable.get(table.id) ?? 0;
          const thermal = evaluation.warmthMap.tables[table.id];
          const hasViolation = violationTables.has(table.id);
          const isAffected = affectedTableIds.has(table.id);
          const isMovedTo = movedToTableIds.has(table.id);

          const stroke = hasViolation ? 'var(--st-bad)'
            : isMovedTo ? 'var(--st-info-line)'
              : isAffected || occ < table.capacity ? 'var(--st-warn-line)' : 'var(--st-ok-line)';

          return (
            <g key={table.id} transform={`translate(${table.x}, ${table.y})`}>
              <circle
                r="42"
                fill="var(--app-panel)"
                stroke={stroke}
                strokeWidth={2}
                strokeDasharray={occ === 0 ? '4 3' : undefined}
                vectorEffect="non-scaling-stroke"
              />
              {thermal?.isInDraught && <circle cx={-30} cy={-30} r="7" fill="var(--st-info-line)" />}
              {thermal?.isWarm && <circle cx={30} cy={-30} r="7" fill="var(--st-warn-line)" />}
              {table.accessible && (
                <circle r="49" fill="none" stroke="var(--st-info-line)" strokeDasharray="5 5" strokeWidth="1.5" />
              )}
              <text
                y="-4"
                textAnchor="middle"
                fill="#FFFDF8"
                fontSize="18"
                fontWeight="700"
              >
                {table.id}
              </text>
              <text
                y="18"
                textAnchor="middle"
                fill="#B5F5F4"
                fontSize="14"
              >
                {occ}/{table.capacity}
              </text>
              {hasViolation && (
                <text y="-26" textAnchor="middle" fill="#FF666D" fontSize="16" fontWeight="800">
                  !
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="sim-map-legend" aria-label="Floor plan legend">
        <span><i className="sim-dot sim-dot--warm" aria-hidden="true" /> Warm zone</span>
        <span><i className="sim-dot sim-dot--cold" aria-hidden="true" /> Draught zone</span>
        <span><i className="sim-dot sim-dot--violation" aria-hidden="true" /> Hard violation (!)</span>
        <span><i className="sim-dot sim-dot--moved" aria-hidden="true" /> Repaired / changed table</span>
      </div>
    </div>
  );
}

export function SimulatorPage() {
  const navigate = useNavigate();

  // Deterministic, fully valid seated baseline isolated strictly inside Simulator state
  const baseline = useMemo(() => {
    const fixture = createDemoWeddingFixture();
    const confirmedGuests = fixture.guests.filter((g) => g.rsvp === 'confirmed');
    const solved = solveSeating(
      confirmedGuests,
      fixture.tables,
      fixture.zones,
      fixture.seed,
      DEMO_DEFAULT_HOUR,
      1,
      { searchBudget: { maxRestarts: 2, maxLocalSearchIterations: 80 } },
    );
    const plan: SeatingPlan = solved.plan ?? fixture.initialPlan;
    const evaluation = evaluatePlan(
      plan,
      confirmedGuests,
      fixture.tables,
      fixture.zones,
      DEMO_DEFAULT_HOUR,
    );
    return {
      fixtureLabel: fixture.fixtureLabel,
      guests: confirmedGuests,
      tables: fixture.tables,
      zones: fixture.zones,
      plan,
      evaluation,
      atHour: DEMO_DEFAULT_HOUR,
    };
  }, []);

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    BUILTIN_SIMULATOR_SCENARIOS[0]?.id ?? 'door-propped-open',
  );
  const [seed, setSeed] = useState<number>(2026);
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [viewStage, setViewStage] = useState<PlanViewStage>('repaired');
  const [liveStatus, setLiveStatus] = useState<string>('');

  const selectedScenario: SimulatorScenarioDefinition = useMemo(() => {
    const found = BUILTIN_SIMULATOR_SCENARIOS.find(
      (s) => s.id === selectedScenarioId,
    );
    if (found) return found;
    const first = BUILTIN_SIMULATOR_SCENARIOS[0];
    if (!first) {
      throw new Error('BUILTIN_SIMULATOR_SCENARIOS cannot be empty.');
    }
    return first;
  }, [selectedScenarioId]);

  const activeRepairOption: SimulationRepairCandidate | null = useMemo(() => {
    if (!simulation) return null;
    if (selectedOptionId) {
      const match = simulation.repairOptions.find(
        (opt) => opt.optionId === selectedOptionId,
      );
      if (match) return match;
    }
    return simulation.bestRepair;
  }, [simulation, selectedOptionId]);

  const chintuExpression: CharacterExpression = useMemo(() => {
    if (!simulation) return 'neutral';
    if (!simulation.recovered) return 'worried';
    if (viewStage === 'disrupted' && simulation.disruptedEvaluation.hardViolationCount > 0) {
      return 'worried';
    }
    return 'happy';
  }, [simulation, viewStage]);

  const scenarioCharacterExpression: CharacterExpression = useMemo(() => {
    if (!simulation) return 'neutral';
    if (!simulation.recovered) return 'worried';
    if (viewStage === 'disrupted') return 'worried';
    return 'happy';
  }, [simulation, viewStage]);

  const chintuDialogue = useMemo(() => {
    if (!simulation) {
      return `Pick any disruption and press Run Simulation. I'll test your ${baseline.guests.length}-guest plan safely without touching your Hall.`;
    }
    if (!simulation.recovered) {
      return 'Whoa — even the solver cannot fit this without breaking a hard rule! Good thing this is a rehearsal.';
    }
    if (viewStage === 'disrupted') {
      return `${simulation.disruptedEvaluation.hardViolationCount} hard violation(s) triggered! Switch to Repaired Plan to see the recovery.`;
    }
    return `Recovered in ${simulation.runtimeMs.toFixed(1)} ms with ${activeRepairOption?.existingMovedCount ?? 0} existing guest(s) moved and 0 hard violations.`;
  }, [simulation, baseline.guests.length, viewStage, activeRepairOption]);

  const [scenarioChosen, setScenarioChosen] = useState(false);
  const step = simulation ? 3 : scenarioChosen ? 2 : 1;

  const handleRunSimulation = () => {
    const result = runChaosSimulation(
      {
        basePlan: baseline.plan,
        guests: baseline.guests,
        tables: baseline.tables,
        zones: baseline.zones,
        atHour: baseline.atHour,
        seed,
      },
      selectedScenario,
    );
    setSimulation(result);
    setSelectedOptionId(result.bestRepair?.optionId ?? null);
    setViewStage(result.recovered ? 'repaired' : 'disrupted');
    setLiveStatus(result.explanation);
  };

  const runAndShowResults = () => {
    handleRunSimulation();
    requestAnimationFrame(() => {
      document.getElementById('sim-results-heading')?.scrollIntoView?.({
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        block: 'start',
      });
    });
  };

  const handleResetSimulation = () => {
    setSimulation(null);
    setSelectedOptionId(null);
    setViewStage('original');
    setLiveStatus('Simulation reset to original valid baseline snapshot.');
  };

  const activeMapData = useMemo(() => {
    if (!simulation) {
      return {
        tables: baseline.tables,
        plan: baseline.plan,
        evaluation: baseline.evaluation,
        affectedTableIds: new Set<string>(),
        movedToTableIds: new Set<string>(),
        stageLabel: 'Original Valid Baseline',
      };
    }

    const affectedSet = new Set(simulation.affectedTableIds);
    const movedToSet = new Set(
      (activeRepairOption?.movedGuests ?? []).map((m) => m.toTableId),
    );

    if (viewStage === 'original') {
      return {
        tables: baseline.tables,
        plan: simulation.originalPlan,
        evaluation: simulation.originalEvaluation,
        affectedTableIds: affectedSet,
        movedToTableIds: new Set<string>(),
        stageLabel: 'Original Plan (Before Disruption)',
      };
    }
    if (viewStage === 'disrupted' || !activeRepairOption) {
      return {
        tables: simulation.disruptedTables,
        plan: simulation.disruptedPlan,
        evaluation: simulation.disruptedEvaluation,
        affectedTableIds: affectedSet,
        movedToTableIds: new Set<string>(),
        stageLabel: 'Disrupted Plan (After Chaos Event)',
      };
    }
    return {
      tables: simulation.disruptedTables,
      plan: activeRepairOption.plan,
      evaluation: activeRepairOption.evaluation,
      affectedTableIds: affectedSet,
      movedToTableIds: movedToSet,
      stageLabel: `Repaired Plan (${activeRepairOption.label})`,
    };
  }, [simulation, baseline, viewStage, activeRepairOption]);

  return (
    <div className="simulator-shell" data-theme="night" data-surface="app">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>

      <AppNav
        variant="app"
        activeStage="simulator"
        rightSlot={
          <div className="sim-nav-actions">
            <StatusChip variant="cold" label="SIMULATION ONLY · Isolated Sandbox" />
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={15} aria-hidden="true" />}
              onClick={() => navigate('/hall')}
            >
              Back to Hall
            </Button>
          </div>
        }
      />
      <nav className="sim-steps" aria-label="Rehearsal steps">
        <ol>
          {[
            { target: 'sim-scenarios-heading', label: 'Choose a disruption' },
            { target: 'sim-run', label: 'Run it' },
            { target: 'sim-results-heading', label: 'Compare & recover' },
          ].map(({ target, label }, index) => (
            <li key={target}><a href={`#${target}`} aria-current={step === index + 1 ? 'step' : undefined}>
              <span aria-hidden="true">{step > index + 1 ? <CheckCircle2 size={16} /> : index + 1}</span>
              {label}
            </a></li>
          ))}
        </ol>
      </nav>

      <main className="container simulator-main">
        {/* Top Control Room Hero & Safety Guarantee */}
        <section className="simulator-hero" aria-labelledby="sim-heading">
          <div className="simulator-hero__copy">
            <h1 id="sim-heading" className="simulator-title">
              Wedding Chaos Rehearsal Simulator
            </h1>
            <p className="simulator-subtitle">
              Stress-test your winter wedding seating plan against propped-open doors,
              tripped heaters, feuding uncles, table outages, and surprise late arrivals.
              Powered deterministically by the canonical ShaadiSim intelligence engine.
            </p>

            <div className="sim-safety-banner" role="note" title="All disruptions and repairs run strictly on an isolated snapshot copy. Your saved wedding plan in the Hall and DynamoDB is never modified.">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>
                <strong>Simulation Safety Guarantee:</strong> Runs on an isolated copy. Your saved plan is never modified.
              </span>
            </div>

            <div className="sim-badge-row">
              <StatusChip
                variant="valid"
                label={`Baseline · ${baseline.guests.length} seated · Score ${baseline.evaluation.score}/100 · 0 violations`}
              />
            </div>

          </div>

          <Card tone="cold" className="simulator-chintu-panel">
            <CharacterFigure
              characterId="chintu"
              expression={chintuExpression}
              size="xs"
              reduceMotion
            />
            <p className="font-note" title={chintuDialogue}>{chintuDialogue}</p>
            {selectedScenario.characterId !== 'chintu' && (
              <div className="sim-impacted-cast">
                <CharacterFigure
                  characterId={selectedScenario.characterId}
                  expression={scenarioCharacterExpression}
                  size="xs"
                  alt={`Scenario focus character: ${selectedScenario.characterId}`}
                />
                <span>Focus: {selectedScenario.shortLabel}</span>
              </div>
            )}
          </Card>
        </section>

        {/* Scenario Selector Grid */}
        <section aria-labelledby="sim-scenarios-heading" className="sim-section">
          <div className="sim-section__header">
            <h2 id="sim-scenarios-heading" className="sim-section__title">
              1. Choose a disruption
            </h2>
            <p className="sim-section__subtitle">
              Each scenario mutates an isolated copy of the real domain model and runs independent evaluation + repair.
            </p>
          </div>

          <div
            className="sim-scenario-grid"
            role="radiogroup"
            aria-label="Chaos simulation scenarios"
          >
            {BUILTIN_SIMULATOR_SCENARIOS.map((scenario) => {
              const isSelected = scenario.id === selectedScenario.id;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={cn(
                    'sim-scenario-card',
                    isSelected && 'sim-scenario-card--selected',
                  )}
                  onClick={() => { setSelectedScenarioId(scenario.id); setScenarioChosen(true); }}
                >
                  <div className="sim-scenario-card__top">
                    <StatusChip
                      variant={scenario.id === 'infeasible-crowd-surge' ? 'violation' : 'cold'}
                      label={categoryLabel(scenario.category)}
                      icon={categoryIcon(scenario.category)}
                    />
                    {isSelected && <CheckCircle2 aria-label="Selected" size={20} className="sim-scenario-check" />}
                  </div>
                  <h3 className="sim-scenario-card__title">{scenario.title}</h3>
                  <p className="sim-scenario-card__desc">{scenario.summary}</p>
                </button>
              );
            })}
          </div>

          {/* Active Scenario Spec Preview */}
          <div className="sim-spec-card">
            <dl className="sim-spec-grid">
              <div>
                <dt className="sim-spec-label">Triggered Event</dt>
                <dd>{selectedScenario.triggerDescription}</dd>
              </div>
              <div>
                <dt className="sim-spec-label">Expected Solver Behavior</dt>
                <dd>{selectedScenario.expectedBehavior}</dd>
              </div>
              <div>
                <dt className="sim-spec-label">Success Criteria</dt>
                <dd>{selectedScenario.successCriteria}</dd>
              </div>
            </dl>
          </div>
        </section>

            <section className="simulator-controls" id="sim-run" aria-label="Step 2: Run">
              <div className="sim-seed-group" role="group" aria-label="Deterministic simulation seed">
                <span className="sim-seed-label">Seed:</span>
                {SEED_OPTIONS.map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant="secondary"
                    aria-pressed={seed === s}
                    onClick={() => setSeed(s)}
                  >
                    {s}
                  </Button>
                ))}
              </div>

              <Button
                variant="secondary"
                size="md"
                leftIcon={<RotateCcw size={16} aria-hidden="true" />}
                disabled={!simulation}
                onClick={handleResetSimulation}
              >
                Reset Simulation
              </Button>
              <Button
                variant="primary"
                size="md"
                leftIcon={<Play size={16} aria-hidden="true" />}
                onClick={runAndShowResults}
              >
                Run Chaos Simulation
              </Button>

            </section>

        {/* Simulation Results: 3-Way Comparison, Visual Floor Map & Ranked Alternatives */}
        <section aria-labelledby="sim-results-heading" className="sim-section">
          <div className="sim-section__header">
            <h2 id="sim-results-heading" className="sim-section__title">
              3. Compare &amp; recover
            </h2>
            {simulation && (
              <div className="sim-result-badges">
                <StatusChip
                  variant={simulation.recovered ? 'valid' : 'violation'}
                  label={
                    simulation.recovered
                      ? `RECOVERED · ${activeRepairOption?.existingMovedCount ?? 0} existing moved`
                      : 'INFEASIBLE · Original Plan Preserved'
                  }
                />
                <StatusChip
                  variant="cold"
                  label={`Seed ${simulation.seed} · ${simulation.runtimeMs.toFixed(1)} ms`}
                />
              </div>
            )}
          </div>

          {!simulation ? (
            <Card className="sim-empty-results">
              <div className="sim-empty-results__inner">
                <div>
                  <h3>Original Valid Baseline Ready</h3>
                  <p>
                    {baseline.guests.length} confirmed guests seated across{' '}
                    {baseline.tables.length} tables (400 capacity) with{' '}
                    <strong>{baseline.evaluation.hardViolationCount} hard violations</strong>{' '}
                    and score <strong>{baseline.evaluation.score}/100</strong>. Select a
                    scenario above and click <strong>Run Chaos Simulation</strong> to observe
                    live disruption and recovery.
                  </p>
                </div>
                <a className="sim-return" href="#sim-scenarios-heading"><ArrowUp size={16} aria-hidden="true" /> Choose a disruption</a>
              </div>
              <details className="sim-baseline-disclosure">
                <summary>View baseline floor plan</summary>
              <SimulatorFloorMap
                tables={activeMapData.tables}
                plan={activeMapData.plan}
                evaluation={activeMapData.evaluation}
                affectedTableIds={activeMapData.affectedTableIds}
                movedToTableIds={activeMapData.movedToTableIds}
                stageLabel={activeMapData.stageLabel}
              />
              </details>
            </Card>
          ) : (
            <div className="sim-results-stack">
              {/* Recovery Banner */}
              <div
                role={simulation.recovered ? 'status' : 'alert'}
                className={cn(
                  'sim-outcome-banner',
                  simulation.recovered
                    ? 'sim-outcome-banner--ok'
                    : 'sim-outcome-banner--fail',
                )}
              >
                {simulation.recovered ? (
                  <CheckCircle2 size={20} aria-hidden="true" />
                ) : (
                  <ShieldAlert size={20} aria-hidden="true" />
                )}
                <div>
                  <strong>
                    {simulation.recovered
                      ? 'Simulation Recovered — All Hard Constraints Satisfied'
                      : 'Simulation Infeasible — Hard Constraints Cannot Be Satisfied'}
                  </strong>
                  <p>{simulation.explanation}</p>
                  <p className="sim-mutation-note">
                    <strong>Mutation applied:</strong> {simulation.mutationSummary}
                  </p>
                </div>
              </div>

              {/* 3-Column Metrics Comparison: Original vs Disrupted vs Repaired */}
              <div className="sim-compare-grid">
                <Card compact className="sim-metric-card">
                  <StatusChip variant="info" label="Original Plan" />
                  <div className="sim-metric-score">
                    {simulation.originalEvaluation.score}
                    <span>/100</span>
                  </div>
                  <ul className="sim-metric-list">
                    <li>Hard violations: <strong>{simulation.originalEvaluation.hardViolationCount}</strong></li>
                    <li>Warmth: <strong>{simulation.originalEvaluation.subscores.warmth}</strong></li>
                    <li>Harmony: <strong>{simulation.originalEvaluation.subscores.harmony}</strong></li>
                    <li>Accessibility: <strong>{simulation.originalEvaluation.subscores.accessibility}</strong></li>
                    <li>Togetherness: <strong>{simulation.originalEvaluation.subscores.togetherness}</strong></li>
                  </ul>
                </Card>

                <Card compact className="sim-metric-card sim-metric-card--disrupted">
                  <StatusChip
                    variant={
                      simulation.disruptedEvaluation.hardViolationCount > 0
                        ? 'violation'
                        : 'cold'
                    }
                    label="After Disruption"
                  />
                  <div className="sim-metric-score">
                    {simulation.disruptedEvaluation.score}
                    <span>/100</span>
                  </div>
                  <StatusChip variant={simulation.disruptedEvaluation.score < simulation.originalEvaluation.score ? 'violation' : 'valid'}
                    label={formatDelta(simulation.disruptedEvaluation.score - simulation.originalEvaluation.score)} />
                  <ul className="sim-metric-list">
                    <li>
                      Hard violations:{' '}
                      <strong>{simulation.disruptedEvaluation.hardViolationCount}</strong>
                    </li>
                    <li>
                      Warmth: <strong>{simulation.disruptedEvaluation.subscores.warmth}</strong>{' '}
                      ({formatDelta(simulation.disruptedEvaluation.subscores.warmth - simulation.originalEvaluation.subscores.warmth)})
                    </li>
                    <li>
                      Harmony: <strong>{simulation.disruptedEvaluation.subscores.harmony}</strong>
                    </li>
                    <li>
                      Accessibility:{' '}
                      <strong>{simulation.disruptedEvaluation.subscores.accessibility}</strong>
                    </li>
                    <li>
                      Added guests: <strong>{simulation.addedGuests.length}</strong> · Affected tables:{' '}
                      <strong>{simulation.affectedTableIds.length}</strong>
                    </li>
                  </ul>
                </Card>

                <Card compact className="sim-metric-card sim-metric-card--repaired">
                  <StatusChip
                    variant={activeRepairOption ? 'valid' : 'violation'}
                    label={
                      activeRepairOption
                        ? `Repaired (${activeRepairOption.label})`
                        : 'No Valid Repair'
                    }
                  />
                  {activeRepairOption ? (
                    <>
                      <div className="sim-metric-score">
                        {activeRepairOption.evaluation.score}
                        <span>/100</span>
                      </div>
                      <StatusChip variant={activeRepairOption.evaluation.score < simulation.originalEvaluation.score ? 'violation' : 'valid'}
                        label={formatDelta(activeRepairOption.evaluation.score - simulation.originalEvaluation.score)} />
                      <ul className="sim-metric-list">
                        <li>
                          Hard violations:{' '}
                          <strong>{activeRepairOption.evaluation.hardViolationCount}</strong>{' '}
                          (restored {activeRepairOption.rulesRestored})
                        </li>
                        <li>
                          Existing guests moved:{' '}
                          <strong>{activeRepairOption.existingMovedCount}</strong>
                        </li>
                        <li>
                          Warmth: <strong>{activeRepairOption.evaluation.subscores.warmth}</strong>{' '}
                          ({formatDelta(activeRepairOption.warmthDeltaFromOriginal)})
                        </li>
                        <li>
                          Accessibility:{' '}
                          <strong>{activeRepairOption.evaluation.subscores.accessibility}</strong>{' '}
                          ({formatDelta(activeRepairOption.accessibilityDeltaFromOriginal)})
                        </li>
                        <li>
                          Score vs original:{' '}
                          <strong>{formatDelta(activeRepairOption.scoreDeltaFromOriginal)}</strong>
                        </li>
                      </ul>
                    </>
                  ) : (
                    <div className="sim-no-repair">
                      <p>No repair plan can satisfy all hard constraints.</p>
                      <ul>
                        {simulation.diagnostics.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Card>
              </div>

              {/* Ranked Repair Alternatives */}
              {simulation.repairOptions.length > 0 && (
                <Card>
                  <h3 className="sim-subhead">
                    Ranked Recovery Alternatives ({simulation.repairOptions.length} Valid Option
                    {simulation.repairOptions.length === 1 ? '' : 's'})
                  </h3>
                  <div className="sim-options-row" role="group" aria-label="Simulated recovery options">
                    {simulation.repairOptions.map((opt) => {
                      const isChosen = activeRepairOption?.optionId === opt.optionId;
                      return (
                        <button
                          key={opt.optionId}
                          type="button"
                          aria-pressed={isChosen}
                          className={cn(
                            'sim-option-card',
                            isChosen && 'sim-option-card--active',
                          )}
                          onClick={() => {
                            setSelectedOptionId(opt.optionId);
                            setViewStage('repaired');
                          }}
                        >
                          <div className="sim-option-card__head">
                            <strong>{opt.label}</strong>
                            <StatusChip variant="valid" label={`Score ${opt.evaluation.score}/100`} />
                          </div>
                          <p className="sim-option-card__summary">{opt.summary}</p>
                          <div className="sim-option-card__meta">
                            <span>{opt.existingMovedCount} existing moved</span>
                            <span>{opt.rulesRestored} hard rule(s) restored</span>
                            <span>0 hard violations</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Card>
              )}

              {/* Interactive Visual Stage Switcher (Original / Disrupted / Repaired) */}
              <Card>
                <div className="sim-stage-bar">
                  <h3 className="sim-subhead">Visual Plan Comparison</h3>
                  <div className="sim-stage-tabs" role="tablist" aria-label="Simulated plan view stage">
                    {(
                      [
                        { id: 'original', label: 'Original Plan' },
                        {
                          id: 'disrupted',
                          label: `Disrupted (${simulation.disruptedEvaluation.hardViolationCount} violations)`,
                        },
                        {
                          id: 'repaired',
                          label: activeRepairOption
                            ? `Repaired (${activeRepairOption.existingMovedCount} moved)`
                            : 'Repaired (Unavailable)',
                          disabled: !activeRepairOption,
                        },
                      ] as const
                    ).map((tab) => (
                      <Button
                        key={tab.id}
                        role="tab"
                        size="sm"
                        aria-selected={viewStage === tab.id}
                        disabled={'disabled' in tab && tab.disabled}
                        variant="secondary"
                        onClick={() => setViewStage(tab.id)}
                      >
                        {tab.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <SimulatorFloorMap
                  tables={activeMapData.tables}
                  plan={activeMapData.plan}
                  evaluation={activeMapData.evaluation}
                  affectedTableIds={activeMapData.affectedTableIds}
                  movedToTableIds={activeMapData.movedToTableIds}
                  stageLabel={activeMapData.stageLabel}
                />

                {/* Detailed Violations & Move Diffs */}
                <div className="sim-diff-columns">
                  <details>
                    <summary className="sim-subhead">What changed ·
                      Disrupted Hard Violations ({simulation.disruptedEvaluation.violations.length})
                    </summary>
                    {simulation.disruptedEvaluation.violations.length === 0 ? (
                      <p className="sim-muted">
                        No hard constraints were violated — this disruption primarily degraded soft warmth or preference scores.
                      </p>
                    ) : (
                      <ul className="sim-detail-list">
                        {simulation.disruptedEvaluation.violations.slice(0, 10).map((v, idx) => (
                          <li key={`${v.code}-${idx}`}>
                            <StatusChip variant="violation" label={v.code} />{' '}
                            <span>{v.message}</span>
                          </li>
                        ))}
                        {simulation.disruptedEvaluation.violations.length > 10 && (
                          <li className="sim-muted">
                            …and {simulation.disruptedEvaluation.violations.length - 10} additional violation(s).
                          </li>
                        )}
                      </ul>
                    )}
                  </details>

                  <details>
                    <summary className="sim-subhead">What changed ·
                      Seat Changes in Selected Recovery ({activeRepairOption?.movedGuests.length ?? 0})
                    </summary>
                    {!activeRepairOption || activeRepairOption.movedGuests.length === 0 ? (
                      <p className="sim-muted">
                        {activeRepairOption
                          ? 'Zero guest seats changed in this option.'
                          : 'No valid seat changes available (scenario infeasible).'}
                      </p>
                    ) : (
                      <ul className="sim-detail-list">
                        {activeRepairOption.movedGuests.slice(0, 12).map((m) => (
                          <li key={m.guestId}>
                            <strong>{m.guestName}:</strong>{' '}
                            {m.fromTableId
                              ? `${m.fromTableId} (#${m.fromSeat}) → ${m.toTableId} (#${m.toSeat})`
                              : `New Arrival → ${m.toTableId} (#${m.toSeat})`}
                          </li>
                        ))}
                        {activeRepairOption.movedGuests.length > 12 && (
                          <li className="sim-muted">
                            …and {activeRepairOption.movedGuests.length - 12} more seat change(s).
                          </li>
                        )}
                      </ul>
                    )}
                  </details>
                </div>
              </Card>
            </div>
          )}
        </section>
      </main>

      <details className="sim-help">
        <summary>Meera’s rehearsal help</summary>
        <p className="font-note">{!simulation
          ? 'Welcome to Chintu’s Control Room! Test any chaos scenario safely without affecting your saved Hall plan.'
          : simulation.recovered
            ? 'Crisis averted in rehearsal! Return to the Hall anytime to apply real AWS workflows.'
            : 'That surge broke hard capacity rules — good thing we tested it in rehearsal first!'}</p>
        <div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/hall')}>Back to the Hall</Button>
          <Button variant="ghost" size="sm" onClick={() => navigate('/hall?demo=1')}>Open Demo Mode</Button>
          <Button variant="ghost" size="sm" onClick={() => navigate('/')}>Back to Story</Button>
        </div>
      </details>
    </div>
  );
}

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRightLeft,
  Cloud,
  Flame,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PlayCircle,
  Redo2,
  RotateCcw,
  Settings,
  Sparkles,
  Undo2,
  UserPlus,
} from 'lucide-react';
import type { CharacterExpression, Guest } from '../domain/types';
import { buildSymmetricKeepApartMap, evaluatePlan } from '../../shared/solver';
import { appEnv } from '../config/env';
import { ApiClientError, apiClient } from '../api/client';
import { CharacterFigure } from '../characters';
import {
  AppNav,
  Button,
  StatusChip,
  Tooltip,
  useToast,
} from '../components';
import {
  createDemoWeddingFixture,
  DEMO_DEFAULT_HOUR,
} from '../fixtures/demoWedding';
import {
  createPlanHistory,
  DEFAULT_HISTORY_LIMIT,
  planHistoryReducer,
} from '../features/hall/hallHistory';
import {
  proposeManualMove,
  proposeUnseatGuest,
  summarizeRulesFromEvaluation,
  type HallRuleId,
  type RuleSummaryItem,
} from '../features/hall/hallLogic';
import { GuestPanel } from '../features/hall/GuestPanel';
import {
  HallFloorPlan,
  type HallOverlayFlags,
} from '../features/hall/HallFloorPlan';
import {
  InsightsPanel,
  type InsightsTabKey,
} from '../features/hall/InsightsPanel';
import { WarmthTimeline } from '../features/hall/WarmthTimeline';
import { MoveGuestModal } from '../features/hall/MoveGuestModal';
import { HallSettingsModal } from '../features/hall/HallSettingsModal';
import { ArchitectureModal } from '../features/landing/ArchitectureModal';
import { cn } from '../utils/cn';
import './HallPage.css';

interface HallFeedback {
  readonly expression: CharacterExpression;
  readonly message: string;
  readonly succeeded: boolean;
}

interface AwsWorkflowUiState {
  readonly status: 'idle' | 'submitting' | 'running' | 'succeeded' | 'failed';
  readonly executionId?: string;
  readonly currentStep?: string;
  readonly planVersion?: number;
  readonly message?: string;
}

function createIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
}

export function HallPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();

  const isDemoMode = searchParams.get('demo') === '1';

  const fixture = useMemo(() => createDemoWeddingFixture(), []);
  const [history, dispatchHistory] = useReducer(
    planHistoryReducer,
    fixture.initialPlan,
    (initialPlan) => createPlanHistory(initialPlan, DEFAULT_HISTORY_LIMIT),
  );

  const plan = history.present;
  const [atHour, setAtHour] = useState<number>(DEMO_DEFAULT_HOUR);

  // Default active overlays per spec: Warmth & Draught ON; Accessibility & Feuds toggleable
  const [overlays, setOverlays] = useState<HallOverlayFlags>({
    warmth: true,
    draught: true,
    accessibility: false,
    feuds: false,
  });

  const [viewMode, setViewMode] = useState<'canvas' | 'list'>('canvas');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(() => {
    return fixture.initialPlan.seats[fixture.signatureGuestIds.kamlaDadi]?.tableId ?? 'T1';
  });
  const [selectedGuestId, setSelectedGuestId] = useState<string | null>(
    fixture.signatureGuestIds.kamlaDadi,
  );
  const [activeRuleId, setActiveRuleId] = useState<HallRuleId | null>(null);
  const [activeInsightsTab, setActiveInsightsTab] =
    useState<InsightsTabKey>('rules');
  const [draggingGuestId, setDraggingGuestId] = useState<string | null>(null);
  const [moveModalGuestId, setMoveModalGuestId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [architectureOpen, setArchitectureOpen] = useState(false);

  // Collapsible side panels for tablet/mobile or distraction-free canvas focus
  const [guestsPanelOpen, setGuestsPanelOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 960) {
      return false;
    }
    return true;
  });
  const [insightsPanelOpen, setInsightsPanelOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 960) {
      return false;
    }
    return true;
  });

  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [feedback, setFeedback] = useState<HallFeedback>({
    expression: 'neutral',
    message:
      'Drag any guest to a table, or press M to seat them via keyboard. Every move is checked against the live solver.',
    succeeded: false,
  });

  // Authoritative AWS Step Functions Auto-seat workflow state (never mocked)
  const [awsWorkflow, setAwsWorkflow] = useState<AwsWorkflowUiState>({
    status: 'idle',
  });
  const awsWeddingRef = useRef<{ weddingId: string; revision: number } | null>(null);
  const awsInFlightRef = useRef(false);

  // Authoritative local evaluation using shared/solver/evaluate.ts
  const evaluation = useMemo(
    () =>
      evaluatePlan(plan, fixture.guests, fixture.tables, fixture.zones, atHour),
    [plan, fixture.guests, fixture.tables, fixture.zones, atHour],
  );

  const rules = useMemo(
    () =>
      summarizeRulesFromEvaluation(
        evaluation,
        plan,
        fixture.guests,
        fixture.tables,
      ),
    [evaluation, plan, fixture.guests, fixture.tables],
  );

  const guestById = useMemo(
    () => new Map<string, Guest>(fixture.guests.map((g) => [g.id, g])),
    [fixture.guests],
  );
  const keepApartMap = useMemo(
    () => buildSymmetricKeepApartMap(fixture.guests),
    [fixture.guests],
  );

  const selectedGuest = selectedGuestId
    ? guestById.get(selectedGuestId) ?? null
    : null;
  const selectedTable = selectedTableId
    ? fixture.tables.find((t) => t.id === selectedTableId) ?? null
    : null;
  const moveModalGuest = moveModalGuestId
    ? guestById.get(moveModalGuestId) ?? null
    : null;

  // Related guests for selection highlighting (same family + keep-close + keep-apart)
  const relatedGuestIds = useMemo(() => {
    const ids = new Set<string>();
    if (!selectedGuest) return ids;
    for (const g of fixture.guests) {
      if (g.id !== selectedGuest.id && g.familyId === selectedGuest.familyId) {
        ids.add(g.id);
      }
    }
    for (const cid of selectedGuest.keepClose) ids.add(cid);
    const enemies = keepApartMap.get(selectedGuest.id);
    if (enemies) {
      for (const eid of enemies) ids.add(eid);
    }
    return ids;
  }, [selectedGuest, fixture.guests, keepApartMap]);

  // Tables highlighted from selected guest OR clicked rule
  const highlightedTableIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedGuestId) {
      const seat = plan.seats[selectedGuestId];
      if (seat) ids.add(seat.tableId);
    }
    if (activeRuleId) {
      const rule = rules.find((r) => r.id === activeRuleId);
      if (rule) {
        for (const tid of rule.affectedTableIds) ids.add(tid);
      }
    }
    return ids;
  }, [selectedGuestId, plan.seats, activeRuleId, rules]);

  const unseatedLateCount = useMemo(
    () =>
      fixture.guests.filter((g) => g.rsvp === 'late' && !plan.seats[g.id])
        .length,
    [fixture.guests, plan.seats],
  );

  const unseatedTotalCount = useMemo(
    () => fixture.guests.filter((g) => !plan.seats[g.id]).length,
    [fixture.guests, plan.seats],
  );

  const handleManualSeatMove = useCallback(
    (guestId: string, targetTableId: string) => {
      const proposal = proposeManualMove({
        plan,
        guestId,
        targetTableId,
        guests: fixture.guests,
        tables: fixture.tables,
        zones: fixture.zones,
        atHour,
      });

      if (!proposal.allowed || !proposal.nextPlan) {
        setFeedback({
          expression: 'worried',
          message: proposal.reason,
          succeeded: false,
        });
        setLiveAnnouncement(`Move blocked: ${proposal.reason}`);
        notify({
          title: 'Placement blocked by hard rule',
          description: proposal.reason,
          tone: 'warning',
          characterId: proposal.affectedCharacterId,
        });
        return;
      }

      dispatchHistory({ type: 'COMMIT', nextPlan: proposal.nextPlan });
      setSelectedGuestId(guestId);
      setSelectedTableId(targetTableId);
      setActiveRuleId(null);

      const nextScore = proposal.evaluation?.score ?? evaluation.score;
      const summary = `${proposal.reason} Plan score: ${nextScore}/100.`;
      setFeedback({
        expression: 'happy',
        message: summary,
        succeeded: true,
      });
      setLiveAnnouncement(summary);
      notify({
        title: 'Guest seated',
        description: summary,
        tone: 'success',
        characterId: proposal.affectedCharacterId,
      });
    },
    [plan, fixture.guests, fixture.tables, fixture.zones, atHour, evaluation.score, notify],
  );

  const handleUnseatGuest = useCallback(
    (guestId: string) => {
      const guest = guestById.get(guestId);
      if (!guest || !plan.seats[guestId]) return;
      const { nextPlan, evaluation: nextEval } = proposeUnseatGuest({
        plan,
        guestId,
        guests: fixture.guests,
        tables: fixture.tables,
        zones: fixture.zones,
        atHour,
      });
      dispatchHistory({ type: 'COMMIT', nextPlan });
      const msg = `Moved ${guest.name} back to the unseated queue. Score: ${nextEval.score}/100.`;
      setFeedback({
        expression: 'neutral',
        message: msg,
        succeeded: false,
      });
      setLiveAnnouncement(msg);
      notify({
        title: 'Guest unseated',
        description: msg,
        tone: 'info',
        characterId: 'meera',
      });
    },
    [guestById, plan, fixture.guests, fixture.tables, fixture.zones, atHour, notify],
  );

  const handleUndo = useCallback(() => {
    if (history.past.length === 0) return;
    dispatchHistory({ type: 'UNDO' });
    const msg = 'Undid last seating change.';
    setFeedback({
      expression: 'neutral',
      message: msg,
      succeeded: false,
    });
    setLiveAnnouncement(msg);
    notify({ title: msg, tone: 'info', characterId: 'meera' });
  }, [history.past.length, notify]);

  const handleRedo = useCallback(() => {
    if (history.future.length === 0) return;
    dispatchHistory({ type: 'REDO' });
    const msg = 'Redid seating change.';
    setFeedback({
      expression: 'happy',
      message: msg,
      succeeded: true,
    });
    setLiveAnnouncement(msg);
    notify({ title: msg, tone: 'info', characterId: 'meera' });
  }, [history.future.length, notify]);

  const handleResetDemo = useCallback(() => {
    dispatchHistory({ type: 'RESET', plan: fixture.initialPlan });
    setAtHour(DEMO_DEFAULT_HOUR);
    setActiveRuleId(null);
    setSelectedGuestId(fixture.signatureGuestIds.kamlaDadi);
    setSelectedTableId(
      fixture.initialPlan.seats[fixture.signatureGuestIds.kamlaDadi]?.tableId ??
        'T1',
    );
    const msg = 'Reset sample wedding to the initial seeded 8:00 PM plan.';
    setFeedback({
      expression: 'happy',
      message: msg,
      succeeded: true,
    });
    setLiveAnnouncement(msg);
    notify({
      title: 'Sample wedding reset',
      description: msg,
      tone: 'success',
      characterId: 'meera',
    });
  }, [fixture, notify]);

  const handleToggleOverlay = useCallback(
    (key: keyof HallOverlayFlags) => {
      setOverlays((prev) => {
        const next = { ...prev, [key]: !prev[key] };
        const label = key.charAt(0).toUpperCase() + key.slice(1);
        setLiveAnnouncement(
          `${label} overlay ${next[key] ? 'enabled' : 'disabled'}.`,
        );
        return next;
      });
    },
    [],
  );

  const handleSelectGuest = useCallback(
    (guestId: string) => {
      setSelectedGuestId(guestId);
      const seat = plan.seats[guestId];
      if (seat) {
        setSelectedTableId(seat.tableId);
      }
      setActiveInsightsTab('why');
    },
    [plan.seats],
  );

  const handleSelectTable = useCallback((tableId: string) => {
    setSelectedTableId(tableId);
    setActiveInsightsTab('why');
  }, []);

  const handleSelectRule = useCallback((rule: RuleSummaryItem) => {
    setActiveRuleId((prev) => (prev === rule.id ? null : rule.id));
    if (rule.id === 'wheelchair-access') {
      setOverlays((prev) => ({ ...prev, accessibility: true }));
    } else if (rule.id === 'keep-apart') {
      setOverlays((prev) => ({ ...prev, feuds: true }));
    } else if (rule.id === 'elders-warm' || rule.id === 'warm-fairness') {
      setOverlays((prev) => ({ ...prev, warmth: true, draught: true }));
    }
    setLiveAnnouncement(
      `Highlighted rule: ${rule.name}. ${rule.summary}`,
    );
  }, []);

  const handleRunAwsAutoSeat = useCallback(async () => {
    if (!appEnv.isApiConfigured || awsInFlightRef.current) {
      return;
    }

    awsInFlightRef.current = true;
    setAwsWorkflow({
      status: 'submitting',
      currentStep: 'SAVING_WEDDING_AND_DISPATCHING',
      message: 'Authenticating planner session and saving wedding roster to DynamoDB…',
    });

    try {
      await apiClient.ensureSession();

      if (!awsWeddingRef.current) {
        const suffix =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID().slice(0, 8)
            : String(Date.now()).slice(-8);
        awsWeddingRef.current = {
          weddingId: `sharma-verma-${suffix}`,
          revision: 0,
        };
      }

      const { weddingId, revision } = awsWeddingRef.current;
      const saved = await apiClient.saveWedding(weddingId, {
        name: fixture.fixtureLabel,
        expectedRevision: revision,
        tables: fixture.tables,
        zones: fixture.zones,
        guests: fixture.guests,
      });
      awsWeddingRef.current = {
        weddingId: saved.weddingId,
        revision: saved.weddingRevision,
      };

      const idempotencyKey = createIdempotencyKey('autoseat');
      const started = await apiClient.startAutoSeat(
        weddingId,
        { seed: fixture.seed, atHour },
        idempotencyKey,
      );

      setAwsWorkflow({
        status: 'running',
        executionId: started.executionId,
        currentStep: 'STARTING_STEP_FUNCTIONS',
        message: `AWS Step Functions execution ${started.executionId} running parallel solver candidates…`,
      });

      let terminal = await apiClient.getExecution(weddingId, started.executionId);
      const maxPolls = 60;
      for (let i = 0; i < maxPolls; i += 1) {
        if (
          terminal.status === 'SUCCEEDED' ||
          terminal.status === 'FAILED' ||
          terminal.status === 'CONFLICT'
        ) {
          break;
        }
        setAwsWorkflow({
          status: 'running',
          executionId: terminal.executionId,
          currentStep: terminal.currentStep,
          message: `Step Functions stage: ${terminal.currentStep} (${terminal.executionId})`,
        });
        await new Promise((resolve) => setTimeout(resolve, 600));
        terminal = await apiClient.getExecution(weddingId, started.executionId);
      }

      if (terminal.status === 'SUCCEEDED') {
        // Refresh directly from persisted DynamoDB plan version
        const persisted = await apiClient.getLatestPlan(weddingId);
        dispatchHistory({ type: 'COMMIT', nextPlan: persisted.plan });
        const summary = `AWS Auto-seat succeeded (v${persisted.plan.version}, score ${persisted.evaluation.score}/100, exec ${terminal.executionId}).`;
        setAwsWorkflow({
          status: 'succeeded',
          executionId: terminal.executionId,
          currentStep: 'SUCCEEDED',
          planVersion: persisted.plan.version,
          message: summary,
        });
        setFeedback({
          expression: 'happy',
          message: summary,
          succeeded: true,
        });
        setLiveAnnouncement(summary);
        notify({
          title: 'AWS Auto-seat plan persisted',
          description: summary,
          tone: 'success',
          characterId: 'meera',
        });
        return;
      }

      const diagMessage =
        terminal.diagnostics?.[0] ??
        terminal.error ??
        `Workflow ended with status ${terminal.status}.`;
      setAwsWorkflow({
        status: 'failed',
        executionId: terminal.executionId,
        currentStep: terminal.currentStep,
        message: diagMessage,
      });
      setFeedback({
        expression: 'worried',
        message: `AWS Auto-seat ${terminal.status.toLowerCase()}: ${diagMessage}`,
        succeeded: false,
      });
      setLiveAnnouncement(`AWS Auto-seat failed: ${diagMessage}`);
      notify({
        title: `AWS Auto-seat ${terminal.status}`,
        description: diagMessage,
        tone: 'warning',
        characterId: 'gupta-ji',
      });
    } catch (error) {
      const errMsg =
        error instanceof ApiClientError
          ? error.status === 401 || error.status === 403
            ? `Authorization error (${error.status}): ${error.message}`
            : error.message
          : error instanceof Error
            ? error.message
            : 'Unexpected error communicating with AWS backend.';
      setAwsWorkflow({
        status: 'failed',
        message: errMsg,
      });
      setFeedback({
        expression: 'worried',
        message: errMsg,
        succeeded: false,
      });
      setLiveAnnouncement(`AWS Auto-seat error: ${errMsg}`);
      notify({
        title: 'AWS Auto-seat failed',
        description: errMsg,
        tone: 'warning',
        characterId: 'gupta-ji',
      });
    } finally {
      awsInFlightRef.current = false;
    }
  }, [atHour, fixture, notify]);

  const toggleDemoMode = useCallback(() => {
    if (isDemoMode) {
      setSearchParams({});
      notify({
        title: 'Exited Demo Mode',
        description: 'Returned to standard /hall route.',
        tone: 'info',
      });
    } else {
      setSearchParams({ demo: '1' });
      handleResetDemo();
    }
  }, [isDemoMode, setSearchParams, notify, handleResetDemo]);

  // Global keyboard shortcuts: Cmd/Ctrl+Z (Undo), Cmd/Ctrl+Shift+Z / Ctrl+Y (Redo), M (Move selected)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        if (isEditable) return;
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if (event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'y') {
        if (isEditable) return;
        event.preventDefault();
        handleRedo();
        return;
      }

      if (
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'm' &&
        !isEditable &&
        !moveModalGuestId &&
        !settingsOpen &&
        !architectureOpen &&
        selectedGuestId
      ) {
        event.preventDefault();
        setMoveModalGuestId(selectedGuestId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    moveModalGuestId,
    settingsOpen,
    architectureOpen,
    selectedGuestId,
  ]);

  const effectiveMeeraExpression: CharacterExpression = useMemo(() => {
    const hasHardRuleViolation = rules.some(
      (r) => r.kind === 'Hard rule' && r.status === 'fail',
    );
    if (hasHardRuleViolation) return 'worried';
    return feedback.expression;
  }, [rules, feedback.expression]);

  return (
    <div className="hall-page">
      {/* Screen-reader live region for seating changes & constraint alerts */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <AppNav
        activeStage="hall"
        rightSlot={
          <div className="hall-nav-controls">
            <StatusChip
              variant={
                rules.some((r) => r.kind === 'Hard rule' && r.status === 'fail')
                  ? 'violation'
                  : 'warm'
              }
              label={`Score ${evaluation.score}/100`}
            />
            <Button
              variant={isDemoMode ? 'primary' : 'secondary'}
              size="sm"
              leftIcon={<PlayCircle size={15} aria-hidden="true" />}
              onClick={toggleDemoMode}
            >
              {isDemoMode ? 'Exit Demo' : 'Demo Mode'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Open Hall settings"
              leftIcon={<Settings size={15} aria-hidden="true" />}
              onClick={() => setSettingsOpen(true)}
            >
              Settings
            </Button>
          </div>
        }
      />

      <main
        className={cn(
          'hall-workspace',
          !guestsPanelOpen && 'hall-workspace--left-collapsed',
          !insightsPanelOpen && 'hall-workspace--right-collapsed',
        )}
      >
        {/* Left panel: Guest management */}
        {guestsPanelOpen && (
          <aside
            className="hall-side-column hall-side-column--left"
            aria-label="Guest management panel"
          >
            <GuestPanel
              guests={fixture.guests}
              families={fixture.families}
              plan={plan}
              selectedGuestId={selectedGuestId}
              relatedGuestIds={relatedGuestIds}
              onSelectGuest={handleSelectGuest}
              onOpenMoveModal={(gid) => setMoveModalGuestId(gid)}
              onDragStartGuest={(gid) => setDraggingGuestId(gid)}
              onDragEndGuest={() => setDraggingGuestId(null)}
            />
          </aside>
        )}

        {/* Centre column: status banner, SVG floor plan, warmth timeline, action dock */}
        <div className="hall-center">
          <div className="hall-banner">
            <div className="hall-banner__left">
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={guestsPanelOpen}
                aria-label={
                  guestsPanelOpen ? 'Collapse guests panel' : 'Expand guests panel'
                }
                leftIcon={
                  guestsPanelOpen ? (
                    <PanelLeftClose size={15} aria-hidden="true" />
                  ) : (
                    <PanelLeftOpen size={15} aria-hidden="true" />
                  )
                }
                onClick={() => setGuestsPanelOpen((v) => !v)}
              >
                Guests
              </Button>

              <StatusChip
                variant={isDemoMode ? 'warm' : 'valid'}
                label={
                  isDemoMode ? 'Demo Mode (?demo=1)' : 'Sample Wedding (Seed 2026)'
                }
              />

              <span className="hall-banner__summary">
                {fixture.guests.length - unseatedTotalCount}/{fixture.guests.length}{' '}
                seated · {unseatedTotalCount} waiting
              </span>
            </div>

            <div className="hall-banner__right">
              {unseatedLateCount > 0 && (
                <div className="hall-late-callout" title="Late RSVP guests awaiting seats">
                  <CharacterFigure
                    characterId="late-sharmas"
                    expression="worried"
                    size="xs"
                    alt="The Late Sharmas waiting for seats"
                  />
                  <span>{unseatedLateCount} Late Sharmas unseated</span>
                </div>
              )}

              <Tooltip content="Authoritative backend workflows connect via VITE_API_BASE_URL in Stage 3.">
                <StatusChip
                  variant={appEnv.isApiConfigured ? 'valid' : 'info'}
                  label={
                    appEnv.isApiConfigured
                      ? 'API configured'
                      : 'Local solver active'
                  }
                />
              </Tooltip>

              <Button
                variant="ghost"
                size="sm"
                aria-expanded={insightsPanelOpen}
                aria-label={
                  insightsPanelOpen
                    ? 'Collapse insights panel'
                    : 'Expand insights panel'
                }
                rightIcon={
                  insightsPanelOpen ? (
                    <PanelRightClose size={15} aria-hidden="true" />
                  ) : (
                    <PanelRightOpen size={15} aria-hidden="true" />
                  )
                }
                onClick={() => setInsightsPanelOpen((v) => !v)}
              >
                Insights
              </Button>
            </div>
          </div>

          <HallFloorPlan
            tables={fixture.tables}
            zones={fixture.zones}
            guests={fixture.guests}
            families={fixture.families}
            plan={plan}
            evaluation={evaluation}
            atHour={atHour}
            overlays={overlays}
            onToggleOverlay={handleToggleOverlay}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            selectedTableId={selectedTableId}
            onSelectTable={handleSelectTable}
            selectedGuestId={selectedGuestId}
            relatedGuestIds={relatedGuestIds}
            highlightedTableIds={highlightedTableIds}
            draggingGuestId={draggingGuestId}
            onDropGuestOnTable={handleManualSeatMove}
            onSeatSelectedGuestAtTable={(tableId) => {
              if (selectedGuestId) {
                handleManualSeatMove(selectedGuestId, tableId);
              }
            }}
          />

          <WarmthTimeline
            atHour={atHour}
            onChangeHour={setAtHour}
            zones={fixture.zones}
            evaluation={evaluation}
            plan={plan}
            dadiGuestId={fixture.signatureGuestIds.kamlaDadi}
          />

          {/* Real AWS Workflow Execution Status Strip (shown only when an AWS execution runs) */}
          {awsWorkflow.status !== 'idle' && (
            <div
              className="hall-banner"
              role="status"
              aria-live="polite"
              aria-label="AWS Auto-seat execution status"
            >
              <div className="hall-banner__left">
                <CharacterFigure
                  characterId={awsWorkflow.status === 'succeeded' ? 'meera' : 'gupta-ji'}
                  expression={
                    awsWorkflow.status === 'succeeded'
                      ? 'happy'
                      : awsWorkflow.status === 'failed'
                        ? 'worried'
                        : 'neutral'
                  }
                  size="xs"
                  alt="Workflow execution status guide"
                />
                <StatusChip
                  variant={
                    awsWorkflow.status === 'succeeded'
                      ? 'valid'
                      : awsWorkflow.status === 'failed'
                        ? 'violation'
                        : 'info'
                  }
                  label={
                    awsWorkflow.status === 'submitting'
                      ? 'AWS: Submitting'
                      : awsWorkflow.status === 'running'
                        ? `AWS: Running (${awsWorkflow.currentStep ?? 'STEP_FUNCTIONS'})`
                        : awsWorkflow.status === 'succeeded'
                          ? `AWS: Succeeded (v${awsWorkflow.planVersion ?? '?'})`
                          : 'AWS: Failed'
                  }
                />
                <span className="hall-banner__summary">{awsWorkflow.message}</span>
              </div>
              {awsWorkflow.executionId && (
                <code style={{ fontSize: 'var(--t-micro)' }}>
                  {awsWorkflow.executionId}
                </code>
              )}
            </div>
          )}

          {/* Bottom action dock */}
          <section className="hall-dock" aria-label="Hall action dock">
            <div className="hall-dock__group">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Undo2 size={15} aria-hidden="true" />}
                disabled={history.past.length === 0}
                onClick={handleUndo}
                aria-label={`Undo (${history.past.length} available)`}
              >
                Undo{history.past.length > 0 ? ` (${history.past.length})` : ''}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Redo2 size={15} aria-hidden="true" />}
                disabled={history.future.length === 0}
                onClick={handleRedo}
                aria-label={`Redo (${history.future.length} available)`}
              >
                Redo{history.future.length > 0 ? ` (${history.future.length})` : ''}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<ArrowRightLeft size={15} aria-hidden="true" />}
                disabled={!selectedGuest}
                onClick={() => {
                  if (selectedGuest) setMoveModalGuestId(selectedGuest.id);
                }}
              >
                {selectedGuest ? `Move ${selectedGuest.name.split(' ')[0]}` : 'Select guest'}
              </Button>
              {isDemoMode && (
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<RotateCcw size={15} aria-hidden="true" />}
                  onClick={handleResetDemo}
                >
                  Reset Demo
                </Button>
              )}
            </div>

            <div className="hall-dock__group">
              {/* Authoritative AWS Step Functions Auto-seat (enabled only when VITE_API_BASE_URL is configured) */}
              <Tooltip
                content={
                  appEnv.isApiConfigured
                    ? 'Runs authoritative multi-seed Auto-seat via AWS Step Functions, Lambda, and DynamoDB.'
                    : 'Set VITE_API_BASE_URL after deploying the AWS SAM backend to run real Step Functions Auto-seat.'
                }
              >
                <span>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={
                      !appEnv.isApiConfigured ||
                      awsWorkflow.status === 'submitting' ||
                      awsWorkflow.status === 'running'
                    }
                    loading={
                      awsWorkflow.status === 'submitting' ||
                      awsWorkflow.status === 'running'
                    }
                    loadingLabel="Running AWS Auto-seat"
                    leftIcon={<Sparkles size={15} aria-hidden="true" />}
                    onClick={() => {
                      void handleRunAwsAutoSeat();
                    }}
                  >
                    {appEnv.isApiConfigured
                      ? 'Auto-seat (AWS)'
                      : 'Auto-seat (Configure AWS API)'}
                  </Button>
                </span>
              </Tooltip>

              <Tooltip content="Reserved for Stage 5: Late RSVP minimal-move repair UI via AWS Step Functions & DynamoDB.">
                <span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled
                    leftIcon={<UserPlus size={15} aria-hidden="true" />}
                  >
                    Late RSVP Repair (Stage 5)
                  </Button>
                </span>
              </Tooltip>

              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Cloud size={15} aria-hidden="true" />}
                onClick={() => setArchitectureOpen(true)}
              >
                AWS Stack
              </Button>

              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Flame size={15} aria-hidden="true" />}
                onClick={() => navigate('/hall/sim')}
              >
                Simulator
              </Button>
            </div>
          </section>
        </div>

        {/* Right panel: Rules, Score, Why? & Meera coach */}
        {insightsPanelOpen && (
          <aside
            className="hall-side-column hall-side-column--right"
            aria-label="Seating insights panel"
          >
            <InsightsPanel
              activeTab={activeInsightsTab}
              onChangeTab={setActiveInsightsTab}
              rules={rules}
              activeRuleId={activeRuleId}
              onSelectRule={handleSelectRule}
              evaluation={evaluation}
              plan={plan}
              guests={fixture.guests}
              tables={fixture.tables}
              families={fixture.families}
              selectedGuest={selectedGuest}
              selectedTable={selectedTable}
              onOpenMoveModal={(gid) => setMoveModalGuestId(gid)}
              onSelectGuest={handleSelectGuest}
              meeraExpression={effectiveMeeraExpression}
              meeraMessage={feedback.message}
              recentActionSucceeded={feedback.succeeded}
              meeraMenuActions={[
                { label: 'Back to Story', onClick: () => navigate('/') },
                {
                  label: isDemoMode ? 'Exit Demo Mode' : 'Switch to Demo Mode',
                  onClick: toggleDemoMode,
                },
                { label: 'Reset Sample Wedding', onClick: handleResetDemo },
                {
                  label: 'Hall Settings & Schedule',
                  onClick: () => setSettingsOpen(true),
                },
                {
                  label: 'View AWS Architecture',
                  onClick: () => setArchitectureOpen(true),
                },
              ]}
            />
          </aside>
        )}
      </main>

      <MoveGuestModal
        open={Boolean(moveModalGuest)}
        guest={moveModalGuest}
        plan={plan}
        guests={fixture.guests}
        tables={fixture.tables}
        zones={fixture.zones}
        evaluation={evaluation}
        atHour={atHour}
        onClose={() => setMoveModalGuestId(null)}
        onConfirmMove={handleManualSeatMove}
        onUnseatGuest={handleUnseatGuest}
      />

      <HallSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        fixtureLabel={fixture.fixtureLabel}
        seed={fixture.seed}
        zones={fixture.zones}
        undoDepth={history.past.length}
        historyLimit={history.limit}
        onResetDemo={handleResetDemo}
      />

      <ArchitectureModal
        open={architectureOpen}
        onClose={() => setArchitectureOpen(false)}
      />
    </div>
  );
}

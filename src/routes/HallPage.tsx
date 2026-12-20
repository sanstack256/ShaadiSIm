import { PrintSeatingModal } from '../features/hall/print/PrintSeatingModal';
import { HallGuide } from '../features/hall/HallGuide';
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
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  UserPlus,
} from 'lucide-react';
import type {
  CharacterExpression,
  Guest,
  PersistedPlanRecord,
  RepairOption,
  RepairStrategyAuditEntry,
} from '../domain/types';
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
  type FamilyMeta,
} from '../fixtures/demoWedding';
import {
  createPlanHistory,
  DEFAULT_HISTORY_LIMIT,
  planHistoryReducer,
} from '../features/hall/hallHistory';
import {
  formatWeddingHour,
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
import {
  LateRsvpModal,
  type LateRsvpFailureState,
  type LateRsvpPhase,
} from '../features/hall/LateRsvpModal';
import { PlanVersionModal } from '../features/hall/PlanVersionModal';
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
  const [guests, setGuests] = useState<readonly Guest[]>(() => fixture.guests);
  const [families, setFamilies] = useState<Readonly<Record<string, FamilyMeta>>>(
    () => fixture.families,
  );
  const [history, dispatchHistory] = useReducer(
    planHistoryReducer,
    fixture.initialPlan,
    (initialPlan) => createPlanHistory(initialPlan, DEFAULT_HISTORY_LIMIT),
  );

  const plan = history.present;
  const [printOpen, setPrintOpen] = useState(false);
  const closePrint = useCallback(() => setPrintOpen(false), []);
  const [atHour, setAtHour] = useState<number>(DEMO_DEFAULT_HOUR);

  const [overlays, setOverlays] = useState<HallOverlayFlags>({
    warmth: false,
    draught: false,
    accessibility: false,
    feuds: false,
  });

  const [visibleColumn, setVisibleColumn] = useState<'guests' | 'map' | 'insights'>('map');
  const [movedTableCue, setMovedTableCue] = useState<{ id: string; sequence: number } | null>(null);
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
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);

  // Stage 5 Late RSVP repair workflow & non-destructive preview state
  const [lateRsvpOpen, setLateRsvpOpen] = useState(false);
  const [lateRsvpPhase, setLateRsvpPhase] = useState<LateRsvpPhase>('form');
  const [lateRsvpExecutionId, setLateRsvpExecutionId] = useState<string | undefined>(
    undefined,
  );
  const [lateRsvpStep, setLateRsvpStep] = useState<string | undefined>(undefined);
  const [lateRsvpBaseMeta, setLateRsvpBaseMeta] = useState<{
    baseVersion: number;
    weddingRevision: number;
  } | null>(null);
  const [pendingLateGuest, setPendingLateGuest] = useState<Guest | null>(null);
  const [repairOptions, setRepairOptions] = useState<readonly RepairOption[]>([]);
  const [repairAudit, setRepairAudit] = useState<readonly RepairStrategyAuditEntry[]>(
    [],
  );
  const [selectedRepairOptionId, setSelectedRepairOptionId] = useState<string | null>(
    null,
  );
  const [previewRepairOption, setPreviewRepairOption] = useState<RepairOption | null>(
    null,
  );
  const [lateRsvpFailure, setLateRsvpFailure] =
    useState<LateRsvpFailureState | null>(null);
  const [persistedWedding, setPersistedWedding] = useState<{
    weddingId: string;
    revision: number;
    activePlanVersion: number;
  } | null>(null);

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

  // Non-destructive preview overlay: original saved plan stays immutable until confirmed
  const displayPlan = previewRepairOption ? previewRepairOption.plan : plan;
  const displayGuests = useMemo(() => {
    if (!previewRepairOption || !pendingLateGuest) return guests;
    if (guests.some((g) => g.id === pendingLateGuest.id)) return guests;
    return [...guests, pendingLateGuest];
  }, [previewRepairOption, pendingLateGuest, guests]);

  // Authoritative local evaluation using shared/solver/evaluate.ts
  const evaluation = useMemo(
    () =>
      evaluatePlan(
        displayPlan,
        displayGuests,
        fixture.tables,
        fixture.zones,
        atHour,
      ),
    [displayPlan, displayGuests, fixture.tables, fixture.zones, atHour],
  );

  const committedPrintSource = useMemo(() => plan.version > 0 ? {
    plan, guests, families, tables: fixture.tables, zones: fixture.zones, weddingName: fixture.fixtureLabel,
    evaluation: previewRepairOption ? evaluatePlan(plan, guests, fixture.tables, fixture.zones, atHour) : evaluation,
  } : null, [plan, guests, families, fixture, previewRepairOption, atHour, evaluation]);

  const rules = useMemo(
    () =>
      summarizeRulesFromEvaluation(
        evaluation,
        displayPlan,
        displayGuests,
        fixture.tables,
      ),
    [evaluation, displayPlan, displayGuests, fixture.tables],
  );

  const guestById = useMemo(
    () => new Map<string, Guest>(displayGuests.map((g) => [g.id, g])),
    [displayGuests],
  );
  const keepApartMap = useMemo(
    () => buildSymmetricKeepApartMap(displayGuests),
    [displayGuests],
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
    for (const g of displayGuests) {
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
  }, [selectedGuest, displayGuests, keepApartMap]);

  // Tables highlighted from selected guest, clicked rule, OR active repair preview diff
  const highlightedTableIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedGuestId) {
      const seat = displayPlan.seats[selectedGuestId];
      if (seat) ids.add(seat.tableId);
    }
    if (activeRuleId) {
      const rule = rules.find((r) => r.id === activeRuleId);
      if (rule) {
        for (const tid of rule.affectedTableIds) ids.add(tid);
      }
    }
    if (previewRepairOption) {
      for (const m of previewRepairOption.movedGuests) {
        if (m.fromTableId) ids.add(m.fromTableId);
        ids.add(m.toTableId);
      }
    }
    return ids;
  }, [selectedGuestId, displayPlan.seats, activeRuleId, rules, previewRepairOption]);

  const unseatedLateCount = useMemo(
    () =>
      displayGuests.filter((g) => g.rsvp === 'late' && !displayPlan.seats[g.id])
        .length,
    [displayGuests, displayPlan.seats],
  );

  const unseatedTotalCount = useMemo(
    () => displayGuests.filter((g) => !displayPlan.seats[g.id]).length,
    [displayGuests, displayPlan.seats],
  );

  const handleManualSeatMove = useCallback(
    (guestId: string, targetTableId: string) => {
      if (previewRepairOption) {
        notify({
          title: 'Exit preview first',
          description: 'Confirm or exit the Late RSVP preview before making manual edits.',
          tone: 'info',
          characterId: 'meera',
        });
        return;
      }
      const proposal = proposeManualMove({
        plan,
        guestId,
        targetTableId,
        guests,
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
      setMovedTableCue((previous) => ({ id: targetTableId, sequence: (previous?.sequence ?? 0) + 1 }));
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
    [previewRepairOption, plan, guests, fixture.tables, fixture.zones, atHour, evaluation.score, notify],
  );

  const handleUnseatGuest = useCallback(
    (guestId: string) => {
      if (previewRepairOption) return;
      const guest = guestById.get(guestId);
      if (!guest || !plan.seats[guestId]) return;
      const { nextPlan, evaluation: nextEval } = proposeUnseatGuest({
        plan,
        guestId,
        guests,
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
    [previewRepairOption, guestById, plan, guests, fixture.tables, fixture.zones, atHour, notify],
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
    setGuests(fixture.guests);
    setFamilies(fixture.families);
    setPreviewRepairOption(null);
    setPendingLateGuest(null);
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
      const seat = displayPlan.seats[guestId];
      if (seat) {
        setSelectedTableId(seat.tableId);
      }
      setActiveInsightsTab('why');
    },
    [displayPlan.seats],
  );

  const handleSelectTable = useCallback((tableId: string) => {
    setSelectedTableId(tableId);
    setActiveInsightsTab('why');
  }, []);

  const handleSelectRule = useCallback((rule: RuleSummaryItem) => {
    const selected = activeRuleId !== rule.id;
    setActiveRuleId(selected ? rule.id : null);
    const key = rule.id === 'wheelchair-access' ? 'accessibility'
      : rule.id === 'keep-apart' ? 'feuds'
        : rule.id === 'elders-warm' ? 'draught'
          : rule.id === 'warm-fairness' ? 'warmth' : null;
    if (key) setOverlays((prev) => ({ ...prev, [key]: selected }));
    setLiveAnnouncement(`Highlighted rule: ${rule.name}. ${rule.summary}`);
  }, [activeRuleId]);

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
        guests,
      });
      awsWeddingRef.current = {
        weddingId: saved.weddingId,
        revision: saved.weddingRevision,
      };
      setPersistedWedding({
        weddingId: saved.weddingId,
        revision: saved.weddingRevision,
        activePlanVersion: saved.activePlanVersion,
      });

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
        setPersistedWedding({
          weddingId,
          revision: awsWeddingRef.current?.revision ?? 1,
          activePlanVersion: persisted.plan.version,
        });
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
  }, [atHour, fixture, guests, notify]);

  const handleResetLateRsvpFlow = useCallback(() => {
    setLateRsvpPhase('form');
    setLateRsvpExecutionId(undefined);
    setLateRsvpStep(undefined);
    setLateRsvpFailure(null);
    setRepairOptions([]);
    setRepairAudit([]);
    setSelectedRepairOptionId(null);
    setPreviewRepairOption(null);
    setPendingLateGuest(null);
  }, []);

  const handleSubmitLateRsvp = useCallback(
    async (newGuest: Guest) => {
      if (!apiClient.isConfigured || awsInFlightRef.current) return;

      awsInFlightRef.current = true;
      setPendingLateGuest(newGuest);
      setLateRsvpFailure(null);
      setPreviewRepairOption(null);
      setLateRsvpPhase('submitting');
      setLateRsvpStep('PREPARING_AUTHORITATIVE_BASE_PLAN');

      try {
        await apiClient.ensureSession();

        // Ensure an authoritative persisted base plan exists in DynamoDB before repairing
        let weddingId = persistedWedding?.weddingId ?? awsWeddingRef.current?.weddingId;
        let baseVersion = persistedWedding?.activePlanVersion ?? 0;
        let weddingRevision = persistedWedding?.revision ?? awsWeddingRef.current?.revision ?? 0;

        if (!weddingId || baseVersion < 1) {
          if (!weddingId) {
            const suffix =
              typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID().slice(0, 8)
                : String(Date.now()).slice(-8);
            weddingId = `sharma-verma-${suffix}`;
          }
          const saved = await apiClient.saveWedding(weddingId, {
            name: fixture.fixtureLabel,
            expectedRevision: weddingRevision,
            tables: fixture.tables,
            zones: fixture.zones,
            guests,
          });
          weddingRevision = saved.weddingRevision;
          awsWeddingRef.current = { weddingId, revision: weddingRevision };

          // Bootstrap authoritative v1 via Step Functions Auto-seat so Late RSVP repairs a real persisted plan
          const bootStart = await apiClient.startAutoSeat(
            weddingId,
            { seed: fixture.seed, atHour },
            createIdempotencyKey('autoseat_boot'),
          );
          setLateRsvpPhase('running');
          setLateRsvpExecutionId(bootStart.executionId);
          setLateRsvpStep('BOOTSTRAPPING_BASE_PLAN_V1');

          let bootExec = await apiClient.getExecution(weddingId, bootStart.executionId);
          for (let i = 0; i < 60; i += 1) {
            if (['SUCCEEDED', 'FAILED', 'CONFLICT'].includes(bootExec.status)) break;
            setLateRsvpStep(`BASE_PLAN:${bootExec.currentStep}`);
            await new Promise((r) => setTimeout(r, 550));
            bootExec = await apiClient.getExecution(weddingId, bootStart.executionId);
          }
          if (bootExec.status !== 'SUCCEEDED' || !bootExec.resultPlanVersion) {
            throw new Error(
              bootExec.diagnostics?.[0] ??
                bootExec.error ??
                'Unable to persist base plan v1 before Late RSVP repair.',
            );
          }
          const baseRecord = await apiClient.getPlanVersion(
            weddingId,
            bootExec.resultPlanVersion,
          );
          baseVersion = baseRecord.plan.version;
          dispatchHistory({ type: 'COMMIT', nextPlan: baseRecord.plan });
          setPersistedWedding({
            weddingId,
            revision: weddingRevision,
            activePlanVersion: baseVersion,
          });
        } else {
          // Verify latest authoritative version & revision before requesting repair
          const freshWedding = await apiClient.getWedding(weddingId);
          if (
            freshWedding.activePlanVersion !== baseVersion ||
            freshWedding.weddingRevision !== weddingRevision
          ) {
            setLateRsvpFailure({
              category: 'STALE_REVISION',
              message: `Plan changed on the server (loaded v${baseVersion} rev ${weddingRevision}, latest is v${freshWedding.activePlanVersion} rev ${freshWedding.weddingRevision}). Reload the latest plan before submitting Late RSVP.`,
            });
            setLateRsvpPhase('failed');
            return;
          }
          baseVersion = freshWedding.activePlanVersion;
          weddingRevision = freshWedding.weddingRevision;
        }

        const lateStart = await apiClient.startLateRsvp(
          weddingId,
          {
            baseVersion,
            addGuests: [newGuest],
            seed: fixture.seed,
            atHour,
            commitMode: 'preview',
          },
          createIdempotencyKey('latersvp'),
        );

        setLateRsvpPhase('running');
        setLateRsvpExecutionId(lateStart.executionId);
        setLateRsvpStep('DISPATCHED_TO_STEP_FUNCTIONS');
        setLateRsvpBaseMeta({ baseVersion, weddingRevision });

        let execStatus = await apiClient.getExecution(weddingId, lateStart.executionId);
        for (let i = 0; i < 60; i += 1) {
          if (
            ['AWAITING_SELECTION', 'SUCCEEDED', 'FAILED', 'CONFLICT'].includes(
              execStatus.status,
            )
          ) {
            break;
          }
          setLateRsvpStep(execStatus.currentStep);
          await new Promise((r) => setTimeout(r, 550));
          execStatus = await apiClient.getExecution(weddingId, lateStart.executionId);
        }

        if (
          execStatus.status === 'AWAITING_SELECTION' &&
          execStatus.options &&
          execStatus.options.length > 0
        ) {
          setRepairOptions(execStatus.options);
          setRepairAudit(execStatus.strategyAudit ?? []);
          setSelectedRepairOptionId(execStatus.options[0]?.optionId ?? null);
          setLateRsvpBaseMeta({
            baseVersion: execStatus.expectedBaseVersion ?? baseVersion,
            weddingRevision: execStatus.expectedWeddingRevision ?? weddingRevision,
          });
          setLateRsvpPhase('comparing');
          setLiveAnnouncement(
            `AWS Late RSVP repair returned ${execStatus.options.length} valid alternative(s). Compare and preview before confirming.`,
          );
          return;
        }

        if (execStatus.status === 'FAILED' && execStatus.failureCategory === 'INFEASIBLE') {
          setLateRsvpFailure({
            category: 'INFEASIBLE',
            message:
              execStatus.error ??
              'No feasible seating arrangement satisfies all hard constraints for this late guest.',
            diagnostics: execStatus.diagnostics,
          });
          setLateRsvpPhase('failed');
          return;
        }

        if (execStatus.status === 'CONFLICT') {
          setLateRsvpFailure({
            category: 'STALE_REVISION',
            message:
              execStatus.error ??
              'The seating plan changed while repair was running. Reload the latest plan before retrying.',
          });
          setLateRsvpPhase('failed');
          return;
        }

        setLateRsvpFailure({
          category: 'INFRASTRUCTURE',
          message:
            execStatus.error ??
            `Repair workflow ended with unexpected status "${execStatus.status}".`,
          diagnostics: execStatus.diagnostics,
        });
        setLateRsvpPhase('failed');
      } catch (error) {
        if (error instanceof ApiClientError) {
          if (error.status === 409) {
            setLateRsvpFailure({
              category: 'STALE_REVISION',
              message: error.message,
            });
          } else if (error.status === 401 || error.status === 403) {
            setLateRsvpFailure({
              category: 'UNAUTHORIZED',
              message: error.message,
            });
          } else if (error.status === 400) {
            setLateRsvpFailure({
              category: 'INVALID_INPUT',
              message: error.message,
            });
          } else {
            setLateRsvpFailure({
              category: 'INFRASTRUCTURE',
              message: error.message,
            });
          }
        } else {
          setLateRsvpFailure({
            category: 'INFRASTRUCTURE',
            message:
              error instanceof Error
                ? error.message
                : 'Unexpected error communicating with AWS Late RSVP workflow.',
          });
        }
        setLateRsvpPhase('failed');
      } finally {
        awsInFlightRef.current = false;
      }
    },
    [persistedWedding, fixture, guests, atHour],
  );

  const handleCommitRepairOption = useCallback(
    async (option: RepairOption) => {
      if (
        !persistedWedding ||
        !lateRsvpExecutionId ||
        !lateRsvpBaseMeta ||
        awsInFlightRef.current
      ) {
        return;
      }

      awsInFlightRef.current = true;
      setLateRsvpPhase('committing');
      setLateRsvpFailure(null);

      try {
        const committed = await apiClient.commitRepairOption(
          persistedWedding.weddingId,
          lateRsvpExecutionId,
          {
            optionId: option.optionId,
            expectedBaseVersion: lateRsvpBaseMeta.baseVersion,
            expectedWeddingRevision: lateRsvpBaseMeta.weddingRevision,
          },
          createIdempotencyKey(`commit_${option.optionId}`),
        );

        // Independently retrieve the persisted plan & updated wedding from DynamoDB before updating UI
        const [persistedPlan, refreshedWedding] = await Promise.all([
          apiClient.getPlanVersion(
            persistedWedding.weddingId,
            committed.planVersion,
          ),
          apiClient.getWedding(persistedWedding.weddingId),
        ]);

        setGuests(refreshedWedding.guests);
        if (pendingLateGuest && !families[pendingLateGuest.familyId]) {
          setFamilies((prev) => ({
            ...prev,
            [pendingLateGuest.familyId]: {
              id: pendingLateGuest.familyId,
              name: pendingLateGuest.familyId,
              shape: 'square',
              tint: 'blush',
            },
          }));
        }

        setPersistedWedding({
          weddingId: refreshedWedding.weddingId,
          revision: refreshedWedding.weddingRevision,
          activePlanVersion: persistedPlan.plan.version,
        });
        awsWeddingRef.current = {
          weddingId: refreshedWedding.weddingId,
          revision: refreshedWedding.weddingRevision,
        };

        setPreviewRepairOption(null);
        setLateRsvpOpen(false);
        dispatchHistory({ type: 'COMMIT', nextPlan: persistedPlan.plan });

        const summary = `Committed "${option.label}" as Plan v${persistedPlan.plan.version} (${option.existingMovedCount} existing guest(s) moved, score ${persistedPlan.evaluation.score}/100, exec ${lateRsvpExecutionId}).`;
        setAwsWorkflow({
          status: 'succeeded',
          executionId: lateRsvpExecutionId,
          currentStep: 'COMMITTED',
          planVersion: persistedPlan.plan.version,
          message: summary,
        });
        setFeedback({
          expression: 'happy',
          message: summary,
          succeeded: true,
        });
        setLiveAnnouncement(summary);
        notify({
          title: `Late RSVP committed (Plan v${persistedPlan.plan.version})`,
          description: summary,
          tone: 'success',
          characterId: 'late-sharmas',
        });
        handleResetLateRsvpFlow();
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 409) {
          setLateRsvpFailure({
            category: 'STALE_REVISION',
            message: error.message,
          });
        } else if (
          error instanceof ApiClientError &&
          (error.status === 401 || error.status === 403)
        ) {
          setLateRsvpFailure({
            category: 'UNAUTHORIZED',
            message: error.message,
          });
        } else {
          setLateRsvpFailure({
            category: 'INFRASTRUCTURE',
            message:
              error instanceof Error
                ? error.message
                : 'Failed to persist selected Late RSVP alternative.',
          });
        }
        setLateRsvpPhase('failed');
        setLateRsvpOpen(true);
      } finally {
        awsInFlightRef.current = false;
      }
    },
    [
      persistedWedding,
      lateRsvpExecutionId,
      lateRsvpBaseMeta,
      pendingLateGuest,
      families,
      notify,
      handleResetLateRsvpFlow,
    ],
  );

  const handleRefreshStalePlan = useCallback(async () => {
    if (!persistedWedding) return;
    try {
      const [freshWedding, latest] = await Promise.all([
        apiClient.getWedding(persistedWedding.weddingId),
        apiClient.getLatestPlan(persistedWedding.weddingId),
      ]);
      setGuests(freshWedding.guests);
      setPersistedWedding({
        weddingId: freshWedding.weddingId,
        revision: freshWedding.weddingRevision,
        activePlanVersion: latest.plan.version,
      });
      awsWeddingRef.current = {
        weddingId: freshWedding.weddingId,
        revision: freshWedding.weddingRevision,
      };
      dispatchHistory({ type: 'COMMIT', nextPlan: latest.plan });
      handleResetLateRsvpFlow();
      notify({
        title: `Reloaded Plan v${latest.plan.version}`,
        description: 'Synced latest persisted wedding state from DynamoDB.',
        tone: 'info',
        characterId: 'meera',
      });
    } catch (error) {
      notify({
        title: 'Unable to reload latest plan',
        description: error instanceof Error ? error.message : 'Network error.',
        tone: 'warning',
        characterId: 'gupta-ji',
      });
    }
  }, [persistedWedding, handleResetLateRsvpFlow, notify]);

  const handleInspectHistoricalVersion = useCallback(
    (record: PersistedPlanRecord) => {
      setPreviewRepairOption(null);
      dispatchHistory({ type: 'COMMIT', nextPlan: record.plan });
      const msg = `Loaded historical Plan v${record.plan.version} (score ${record.evaluation.score}/100) into canvas. Historical DynamoDB records remain immutable.`;
      setFeedback({ expression: 'neutral', message: msg, succeeded: false });
      setLiveAnnouncement(msg);
      notify({
        title: `Viewing Plan v${record.plan.version}`,
        description: msg,
        tone: 'info',
        characterId: 'meera',
      });
    },
    [notify],
  );

  const handleRestoreHistoricalVersion = useCallback(
    async (sourceVersion: number) => {
      if (!persistedWedding || !apiClient.isConfigured) {
        throw new Error('Connect to the AWS API and create a persisted plan before restoring.');
      }

      const restored = await apiClient.restorePlanVersion(
        persistedWedding.weddingId,
        sourceVersion,
        {
          expectedBaseVersion: persistedWedding.activePlanVersion,
          expectedWeddingRevision: persistedWedding.revision,
        },
        createIdempotencyKey(`restore_v${sourceVersion}`),
      );

      // Independently retrieve the newly created forward plan version & refreshed wedding roster
      const [persistedPlan, refreshedWedding] = await Promise.all([
        apiClient.getPlanVersion(
          persistedWedding.weddingId,
          restored.planVersion,
        ),
        apiClient.getWedding(persistedWedding.weddingId),
      ]);

      setGuests(refreshedWedding.guests);
      setPersistedWedding({
        weddingId: refreshedWedding.weddingId,
        revision: refreshedWedding.weddingRevision,
        activePlanVersion: persistedPlan.plan.version,
      });
      awsWeddingRef.current = {
        weddingId: refreshedWedding.weddingId,
        revision: refreshedWedding.weddingRevision,
      };
      setPreviewRepairOption(null);
      dispatchHistory({ type: 'COMMIT', nextPlan: persistedPlan.plan });

      const summary = `Restored Plan v${sourceVersion} as new immutable Plan v${persistedPlan.plan.version} (score ${persistedPlan.evaluation.score}/100). Previous versions remain untouched.`;
      setAwsWorkflow({
        status: 'succeeded',
        executionId: persistedPlan.executionId,
        currentStep: 'RESTORED',
        planVersion: persistedPlan.plan.version,
        message: summary,
      });
      setFeedback({ expression: 'happy', message: summary, succeeded: true });
      setLiveAnnouncement(summary);
      notify({
        title: `Created Plan v${persistedPlan.plan.version} from v${sourceVersion}`,
        description: summary,
        tone: 'success',
        characterId: 'meera',
      });
    },
    [persistedWedding, notify],
  );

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
        !lateRsvpOpen &&
        !versionHistoryOpen &&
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
    lateRsvpOpen,
    versionHistoryOpen,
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
    <div className="hall-page" data-surface="app">
      {/* Screen-reader live region for seating changes & constraint alerts */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <AppNav
        variant="app"
        activeStage="hall"
        demo={isDemoMode}
        rightSlot={<span title="Overall plan quality: higher is better. Hard rules must all pass.">
          <StatusChip variant={rules.some((rule) => rule.kind === 'Hard rule' && rule.status === 'fail') ? 'violation' : evaluation.score < 80 ? 'warm' : 'valid'}
            label={`Score ${evaluation.score}/100`} />
        </span>}
        actions={[
          { label: isDemoMode ? 'Exit Demo' : 'Demo Mode', onClick: toggleDemoMode },
          { label: 'Settings', ariaLabel: 'Open Hall settings', onClick: () => setSettingsOpen(true) },
          { label: 'Print seating plan', onClick: () => setPrintOpen(true) },
          { label: 'AWS Stack', onClick: () => setArchitectureOpen(true) },
          ...(persistedWedding && persistedWedding.activePlanVersion >= 1
            ? [{ label: `History (v${persistedWedding.activePlanVersion})`, onClick: () => setVersionHistoryOpen(true) }]
            : []),
          { label: 'Back to Story', to: '/' },
        ]}
      />

      <div className="hall-column-switch" role="group" aria-label="Hall workspace">
        {(['guests', 'map', 'insights'] as const).map((column) => (
          <button key={column} type="button" aria-pressed={visibleColumn === column} onClick={() => {
            setVisibleColumn(column);
            if (column === 'guests') setGuestsPanelOpen(true);
            if (column === 'insights') setInsightsPanelOpen(true);
          }}>{column === 'guests' ? 'Guests' : column === 'map' ? 'Map' : 'Insights'}</button>
        ))}
      </div>
      <main data-column={visibleColumn}
        className={cn(
          'hall-workspace',
          !guestsPanelOpen && 'hall-workspace--left-collapsed',
          !insightsPanelOpen && 'hall-workspace--right-collapsed',
        )}
      >
        {/* Centre column: status banner, SVG floor plan, warmth timeline, action dock */}
        <div className="hall-center">
          <HallGuide expression={effectiveMeeraExpression} rules={rules} unseated={unseatedTotalCount}
            compareCount={lateRsvpPhase === 'comparing' ? repairOptions.length : null}
            working={awsWorkflow.status === 'submitting' || awsWorkflow.status === 'running'}
            apiConfigured={appEnv.isApiConfigured}
            onShowRule={(rule) => {
              if (activeRuleId !== rule.id) handleSelectRule(rule);
              setInsightsPanelOpen(true);
              setActiveInsightsTab('rules');
              setVisibleColumn('insights');
            }}
            onShowGuests={() => { setGuestsPanelOpen(true); setVisibleColumn('guests'); }}
            onAutoSeat={() => { void handleRunAwsAutoSeat(); }}
            onCompare={() => setLateRsvpOpen(true)}
            onRehearse={() => navigate('/hall/sim')}
          />
          <p className="hall-subtitle">{isDemoMode ? 'Demo Mode (?demo=1)' : 'Sample Wedding · Seed 2026'}</p>
          {/* Non-destructive Late RSVP Preview Banner (original plan remains untouched until confirmed) */}
          {previewRepairOption && (
            <div
              className="hall-preview-banner"
              role="region"
              aria-label="Late RSVP non-destructive preview"
            >
              <div className="hall-preview-banner__info">
                <CharacterFigure
                  characterId="late-sharmas"
                  expression="neutral"
                  size="xs"
                  alt="Previewing Late RSVP seating option"
                />
                <StatusChip variant="warm" label="Preview Only · Unsaved" />
                <span className="hall-preview-banner__text">
                  Previewing <strong>{previewRepairOption.label}</strong> (
                  {previewRepairOption.existingMovedCount} existing guest
                  {previewRepairOption.existingMovedCount === 1 ? '' : 's'} moved · Score{' '}
                  {previewRepairOption.evaluation.score}/100). Original Plan v
                  {plan.version} is unchanged.
                </span>
              </div>
              <div className="hall-preview-banner__actions">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setLateRsvpOpen(true)}
                >
                  Compare Options
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={lateRsvpPhase === 'committing'}
                  loading={lateRsvpPhase === 'committing'}
                  loadingLabel="Committing"
                  onClick={() => {
                    void handleCommitRepairOption(previewRepairOption);
                  }}
                >
                  Confirm &amp; Commit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPreviewRepairOption(null);
                    setLiveAnnouncement(
                      `Exited Late RSVP preview. Restored Plan v${plan.version} view.`,
                    );
                  }}
                >
                  Exit Preview
                </Button>
              </div>
            </div>
          )}

          {/* Real AWS Workflow Execution Status Strip (shown only when an AWS execution runs) */}
          {awsWorkflow.status !== 'idle' && (
            <div
              className="hall-banner hall-workflow-banner"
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

          <div className="hall-banner hall-status-line">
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
                <span className="sr-only">Guests</span>
              </Button>

              {persistedWedding && persistedWedding.activePlanVersion >= 1 && (
                <StatusChip
                  variant="info"
                  label={`Plan v${persistedWedding.activePlanVersion}`}
                />
              )}

              <h1>Seating plan</h1>
              <span className="hall-banner__summary">
                {displayGuests.length - unseatedTotalCount} of {displayGuests.length} seated
              </span>
              <progress aria-label="Guests seated" max={displayGuests.length} value={displayGuests.length - unseatedTotalCount} />
              {unseatedTotalCount > 0 && <StatusChip variant="warm" icon={false} label={`${unseatedTotalCount} waiting`} />}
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

              <Tooltip content="Authoritative Auto-seat & Late RSVP workflows connect to AWS Step Functions via VITE_API_BASE_URL.">
                <span className="hall-api-dot" data-connected={apiClient.isConfigured}
                  role="img" aria-label={apiClient.isConfigured ? 'AWS API connected' : 'Local solver active'}
                  title={apiClient.isConfigured ? 'AWS API connected' : 'Local solver active'} />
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
                <span className="sr-only">Insights</span>
              </Button>
            </div>
          </div>

          <HallFloorPlan
            movedTableCue={movedTableCue}
            historyControls={<>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Undo2 size={15} aria-hidden="true" />}
                disabled={history.past.length === 0}
                onClick={handleUndo}
                aria-label={`Undo (${history.past.length} available)`}
              >
                Undo
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Redo2 size={15} aria-hidden="true" />}
                disabled={history.future.length === 0}
                onClick={handleRedo}
                aria-label={`Redo (${history.future.length} available)`}
              >
                Redo
              </Button>
            </>}
            tables={fixture.tables}
            zones={fixture.zones}
            guests={displayGuests}
            families={families}
            plan={displayPlan}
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

          {/* Bottom action dock */}
          <section className="hall-dock" aria-label="Hall action dock">
            <div className="hall-dock__group">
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
                    variant={unseatedTotalCount === 0 && awsWorkflow.status === 'running' ? 'primary' : 'secondary'}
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
                    aria-label={appEnv.isApiConfigured ? 'Auto-seat (AWS)' : 'Auto-seat (Configure AWS API)'}
                    leftIcon={<Sparkles size={15} aria-hidden="true" />}
                    onClick={() => {
                      void handleRunAwsAutoSeat();
                    }}
                  >
                    <span className="hall-auto-label">{appEnv.isApiConfigured ? 'Auto-seat (AWS)' : 'Auto-seat (Configure AWS API)'}</span>
                    <span className="hall-auto-label--short" aria-hidden="true">Auto-seat</span>
                  </Button>
                </span>
              </Tooltip>

              <Tooltip
                content={
                  apiClient.isConfigured
                    ? 'Add a late RSVP guest and compare minimal-move repair strategies via AWS Step Functions.'
                    : 'Open Late RSVP form (requires VITE_API_BASE_URL to execute the AWS Step Functions repair workflow).'
                }
              >
                <span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={
                      awsWorkflow.status === 'submitting' ||
                      awsWorkflow.status === 'running' ||
                      lateRsvpPhase === 'committing'
                    }
                    leftIcon={<UserPlus size={15} aria-hidden="true" />}
                    onClick={() => setLateRsvpOpen(true)}
                  >
                    {lateRsvpPhase === 'comparing' && repairOptions.length > 0
                      ? `Compare Repair (${repairOptions.length})`
                      : 'Late RSVP Repair'}
                  </Button>
                </span>
              </Tooltip>

            </div>
          </section>
          <details className="hall-timeline">
            <summary>
              <strong>Evening warmth timeline</strong>
              <span>Evening schedule: {formatWeddingHour(atHour)}</span>
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <div className="hall-timeline__body">
              <WarmthTimeline atHour={atHour} onChangeHour={setAtHour} zones={fixture.zones}
                evaluation={evaluation} plan={displayPlan} dadiGuestId={fixture.signatureGuestIds.kamlaDadi} />
            </div>
          </details>
        </div>

        {/* Left panel: Guest management */}
        {guestsPanelOpen && (
          <aside
            className="hall-side-column hall-side-column--left"
            aria-label="Guest management panel"
          >
            <GuestPanel
              guests={displayGuests}
              families={families}
              plan={displayPlan}
              selectedGuestId={selectedGuestId}
              relatedGuestIds={relatedGuestIds}
              onSelectGuest={handleSelectGuest}
              onOpenMoveModal={(gid) => setMoveModalGuestId(gid)}
              onDragStartGuest={(gid) => setDraggingGuestId(gid)}
              onDragEndGuest={() => setDraggingGuestId(null)}
            />
          </aside>
        )}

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
              plan={displayPlan}
              guests={displayGuests}
              tables={fixture.tables}
              families={families}
              selectedGuest={selectedGuest}
              selectedTable={selectedTable}
              onOpenMoveModal={(gid) => setMoveModalGuestId(gid)}
              onSelectGuest={handleSelectGuest}
              meeraMessage={feedback.message}
              recentActionSucceeded={feedback.succeeded}
              meeraMenuActions={[
                { label: 'Back to Story', onClick: () => navigate('/') },
                {
                  label: isDemoMode ? 'Exit Demo Mode' : 'Switch to Demo Mode',
                  onClick: toggleDemoMode,
                },
                { label: 'Add Late RSVP Guest', onClick: () => setLateRsvpOpen(true) },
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
        plan={displayPlan}
        guests={displayGuests}
        tables={fixture.tables}
        zones={fixture.zones}
        evaluation={evaluation}
        atHour={atHour}
        onClose={() => setMoveModalGuestId(null)}
        onConfirmMove={handleManualSeatMove}
        onUnseatGuest={handleUnseatGuest}
      />

      <LateRsvpModal
        open={lateRsvpOpen}
        onClose={() => setLateRsvpOpen(false)}
        phase={lateRsvpPhase}
        currentPlan={plan}
        persistedVersion={persistedWedding?.activePlanVersion ?? plan.version}
        persistedRevision={persistedWedding?.revision ?? 0}
        guests={guests}
        tables={fixture.tables}
        zones={fixture.zones}
        families={families}
        atHour={atHour}
        isApiConfigured={apiClient.isConfigured}
        executionId={lateRsvpExecutionId}
        currentStep={lateRsvpStep}
        options={repairOptions}
        strategyAudit={repairAudit}
        selectedOptionId={selectedRepairOptionId}
        previewOptionId={previewRepairOption?.optionId ?? null}
        failure={lateRsvpFailure}
        onSubmitRepair={(newGuest) => {
          void handleSubmitLateRsvp(newGuest);
        }}
        onSelectOption={(optionId) => setSelectedRepairOptionId(optionId)}
        onPreviewOption={(option) => {
          setPreviewRepairOption(option);
          setSelectedRepairOptionId(option.optionId);
          setLateRsvpOpen(false);
          const targetSeat = option.movedGuests.find(
            (m) => m.fromTableId === null,
          );
          if (targetSeat) {
            setSelectedTableId(targetSeat.toTableId);
            setSelectedGuestId(targetSeat.guestId);
          }
          setLiveAnnouncement(
            `Previewing ${option.label} on the Hall canvas. Original Plan v${plan.version} is unchanged until you confirm.`,
          );
        }}
        onConfirmCommit={(option) => {
          void handleCommitRepairOption(option);
        }}
        onRefreshStalePlan={() => {
          void handleRefreshStalePlan();
        }}
        onResetFlow={handleResetLateRsvpFlow}
      />

      <PlanVersionModal
        open={versionHistoryOpen}
        onClose={() => setVersionHistoryOpen(false)}
        weddingId={persistedWedding?.weddingId ?? null}
        latestVersion={persistedWedding?.activePlanVersion ?? 0}
        onInspectVersionLocally={handleInspectHistoricalVersion}
        onRestoreVersionAsNew={handleRestoreHistoricalVersion}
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

      <PrintSeatingModal open={printOpen} onClose={closePrint}
        source={committedPrintSource} previewActive={Boolean(previewRepairOption)} />

      <ArchitectureModal appSurface
        open={architectureOpen}
        onClose={() => setArchitectureOpen(false)}
      />
    </div>
  );
}

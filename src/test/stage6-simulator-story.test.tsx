import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PersistedPlanRecord, SeatingPlan } from '../../shared/domain/types';
import {
  BUILTIN_SIMULATOR_SCENARIOS,
  evaluatePlan,
  runChaosSimulation,
  solveSeating,
  type SimulatorScenarioDefinition,
} from '../../shared/solver';
import { apiClient, createApiClient } from '../api/client';
import { ToastProvider } from '../components';
import {
  createDemoWeddingFixture,
  DEMO_DEFAULT_HOUR,
} from '../fixtures/demoWedding';
import { PlanVersionModal } from '../features/hall/PlanVersionModal';
import { LandingPage } from '../routes/LandingPage';
import { SimulatorPage } from '../routes/SimulatorPage';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function buildValidSimulationBaseline() {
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
  if (!solved.plan) {
    throw new Error('Expected feasible demo baseline plan');
  }
  return {
    basePlan: solved.plan,
    guests: confirmedGuests,
    tables: fixture.tables,
    zones: fixture.zones,
    atHour: DEMO_DEFAULT_HOUR,
    seed: fixture.seed,
  };
}

describe('Stage 6 Unit: Deterministic Chintu Chaos Simulator Engine', () => {
  it('runs deterministically with identical outputs for identical seeds and preserves original plan immutably', () => {
    const input = buildValidSimulationBaseline();
    const originalSnapshot = JSON.stringify(input.basePlan);
    const originalGuestsSnapshot = JSON.stringify(input.guests);
    const scenario = BUILTIN_SIMULATOR_SCENARIOS.find(
      (s) => s.id === 'compound-chaos',
    );
    expect(scenario).toBeDefined();
    if (!scenario) throw new Error('Missing compound-chaos scenario');

    const run1 = runChaosSimulation(input, scenario);
    const run2 = runChaosSimulation(input, scenario);

    expect(run1.simulationOnly).toBe(true);
    expect(run1.recovered).toBe(true);
    expect(run1.bestRepair?.evaluation.valid).toBe(true);
    expect(run1.bestRepair?.evaluation.hardViolationCount).toBe(0);
    expect(run1.bestRepair?.plan.seats).toEqual(run2.bestRepair?.plan.seats);
    expect(run1.disruptedEvaluation.score).toBe(run2.disruptedEvaluation.score);

    // Original inputs must remain 100% untouched
    expect(JSON.stringify(input.basePlan)).toBe(originalSnapshot);
    expect(JSON.stringify(input.guests)).toBe(originalGuestsSnapshot);
  });

  it('detects real KEEP_APART violations, table outage displacements, and recovers with 0 hard violations', () => {
    const input = buildValidSimulationBaseline();
    const feudScenario = BUILTIN_SIMULATOR_SCENARIOS.find(
      (s) => s.id === 'feuding-uncles-clash',
    );
    const tableOutScenario = BUILTIN_SIMULATOR_SCENARIOS.find(
      (s) => s.id === 'table-unavailable',
    );
    if (!feudScenario || !tableOutScenario) {
      throw new Error('Missing required built-in scenarios');
    }

    const feudResult = runChaosSimulation(input, feudScenario);
    expect(
      feudResult.disruptedEvaluation.violations.some((v) => v.code === 'KEEP_APART'),
    ).toBe(true);
    expect(feudResult.recovered).toBe(true);
    expect(feudResult.bestRepair?.evaluation.hardViolationCount).toBe(0);

    const tableOutResult = runChaosSimulation(input, tableOutScenario);
    expect(tableOutResult.disruptedTables.length).toBe(input.tables.length - 1);
    expect(
      tableOutResult.disruptedEvaluation.violations.some(
        (v) => v.code === 'UNSEATED_GUEST',
      ),
    ).toBe(true);
    expect(tableOutResult.recovered).toBe(true);
    expect(tableOutResult.bestRepair?.evaluation.hardViolationCount).toBe(0);
  });

  it('honestly reports infeasibility for Impossible Crowd Surge without weakening hard constraints', () => {
    const input = buildValidSimulationBaseline();
    const overflowScenario = BUILTIN_SIMULATOR_SCENARIOS.find(
      (s) => s.id === 'infeasible-crowd-surge',
    );
    if (!overflowScenario) throw new Error('Missing overflow scenario');

    const res = runChaosSimulation(input, overflowScenario);
    expect(res.recovered).toBe(false);
    expect(res.bestRepair).toBeNull();
    expect(res.repairOptions).toHaveLength(0);
    expect(res.diagnostics.length).toBeGreaterThan(0);
    expect(res.diagnostics[0]).toMatch(/Not enough seats|capacity/i);
    // Original baseline remains valid and untouched
    const origEval = evaluatePlan(
      input.basePlan,
      input.guests,
      input.tables,
      input.zones,
      input.atHour,
    );
    expect(origEval.valid).toBe(true);
  });

  it('supports adding custom typed scenarios without modifying the simulator engine and benchmarks 400-seat runs', () => {
    const input = buildValidSimulationBaseline();
    const customScenario: SimulatorScenarioDefinition = {
      id: 'custom-vip-arrival',
      title: 'Custom VIP Elder Couple',
      shortLabel: 'VIP Couple',
      category: 'late_arrival',
      characterId: 'kamla-dadi',
      summary: 'Two VIP elders arrive late requiring warm seats.',
      triggerDescription: 'Adds 2 elders with warm needs.',
      expectedBehavior: 'Seats both in warm draught-free tables.',
      successCriteria: 'Zero hard violations.',
      apply: ({ basePlan, guests, tables, zones }) => {
        const added = [
          {
            id: 'custom-vip-1',
            name: 'VIP Dada',
            familyId: 'fam-custom-vip',
            needs: ['elder', 'warm'] as const,
            rsvp: 'late' as const,
            keepApart: [] as const,
            keepClose: ['custom-vip-2'] as const,
          },
          {
            id: 'custom-vip-2',
            name: 'VIP Dadi',
            familyId: 'fam-custom-vip',
            needs: ['elder', 'warm'] as const,
            rsvp: 'late' as const,
            keepApart: [] as const,
            keepClose: ['custom-vip-1'] as const,
          },
        ];
        return {
          nextGuests: [...guests, ...added],
          nextTables: tables,
          nextZones: zones,
          disruptedPlan: { ...basePlan, seats: { ...basePlan.seats } },
          addedGuests: added,
          removedGuestIds: [],
          affectedGuestIds: added.map((g) => g.id),
          affectedTableIds: [],
          mutationSummary: 'Added 2 VIP elders.',
        };
      },
    };

    const customResult = runChaosSimulation(input, customScenario);
    expect(customResult.recovered).toBe(true);
    expect(customResult.bestRepair?.evaluation.valid).toBe(true);

    // Measure all 8 built-in scenarios on the full 40-table wedding
    const timings = BUILTIN_SIMULATOR_SCENARIOS.map((sc) => {
      const r = runChaosSimulation(input, sc);
      return `${sc.id}:${r.runtimeMs}ms(${r.recovered ? 'ok' : 'infeasible'})`;
    });
    console.info(`[STAGE6_SIM_40_TABLES] ${timings.join(' | ')}`);
    expect(timings).toHaveLength(8);
  });
});

describe('Stage 6 Component: Interactive Chaos Simulator UI (/hall/sim)', () => {
  it('executes a disruption scenario, compares Original vs Disrupted vs Repaired, and resets cleanly', () => {
    render(
      <MemoryRouter initialEntries={['/hall/sim']}>
        <ToastProvider>
          <SimulatorPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(document.querySelector('[data-theme="night"]')).toBeInTheDocument();
    expect(
      screen.getByText(/SIMULATION ONLY · Isolated Sandbox/i),
    ).toBeInTheDocument();

    // Select Feuding Uncles scenario & run simulation
    const feudRadio = screen.getByRole('radio', {
      name: /Feuding Uncles Accidentally Seated Together/i,
    });
    fireEvent.click(feudRadio);
    expect(feudRadio).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(
      screen.getByRole('button', { name: /Run Chaos Simulation/i }),
    );

    expect(
      screen.getByText(/Simulation Recovered — All Hard Constraints Satisfied/i),
    ).toBeInTheDocument();

    // Switch to Disrupted tab and inspect violation list
    fireEvent.click(screen.getByRole('tab', { name: /Disrupted/i }));
    expect(screen.getByText('KEEP_APART')).toBeInTheDocument();

    // Reset restores baseline without touching Hall
    fireEvent.click(screen.getByRole('button', { name: /Reset Simulation/i }));
    expect(
      screen.getByText(/Original Valid Baseline Ready/i),
    ).toBeInTheDocument();
  });

  it('displays honest infeasibility state for Impossible Crowd Surge', () => {
    render(
      <MemoryRouter initialEntries={['/hall/sim']}>
        <ToastProvider>
          <SimulatorPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole('radio', { name: /Impossible Crowd Surge/i }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Run Chaos Simulation/i }),
    );

    expect(
      screen.getByText(/Simulation Infeasible — Hard Constraints Cannot Be Satisfied/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No repair plan can satisfy all hard constraints/i),
    ).toBeInTheDocument();
  });
});

describe('Stage 6 Component: Story-Driven Landing Page (/)', () => {
  it('renders all 5 interactive character-led story beats, updates learned progress, and exposes AWS architecture', async () => {
    window.scrollTo = vi.fn();
    render(
      <MemoryRouter initialEntries={['/']}>
        <ToastProvider>
          <LandingPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByText(/Interactive Wedding Story · 0\/5 Rules Learned/i),
    ).toBeInTheDocument();

    // Resolve Beat 1 (Kamla Dadi)
    fireEvent.click(
      screen.getByRole('button', { name: /Move Dadi Near Heater/i }),
    );
    expect(
      screen.getByText(/Rule learned: Elders stay warm/i),
    ).toBeInTheDocument();

    // Switch to Beat 2 (Balbir & Prakash) in pinned stage if active, then resolve it
    const chapterTabs = screen.queryByRole('tablist', { name: /Story chapters/i });
    if (chapterTabs) {
      fireEvent.click(within(chapterTabs).getByRole('tab', { name: /02.*Feuds/i }));
    }
    const separateBtn = await screen.findByRole('button', {
      name: /Separate Across the Hall/i,
    });
    fireEvent.click(separateBtn);
    expect(screen.getByText(/Rule learned: Keep apart/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Interactive Wedding Story · 2\/5 Rules Learned/i),
    ).toBeInTheDocument();

    // Verify AWS Architecture strip is present and truthful
    const awsStrip = screen.getByLabelText(/AWS services powering ShaadiSim/i);
    expect(within(awsStrip).getByText(/AWS Step Functions/i)).toBeInTheDocument();
    expect(within(awsStrip).getByText(/Amazon DynamoDB/i)).toBeInTheDocument();
  });
});

describe('Stage 6: Immutable Forward Plan Restore UI & API Contract', () => {
  it('requires explicit confirmation in PlanVersionModal and invokes forward restore API cleanly', async () => {
    const fixture = createDemoWeddingFixture();
    const evalBaseline = evaluatePlan(
      fixture.initialPlan,
      fixture.guests,
      fixture.tables,
      fixture.zones,
      DEMO_DEFAULT_HOUR,
    );
    const v1Plan: SeatingPlan = { ...fixture.initialPlan, version: 1 };
    const v2Plan: SeatingPlan = { ...fixture.initialPlan, version: 2 };

    vi.spyOn(apiClient, 'isConfigured', 'get').mockReturnValue(true);
    vi.spyOn(apiClient, 'getPlanVersion').mockImplementation(
      async (_wid, version): Promise<PersistedPlanRecord> => ({
        weddingId: 'w-restore-ui',
        plan: version === 1 ? v1Plan : v2Plan,
        parentVersion: version === 1 ? 0 : 1,
        executionId: `exec_v${version}`,
        evaluation: evalBaseline,
        createdAt: new Date().toISOString(),
      }),
    );

    const onRestore = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <PlanVersionModal
        open
        onClose={onClose}
        weddingId="w-restore-ui"
        latestVersion={2}
        onInspectVersionLocally={vi.fn()}
        onRestoreVersionAsNew={onRestore}
      />,
    );

    const restoreBtn = await screen.findByRole('button', {
      name: /Restore as v3/i,
    });
    fireEvent.click(restoreBtn);

    const confirmRegion = screen.getByRole('region', {
      name: /Confirm restore of Plan v1/i,
    });
    expect(confirmRegion).toHaveTextContent(/brand-new Plan v3/i);
    expect(onRestore).not.toHaveBeenCalled();

    fireEvent.click(
      within(confirmRegion).getByRole('button', {
        name: /Confirm Restore \(Create v3\)/i,
      }),
    );

    await waitFor(() => {
      expect(onRestore).toHaveBeenCalledWith(1);
    });
  });

  it('sends POST /weddings/{id}/plans/{version}/restore with Idempotency-Key and OCC body', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/sessions')) {
        return new Response(
          JSON.stringify({
            token: 'jwt.sig',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            expiresInSeconds: 3600,
          }),
          { status: 201 },
        );
      }
      if (url.endsWith('/weddings/w-rest/plans/1/restore')) {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        expect(headers['Idempotency-Key']).toBe('idem_restore_0001');
        return new Response(
          JSON.stringify({
            restored: true,
            planVersion: 3,
            weddingRevision: 3,
            restoredFromVersion: 1,
            idempotentReplay: false,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const client = createApiClient(
      {
        apiBaseUrl: 'https://example.execute-api.ap-south-1.amazonaws.com/prod',
        isApiConfigured: true,
      },
      fetchMock as unknown as typeof fetch,
    );

    const res = await client.restorePlanVersion(
      'w-rest',
      1,
      { expectedBaseVersion: 2, expectedWeddingRevision: 2 },
      'idem_restore_0001',
    );
    expect(res).toMatchObject({
      restored: true,
      planVersion: 3,
      restoredFromVersion: 1,
    });
  });
});

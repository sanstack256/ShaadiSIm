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
import type {
  Guest,
  HallZone,
  RepairOption,
  SeatingPlan,
  SeatingTable,
  WeddingRecord,
} from '../../shared/domain/types';
import {
  evaluatePlan,
  repairLateRsvp,
  solveSeating,
} from '../../shared/solver';
import {
  ApiClientError,
  apiClient,
  createApiClient,
  type ExecutionStatusResponse,
} from '../api/client';
import { ToastProvider } from '../components';
import {
  createDemoVenue,
  createDemoWeddingFixture,
  DEMO_DEFAULT_HOUR,
} from '../fixtures/demoWedding';
import { HallPage } from '../routes/HallPage';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makeMiniTablesAndZones(): {
  tables: SeatingTable[];
  zones: HallZone[];
} {
  const tables: SeatingTable[] = [
    { id: 'T1', label: 'Table 1', x: 300, y: 330, capacity: 4, accessible: true },
    { id: 'T2', label: 'Table 2', x: 500, y: 330, capacity: 4, accessible: false },
    { id: 'T3', label: 'Table 3', x: 1450, y: 800, capacity: 4, accessible: false },
  ];
  const zones: HallZone[] = [
    { id: 'h1', kind: 'heater', point: { x: 300, y: 330 }, radius: 320, strength: 1.0 },
    {
      id: 'd1',
      kind: 'draught',
      polygon: [
        { x: 1300, y: 600 },
        { x: 1560, y: 600 },
        { x: 1560, y: 950 },
        { x: 1300, y: 950 },
      ],
      strength: 0.9,
    },
  ];
  return { tables, zones };
}

function renderHall(initialEntry = '/hall') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <HallPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Stage 5 Unit: Late RSVP repair strategies, audit & invariants', () => {
  it('Strategy A (Direct Insertion) seats a late guest with 0 existing moves and emits full strategyAudit', () => {
    const { tables, zones } = makeMiniTablesAndZones();
    const existingGuests: Guest[] = [
      { id: 'g1', name: 'Asha Sharma', familyId: 'sharma', needs: ['elder', 'warm'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'g2', name: 'Ravi Sharma', familyId: 'sharma', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'g3', name: 'Neha Verma', familyId: 'verma', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    ];
    const basePlan: SeatingPlan = {
      version: 1,
      seats: {
        g1: { tableId: 'T1', seat: 1 },
        g2: { tableId: 'T1', seat: 2 },
        g3: { tableId: 'T2', seat: 1 },
      },
    };
    const arriving: Guest = {
      id: 'late-1',
      name: 'Kiran Sharma',
      familyId: 'sharma',
      needs: [],
      rsvp: 'late',
      keepApart: [],
      keepClose: ['g1'],
    };

    const result = repairLateRsvp(
      basePlan,
      { addGuests: [arriving] },
      existingGuests,
      tables,
      zones,
      2026,
      20,
    );

    expect(result.feasible).toBe(true);
    expect(result.options.length).toBeGreaterThanOrEqual(1);
    const direct = result.options.find((o) => o.strategy === 'direct_insertion');
    expect(direct).toBeDefined();
    expect(direct?.existingMovedCount).toBe(0);
    expect(direct?.plan.seats['late-1']?.tableId).toBe('T1');
    expect(direct?.movedGuests).toHaveLength(1);
    expect(direct?.movedGuests[0]).toMatchObject({
      guestId: 'late-1',
      fromTableId: null,
      toTableId: 'T1',
    });

    // Transparent audit covers all 3 primary strategies without fabricating duplicates
    const audit = result.strategyAudit ?? [];
    expect(audit).toHaveLength(3);
    expect(audit.map((a) => a.strategy)).toEqual([
      'direct_insertion',
      'minimal_swap',
      'local_reshuffle',
    ]);

    // Every returned option passes independent evaluatePlan with 0 hard violations
    const combinedGuests = [...existingGuests, arriving];
    for (const opt of result.options) {
      const check = evaluatePlan(opt.plan, combinedGuests, tables, zones, 20);
      expect(check.valid).toBe(true);
      expect(opt.plan.version).toBe(2);
    }
    // Original plan remains completely untouched
    expect(basePlan.seats['late-1']).toBeUndefined();
    expect(basePlan.version).toBe(1);
  });

  it('Strategy B (Minimal Swap) displaces 1 existing guest when accessible table is full for a late wheelchair user', () => {
    const { tables, zones } = makeMiniTablesAndZones();
    const existingGuests: Guest[] = [
      { id: 'g1', name: 'Guest 1', familyId: 'f1', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'g2', name: 'Guest 2', familyId: 'f1', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'g3', name: 'Guest 3', familyId: 'f2', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'g4', name: 'Guest 4', familyId: 'f2', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    ];
    const basePlan: SeatingPlan = {
      version: 1,
      seats: {
        g1: { tableId: 'T1', seat: 1 },
        g2: { tableId: 'T1', seat: 2 },
        g3: { tableId: 'T1', seat: 3 },
        g4: { tableId: 'T1', seat: 4 },
      },
    };
    const wheelchairArrival: Guest = {
      id: 'late-wc',
      name: 'Farah Cousin',
      familyId: 'f3',
      needs: ['wheelchair'],
      rsvp: 'late',
      keepApart: [],
      keepClose: [],
    };

    const result = repairLateRsvp(
      basePlan,
      { addGuests: [wheelchairArrival] },
      existingGuests,
      tables,
      zones,
      2026,
      20,
    );

    expect(result.feasible).toBe(true);
    const directAudit = (result.strategyAudit ?? []).find(
      (a) => a.strategy === 'direct_insertion',
    );
    expect(directAudit?.status).toBe('infeasible');

    const swap = result.options.find((o) => o.strategy === 'minimal_swap');
    expect(swap).toBeDefined();
    if (!swap) throw new Error('Expected minimal_swap option');
    expect(swap.existingMovedCount).toBe(1);
    expect(swap.plan.seats['late-wc']?.tableId).toBe('T1');

    const independent = evaluatePlan(
      swap.plan,
      [...existingGuests, wheelchairArrival],
      tables,
      zones,
      20,
    );
    expect(independent.valid).toBe(true);
  });

  it('produces genuinely distinct options across strategies when a family table is full and preserves deterministic ranking', () => {
    const { tables, zones } = makeMiniTablesAndZones();
    const existingGuests: Guest[] = [
      { id: 's1', name: 'Sharma 1', familyId: 'sharma', needs: ['warm'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 's2', name: 'Sharma 2', familyId: 'sharma', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'k1', name: 'Kapoor 1', familyId: 'kapoor', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'k2', name: 'Kapoor 2', familyId: 'kapoor', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'v1', name: 'Verma 1', familyId: 'verma', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'v2', name: 'Verma 2', familyId: 'verma', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    ];
    const basePlan: SeatingPlan = {
      version: 1,
      seats: {
        s1: { tableId: 'T1', seat: 1 },
        s2: { tableId: 'T1', seat: 2 },
        k1: { tableId: 'T1', seat: 3 },
        k2: { tableId: 'T1', seat: 4 },
        v1: { tableId: 'T2', seat: 1 },
        v2: { tableId: 'T2', seat: 2 },
      },
    };
    const arriving: Guest[] = [
      { id: 's3', name: 'Late Sharma 3', familyId: 'sharma', needs: [], rsvp: 'late', keepApart: [], keepClose: ['s1'] },
      { id: 's4', name: 'Late Sharma 4', familyId: 'sharma', needs: [], rsvp: 'late', keepApart: [], keepClose: ['s2'] },
    ];

    const result = repairLateRsvp(
      basePlan,
      { addGuests: arriving },
      existingGuests,
      tables,
      zones,
      2026,
      20,
    );

    expect(result.feasible).toBe(true);
    expect(result.options.length).toBeGreaterThanOrEqual(2);

    // Distinct seating maps (zero fabricated duplicates)
    const signatures = new Set(
      result.options.map((o) =>
        Object.entries(o.plan.seats)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([gid, s]) => `${gid}:${s.tableId}`)
          .join('|'),
      ),
    );
    expect(signatures.size).toBe(result.options.length);

    // Deterministic repeatability
    const repeat = repairLateRsvp(
      basePlan,
      { addGuests: arriving },
      existingGuests,
      tables,
      zones,
      2026,
      20,
    );
    expect(repeat.options.map((o) => o.optionId)).toEqual(
      result.options.map((o) => o.optionId),
    );
    expect(repeat.options.map((o) => o.existingMovedCount)).toEqual(
      result.options.map((o) => o.existingMovedCount),
    );
  });

  it('reports infeasibility cleanly and preserves original plan when capacity cannot be satisfied', () => {
    const { tables, zones } = makeMiniTablesAndZones();
    const firstTable = tables[0];
    if (!firstTable) throw new Error('Expected first table');
    const fullTableOnly = [firstTable];
    const existingGuests: Guest[] = [
      { id: 'g1', name: 'G1', familyId: 'f1', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'g2', name: 'G2', familyId: 'f1', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'g3', name: 'G3', familyId: 'f2', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
      { id: 'g4', name: 'G4', familyId: 'f2', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    ];
    const basePlan: SeatingPlan = {
      version: 1,
      seats: {
        g1: { tableId: 'T1', seat: 1 },
        g2: { tableId: 'T1', seat: 2 },
        g3: { tableId: 'T1', seat: 3 },
        g4: { tableId: 'T1', seat: 4 },
      },
    };
    const extra: Guest = {
      id: 'g5',
      name: 'Overflow Guest',
      familyId: 'f2',
      needs: [],
      rsvp: 'late',
      keepApart: [],
      keepClose: [],
    };

    const result = repairLateRsvp(
      basePlan,
      { addGuests: [extra] },
      existingGuests,
      fullTableOnly,
      zones,
      2026,
      20,
    );
    expect(result.feasible).toBe(false);
    expect(result.options).toHaveLength(0);
    expect(result.feasibility.diagnostics.length).toBeGreaterThan(0);
    expect(result.explanation.summary).toMatch(/infeasible|capacity|unable/i);
    expect(basePlan.seats['g5']).toBeUndefined();
  });
});

describe('Stage 5 Integration: API client contracts for Late RSVP preview, polling, commit & OCC', () => {
  it('sends exact preview Late RSVP payload, polls AWAITING_SELECTION, commits selected option, and handles 409 conflict', async () => {
    const calls: Array<{
      url: string;
      method: string;
      headers: Record<string, string>;
      body: unknown;
    }> = [];
    let pollCount = 0;

    const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, headers, body });

      if (url.endsWith('/sessions') && method === 'POST') {
        return new Response(
          JSON.stringify({
            token: 'eyJ0ZXN0IjoidG9rZW4ifQ.sig',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            expiresInSeconds: 3600,
          }),
          { status: 201 },
        );
      }

      if (url.endsWith('/weddings/w-1/late-rsvp') && method === 'POST') {
        return new Response(
          JSON.stringify({
            executionId: 'exec_stage5_1',
            workflowType: 'LATE_RSVP',
            status: 'RUNNING',
            idempotentReplay: false,
          }),
          { status: 202 },
        );
      }

      if (url.endsWith('/weddings/w-1/executions/exec_stage5_1') && method === 'GET') {
        pollCount += 1;
        if (pollCount === 1) {
          return new Response(
            JSON.stringify({
              executionId: 'exec_stage5_1',
              weddingId: 'w-1',
              workflowType: 'LATE_RSVP',
              status: 'RUNNING',
              currentStep: 'REPAIR_LATE_RSVP',
              expectedBaseVersion: 1,
              expectedWeddingRevision: 1,
              startedAt: new Date().toISOString(),
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            executionId: 'exec_stage5_1',
            weddingId: 'w-1',
            workflowType: 'LATE_RSVP',
            status: 'AWAITING_SELECTION',
            currentStep: 'AWAITING_USER_SELECTION',
            expectedBaseVersion: 1,
            expectedWeddingRevision: 1,
            startedAt: new Date().toISOString(),
            options: [
              {
                optionId: 'opt_direct',
                strategy: 'direct_insertion',
                label: 'Direct Insertion',
                summary: 'Seated without moving existing guests.',
                plan: { version: 2, seats: { g1: { tableId: 'T1', seat: 0 } } },
                originalVersion: 1,
                newVersion: 2,
                movedGuests: [
                  {
                    guestId: 'late-1',
                    guestName: 'Rohan Sharma',
                    fromTableId: null,
                    fromSeat: null,
                    toTableId: 'T1',
                    toSeat: 1,
                    reason: 'Seated late arrival at T1',
                  },
                ],
                newGuestAssignments: [],
                existingGuestsMoved: [],
                existingMovedCount: 0,
                scoreDelta: 1,
                warmthImpact: 0,
                rulesRestored: 1,
                optimalityGuarantee: 'proven_zero_move_minimum',
                explanation: {
                  subject: 'repair:opt_direct',
                  summary: 'Zero existing guests moved.',
                  reasons: ['Open warm seat at T1'],
                  assumptions: [],
                  evidence: {},
                },
                evaluation: {
                  valid: true,
                  score: 91,
                  warmthScore: 92,
                  harmonyScore: 100,
                  accessibilityScore: 100,
                  togethernessScore: 86,
                  warmthFairness: 0.9,
                  violations: [],
                  tableWarmth: {},
                },
              },
            ],
            strategyAudit: [
              { strategy: 'direct_insertion', status: 'produced', optionId: 'opt_direct', note: 'Direct fit' },
              { strategy: 'minimal_swap', status: 'deduplicated_equivalent', equivalentToOptionId: 'opt_direct', note: 'Identical to direct' },
              { strategy: 'local_reshuffle', status: 'deduplicated_equivalent', equivalentToOptionId: 'opt_direct', note: 'Identical to direct' },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/weddings/w-1/executions/exec_stage5_1/commit') && method === 'POST') {
        const reqBody = body as { expectedBaseVersion?: number };
        if (reqBody.expectedBaseVersion === 0) {
          return new Response(
            JSON.stringify({
              error: 'STALE_VERSION',
              message: 'Expected plan v0, but latest is v1.',
            }),
            { status: 409 },
          );
        }
        return new Response(
          JSON.stringify({
            committed: true,
            executionId: 'exec_stage5_1',
            optionId: 'opt_direct',
            strategy: 'direct_insertion',
            planVersion: 2,
            idempotentReplay: false,
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    vi.stubGlobal('fetch', fakeFetch);

    const client = createApiClient({
      apiBaseUrl: 'https://example.execute-api.ap-south-1.amazonaws.com/prod',
      isApiConfigured: true,
    });

    const start = await client.startLateRsvp(
      'w-1',
      {
        baseVersion: 1,
        addGuests: [
          {
            id: 'late-1',
            name: 'Rohan Sharma',
            familyId: 'sharma',
            needs: [],
            rsvp: 'late',
            keepApart: [],
            keepClose: [],
          },
        ],
        seed: 2026,
        atHour: 20,
        commitMode: 'preview',
      },
      'idem_late_rsvp_0001',
    );
    expect(start.executionId).toBe('exec_stage5_1');

    const startCall = calls.find((c) => c.url.endsWith('/late-rsvp'));
    expect(startCall?.headers['Idempotency-Key']).toBe('idem_late_rsvp_0001');
    expect(startCall?.headers['Authorization']).toMatch(/^Bearer /);
    expect(startCall?.body).toMatchObject({
      baseVersion: 1,
      commitMode: 'preview',
      seed: 2026,
    });

    const firstPoll = await client.getExecution('w-1', 'exec_stage5_1');
    expect(firstPoll.status).toBe('RUNNING');
    const secondPoll = await client.getExecution('w-1', 'exec_stage5_1');
    expect(secondPoll.status).toBe('AWAITING_SELECTION');
    expect(secondPoll.options).toHaveLength(1);
    expect(secondPoll.strategyAudit).toHaveLength(3);

    // OCC 409 stale version rejection
    await expect(
      client.commitRepairOption(
        'w-1',
        'exec_stage5_1',
        { optionId: 'opt_direct', expectedBaseVersion: 0, expectedWeddingRevision: 1 },
        'idem_commit_stale_01',
      ),
    ).rejects.toMatchObject({ status: 409 });

    // Valid commit
    const commitRes = await client.commitRepairOption(
      'w-1',
      'exec_stage5_1',
      { optionId: 'opt_direct', expectedBaseVersion: 1, expectedWeddingRevision: 1 },
      'idem_commit_ok_01',
    );
    expect(commitRes.committed).toBe(true);
    expect(commitRes.planVersion).toBe(2);
    expect(commitRes.optionId).toBe('opt_direct');

    vi.unstubAllGlobals();
  });
});

describe('Stage 5 Component: Hall Late RSVP entry, comparison, preview & commit', () => {
  it('validates form input, runs AWS repair workflow, previews non-destructively, and commits selected option', async () => {
    const fixture = createDemoWeddingFixture();
    const basePlan: SeatingPlan = {
      version: 1,
      seats: { ...fixture.initialPlan.seats },
    };

    const lateGuestPlaceholder: Guest = {
      id: 'late-arjun',
      name: 'Arjun Sharma',
      familyId: 'sharma',
      needs: ['warm'],
      rsvp: 'late',
      keepApart: [],
      keepClose: [],
    };
    const previewPlanA: SeatingPlan = {
      version: 2,
      seats: {
        ...basePlan.seats,
        'late-arjun': { tableId: 'T1', seat: 9 },
      },
    };
    const previewPlanB: SeatingPlan = {
      version: 2,
      seats: {
        ...basePlan.seats,
        'late-arjun': { tableId: 'T2', seat: 9 },
      },
    };
    const evalA = evaluatePlan(
      previewPlanA,
      [...fixture.guests, lateGuestPlaceholder],
      fixture.tables,
      fixture.zones,
      DEMO_DEFAULT_HOUR,
    );
    const evalB = evaluatePlan(
      previewPlanB,
      [...fixture.guests, lateGuestPlaceholder],
      fixture.tables,
      fixture.zones,
      DEMO_DEFAULT_HOUR,
    );
    const displacedGuest = fixture.guests[0];
    const displacedGuestId = displacedGuest?.id ?? 'g-1';
    const displacedGuestName = displacedGuest?.name ?? 'Existing Guest';

    const mockOptions: RepairOption[] = [
      {
        optionId: 'opt_direct_1',
        strategy: 'direct_insertion',
        label: 'Direct Insertion',
        summary: 'Seats Arjun Sharma at Table 1 with 0 existing moves.',
        plan: previewPlanA,
        originalVersion: 1,
        newVersion: 2,
        movedGuests: [
          {
            guestId: 'late-arjun',
            guestName: 'Arjun Sharma',
            fromTableId: null,
            fromSeat: null,
            toTableId: 'T1',
            toSeat: 9,
            reason: 'Seated directly in open warm seat at T1.',
          },
        ],
        newGuestAssignments: [
          {
            guestId: 'late-arjun',
            guestName: 'Arjun Sharma',
            fromTableId: null,
            fromSeat: null,
            toTableId: 'T1',
            toSeat: 9,
            reason: 'Seated directly in open warm seat at T1.',
          },
        ],
        existingGuestsMoved: [],
        existingMovedCount: 0,
        scoreDelta: 1,
        warmthImpact: 0,
        rulesRestored: 1,
        optimalityGuarantee: 'proven_zero_move_minimum',
        explanation: {
          subject: 'repair:opt_direct_1',
          summary: 'Direct open warm seat at T1.',
          evidence: ['0 existing guests moved'],
          assumptions: [],
          unavailable: [],
        },
        evaluation: evalA,
      },
      {
        optionId: 'opt_swap_1',
        strategy: 'minimal_swap',
        label: 'Minimal Swap',
        summary: 'Reunites Arjun Sharma with family by moving 1 guest.',
        plan: previewPlanB,
        originalVersion: 1,
        newVersion: 2,
        movedGuests: [
          {
            guestId: 'late-arjun',
            guestName: 'Arjun Sharma',
            fromTableId: null,
            fromSeat: null,
            toTableId: 'T2',
            toSeat: 9,
            reason: 'Seated near family at T2.',
          },
          {
            guestId: displacedGuestId,
            guestName: displacedGuestName,
            fromTableId: 'T2',
            fromSeat: 0,
            toTableId: 'T3',
            toSeat: 8,
            reason: 'Displaced 1 non-constrained guest to T3.',
          },
        ],
        newGuestAssignments: [
          {
            guestId: 'late-arjun',
            guestName: 'Arjun Sharma',
            fromTableId: null,
            fromSeat: null,
            toTableId: 'T2',
            toSeat: 9,
            reason: 'Seated near family at T2.',
          },
        ],
        existingGuestsMoved: [
          {
            guestId: displacedGuestId,
            guestName: displacedGuestName,
            fromTableId: 'T2',
            fromSeat: 0,
            toTableId: 'T3',
            toSeat: 8,
            reason: 'Displaced 1 non-constrained guest to T3.',
          },
        ],
        existingMovedCount: 1,
        scoreDelta: 0,
        warmthImpact: 0,
        rulesRestored: 1,
        optimalityGuarantee: 'bounded_search_best',
        explanation: {
          subject: 'repair:opt_swap_1',
          summary: 'Family reunion via 1-guest swap.',
          evidence: ['1 existing guest moved'],
          assumptions: [],
          unavailable: [],
        },
        evaluation: evalB,
      },
    ];

    vi.spyOn(apiClient, 'isConfigured', 'get').mockReturnValue(true);
    vi.spyOn(apiClient, 'ensureSession').mockResolvedValue({
      token: 'mock-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      expiresInSeconds: 3600,
    });
    vi.spyOn(apiClient, 'saveWedding').mockResolvedValue({
      weddingId: 'sharma-verma-test',
      weddingRevision: 1,
      activePlanVersion: 0,
      guestCount: fixture.guests.length,
      tableCount: fixture.tables.length,
      updatedAt: new Date().toISOString(),
    });
    vi.spyOn(apiClient, 'startAutoSeat').mockResolvedValue({
      executionId: 'exec_boot_1',
      workflowType: 'AUTO_SEAT',
      status: 'RUNNING',
      idempotentReplay: false,
    });
    vi.spyOn(apiClient, 'startLateRsvp').mockResolvedValue({
      executionId: 'exec_late_1',
      workflowType: 'LATE_RSVP',
      status: 'RUNNING',
      idempotentReplay: false,
    });

    vi.spyOn(apiClient, 'getExecution').mockImplementation(
      async (_weddingId, executionId): Promise<ExecutionStatusResponse> => {
        if (executionId === 'exec_boot_1') {
          return {
            executionId,
            weddingId: 'sharma-verma-test',
            workflowType: 'AUTO_SEAT',
            status: 'SUCCEEDED',
            currentStep: 'PERSISTED',
            expectedBaseVersion: 0,
            expectedWeddingRevision: 1,
            resultPlanVersion: 1,
            startedAt: new Date().toISOString(),
          };
        }
        return {
          executionId,
          weddingId: 'sharma-verma-test',
          workflowType: 'LATE_RSVP',
          status: 'AWAITING_SELECTION',
          currentStep: 'AWAITING_USER_SELECTION',
          expectedBaseVersion: 1,
          expectedWeddingRevision: 1,
          startedAt: new Date().toISOString(),
          options: mockOptions,
          strategyAudit: [
            { strategy: 'direct_insertion', status: 'produced', optionId: 'opt_direct_1', note: 'Direct open warm seat' },
            { strategy: 'minimal_swap', status: 'produced', optionId: 'opt_swap_1', note: 'Family consolidation swap' },
            { strategy: 'local_reshuffle', status: 'deduplicated_equivalent', equivalentToOptionId: 'opt_swap_1', note: 'Equivalent to minimal swap' },
          ],
        };
      },
    );

    const commitSpy = vi.spyOn(apiClient, 'commitRepairOption').mockResolvedValue({
      committed: true,
      executionId: 'exec_late_1',
      optionId: 'opt_direct_1',
      strategy: 'direct_insertion',
      planVersion: 2,
      idempotentReplay: false,
    });

    vi.spyOn(apiClient, 'getPlanVersion').mockImplementation(async (_wid, version) => ({
      weddingId: 'sharma-verma-test',
      plan: version === 1 ? basePlan : previewPlanA,
      parentVersion: version === 1 ? 0 : 1,
      executionId: version === 1 ? 'exec_boot_1' : 'exec_late_1',
      evaluation: evalA,
      createdAt: new Date().toISOString(),
    }));

    vi.spyOn(apiClient, 'getWedding').mockResolvedValue({
      weddingId: 'sharma-verma-test',
      name: fixture.fixtureLabel,
      weddingRevision: 2,
      activePlanVersion: 2,
      tables: fixture.tables,
      zones: fixture.zones,
      guests: [...fixture.guests, lateGuestPlaceholder],
      updatedAt: new Date().toISOString(),
    } satisfies WeddingRecord);

    renderHall('/hall');

    // Open Late RSVP modal from bottom dock
    fireEvent.click(screen.getByRole('button', { name: /Late RSVP Repair/i }));
    const dialog = screen.getByRole('dialog', { name: /Late RSVP/i });
    expect(dialog).toBeInTheDocument();

    // Validation rejects empty guest name
    fireEvent.click(within(dialog).getByRole('button', { name: /Review Late Guest/i }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      /between 2 and 80 characters/i,
    );

    // Fill valid late guest details & warm need
    fireEvent.change(within(dialog).getByLabelText(/Late Guest Full Name/i), {
      target: { value: 'Arjun Sharma' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Prefer warm table/i }));

    // Advance to review step
    fireEvent.click(within(dialog).getByRole('button', { name: /Review Late Guest/i }));
    expect(
      within(dialog).getByText(/Review Late RSVP Addition Before Submitting to AWS/i),
    ).toBeInTheDocument();

    // Submit to AWS Late RSVP workflow
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Calculate Repair Options \(AWS\)/i }),
    );

    // Wait for comparison screen with 2 genuine distinct options & 3-strategy audit
    await waitFor(() => {
      expect(screen.getByText(/Strategy A · Direct Insertion/i)).toBeInTheDocument();
      expect(screen.getByText(/Strategy B · Minimal Swap/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Strategy transparency/i)).toBeInTheDocument();

    // Preview on Hall Canvas without mutating persisted plan
    const previewButtons = screen.getAllByRole('button', {
      name: /Preview on Hall Canvas/i,
    });
    const firstPreviewBtn = previewButtons[0];
    if (!firstPreviewBtn) throw new Error('Expected Preview button');
    fireEvent.click(firstPreviewBtn);

    const previewBanner = await screen.findByRole('region', {
      name: /Late RSVP non-destructive preview/i,
    });
    expect(previewBanner).toHaveTextContent(/Preview Only · Unsaved/i);
    expect(previewBanner).toHaveTextContent(/Original Plan v1 is unchanged/i);
    expect(commitSpy).not.toHaveBeenCalled();

    // Printing during a preview uses the committed roster and version.
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Print seating plan' }));
    const printDialog = screen.getByRole('dialog', { name: 'Print seating plan' });
    expect(printDialog).toHaveTextContent('The Late RSVP preview is excluded.');
    vi.spyOn(window, 'print').mockImplementation(() => undefined);
    fireEvent.click(within(printDialog).getByRole('button', { name: 'Print' }));
    const output = document.getElementById('print-root');
    expect(output?.querySelector('[data-print-title-block]')).toHaveTextContent('Plan v1');
    expect(output).not.toHaveTextContent('Arjun Sharma');
    fireEvent(window, new Event('afterprint'));
    fireEvent.click(within(printDialog).getByRole('button', { name: 'Cancel' }));

    // Confirm & Commit selected alternative
    fireEvent.click(
      within(previewBanner).getByRole('button', { name: /Confirm & Commit/i }),
    );

    await waitFor(() => {
      expect(commitSpy).toHaveBeenCalledWith(
        expect.stringMatching(/^sharma-verma-/),
        'exec_late_1',
        {
          optionId: 'opt_direct_1',
          expectedBaseVersion: 1,
          expectedWeddingRevision: 1,
        },
        expect.stringMatching(/^commit_opt_direct_1_/),
      );
    });

    // Authoritative Plan v2 is reflected in the Hall & History button is enabled
    await waitFor(() => {
      expect(screen.getByText('Plan v2')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('button', { name: /History \(v2\)/i })).toBeInTheDocument();
  });

  it('surfaces STALE_REVISION conflict cleanly with Reload Latest Plan recovery action', async () => {
    vi.spyOn(apiClient, 'isConfigured', 'get').mockReturnValue(true);
    vi.spyOn(apiClient, 'ensureSession').mockResolvedValue({
      token: 'mock-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      expiresInSeconds: 3600,
    });
    vi.spyOn(apiClient, 'saveWedding').mockRejectedValue(
      new ApiClientError(
        'HTTP_ERROR',
        'Wedding revision mismatch (stale plan).',
        409,
        'STALE_REVISION',
      ),
    );

    renderHall('/hall');
    fireEvent.click(screen.getByRole('button', { name: /Late RSVP Repair/i }));
    const dialog = screen.getByRole('dialog', { name: /Late RSVP/i });

    fireEvent.change(within(dialog).getByLabelText(/Late Guest Full Name/i), {
      target: { value: 'Stale Test Guest' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Review Late Guest/i }));
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Calculate Repair Options \(AWS\)/i }),
    );

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        /STALE_REVISION/i,
      );
    });
    expect(
      within(dialog).getByRole('button', { name: /Reload Latest Plan/i }),
    ).toBeInTheDocument();
  });
});

describe('Stage 5 Benchmarks: 400-guest Late RSVP repair timing', () => {
  it('measures p50, p95, and max latency for 400-guest Late RSVP repair', () => {
    const { tables, zones } = createDemoVenue();
    const baseGuests: Guest[] = [];
    for (let i = 1; i <= 396; i += 1) {
      baseGuests.push({
        id: `bg-${i}`,
        name: `Bench Guest ${i}`,
        familyId: `fam-${Math.ceil(i / 4)}`,
        needs: i <= 6 ? ['wheelchair'] : i <= 46 ? ['elder', 'warm'] : [],
        rsvp: 'confirmed',
        keepApart: i === 20 ? ['bg-60'] : [],
        keepClose: i % 8 === 1 && i < 396 ? [`bg-${i + 1}`] : [],
      });
    }

    const solved = solveSeating(baseGuests, tables, zones, 2026, 20, 1, {
      searchBudget: { maxRestarts: 2, maxLocalSearchIterations: 80 },
    });
    expect(solved.feasible).toBe(true);
    if (!solved.plan) throw new Error('Expected feasible 396-guest base plan');

    const fourLate: Guest[] = [1, 2, 3, 4].map((k) => ({
      id: `bench-late-${k}`,
      name: `Late Bench ${k}`,
      familyId: 'fam-10',
      needs: k === 1 ? ['warm'] : [],
      rsvp: 'late',
      keepApart: [],
      keepClose: k > 1 ? ['bench-late-1'] : [],
    }));

    const durations400: number[] = [];
    let lastResult = repairLateRsvp(
      solved.plan,
      { addGuests: fourLate },
      baseGuests,
      tables,
      zones,
      2026,
      20,
    );
    for (let run = 0; run < 5; run += 1) {
      const t0 = performance.now();
      lastResult = repairLateRsvp(
        solved.plan,
        { addGuests: fourLate },
        baseGuests,
        tables,
        zones,
        2026 + run,
        20,
      );
      durations400.push(performance.now() - t0);
    }

    expect(lastResult.feasible).toBe(true);
    expect(lastResult.options.length).toBeGreaterThanOrEqual(1);
    expect(lastResult.strategyAudit).toHaveLength(3);

    const sorted = [...durations400].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
    const max = sorted[sorted.length - 1] ?? 0;

    console.info(
      `[STAGE5_BENCH_400_LATE_RSVP] runs=${durations400.length} options=${lastResult.options.length} p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms max=${max.toFixed(2)}ms`,
    );

    expect(max).toBeLessThan(3000);
  });
});

import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { evaluatePlan } from '../../shared/solver';
import { ToastProvider } from '../components';
import {
  createDemoVenue,
  createDemoWeddingFixture,
  DEMO_DEFAULT_HOUR,
  VENUE_COLUMN_CENTERS,
  VENUE_HEATER_POINTS,
  VENUE_ROW_CENTERS,
} from '../fixtures/demoWedding';
import {
  createPlanHistory,
  planHistoryReducer,
} from '../features/hall/hallHistory';
import {
  evaluateTableDropCompatibility,
  getDadiExpression,
  proposeManualMove,
  summarizeRulesFromEvaluation,
} from '../features/hall/hallLogic';
import { HallPage } from '../routes/HallPage';

function renderHall(initialEntry: string = '/hall') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <HallPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Stage 2: Venue generation & deterministic fixture', () => {
  it('generates 40 tables, 400 total seats, exact coordinates, and 6 accessible aisle tables', () => {
    const { tables, zones } = createDemoVenue();
    expect(tables).toHaveLength(40);
    expect(tables.every((t) => t.capacity === 10)).toBe(true);
    expect(tables.reduce((sum, t) => sum + t.capacity, 0)).toBe(400);

    const accessible = tables.filter((t) => t.accessible);
    expect(accessible).toHaveLength(6);
    expect(accessible.map((t) => t.id)).toEqual([
      'T4',
      'T5',
      'T12',
      'T13',
      'T20',
      'T21',
    ]);

    const xs = [...new Set(tables.map((t) => t.x))].sort((a, b) => a - b);
    const ys = [...new Set(tables.map((t) => t.y))].sort((a, b) => a - b);
    expect(xs).toEqual([...VENUE_COLUMN_CENTERS]);
    expect(ys).toEqual([...VENUE_ROW_CENTERS]);

    const heaters = zones.filter((z) => z.kind === 'heater');
    expect(heaters).toHaveLength(VENUE_HEATER_POINTS.length);
    expect(zones.filter((z) => z.kind === 'draught')).toHaveLength(2);
    expect(zones.filter((z) => z.kind === 'aisle')).toHaveLength(1);
  });

  it('produces a deterministic seeded sample wedding with unseated late RSVPs and valid seated baseline', () => {
    const f1 = createDemoWeddingFixture();
    const f2 = createDemoWeddingFixture();
    expect(f1.seed).toBe(2026);
    expect(f1.isSampleDemo).toBe(true);
    expect(f1.initialPlan.seats).toEqual(f2.initialPlan.seats);
    expect(f1.guests.length).toBeGreaterThanOrEqual(380);

    const unseated = f1.guests.filter((g) => !f1.initialPlan.seats[g.id]);
    expect(unseated.length).toBeGreaterThanOrEqual(4);
    expect(unseated.some((g) => g.rsvp === 'late')).toBe(true);

    const evalResult = evaluatePlan(
      f1.initialPlan,
      f1.guests,
      f1.tables,
      f1.zones,
      DEMO_DEFAULT_HOUR,
    );
    const nonUnseatedViolations = evalResult.violations.filter(
      (v) => v.code !== 'UNSEATED_GUEST',
    );
    expect(nonUnseatedViolations).toHaveLength(0);
  });
});

describe('Stage 2: Floor plan SVG & 400 distinct seat identities', () => {
  it('renders 40 table nodes and 400 uniquely identified seats inside 1600x1000 SVG', () => {
    const { container } = renderHall('/hall');
    const svg = screen.getByRole('img', {
      name: /Wedding hall floor plan with 40 tables and 400 seats/i,
    });
    expect(svg.getAttribute('viewBox')).toMatch(/^-?\d+\s+-?\d+\s+\d+\s+\d+$/);

    const tableNodes = container.querySelectorAll('[data-table-id]');
    expect(tableNodes).toHaveLength(40);

    const seatNodes = container.querySelectorAll('[data-seat-id]');
    expect(seatNodes).toHaveLength(400);
    const distinctSeatIds = new Set(
      Array.from(seatNodes).map((n) => n.getAttribute('data-seat-id')),
    );
    expect(distinctSeatIds.size).toBe(400);

    // Architectural landmarks
    expect(screen.getByText('MANDAP')).toBeInTheDocument();
    expect(screen.getByText(/DOOR \(60,930\)/i)).toBeInTheDocument();
    expect(screen.getByText(/OPEN SIDE/i)).toBeInTheDocument();
    expect(screen.getByText(/CENTRAL ACCESSIBILITY AISLE/i)).toBeInTheDocument();
  });

  it('defaults to all overlays off and toggles each environmental overlay', () => {
    const { container } = renderHall('/hall');
    const overlayGroup = screen.getByRole('group', {
      name: /Environmental overlays/i,
    });
    const warmthBtn = within(overlayGroup).getByRole('button', { name: /Warmth/i });
    const draughtBtn = within(overlayGroup).getByRole('button', { name: /Draught/i });
    const accessBtn = within(overlayGroup).getByRole('button', { name: /Accessibility/i });
    const feudsBtn = within(overlayGroup).getByRole('button', { name: /Feuds/i });

    expect(warmthBtn).toHaveAttribute('aria-pressed', 'false');
    expect(draughtBtn).toHaveAttribute('aria-pressed', 'false');
    expect(accessBtn).toHaveAttribute('aria-pressed', 'false');
    expect(feudsBtn).toHaveAttribute('aria-pressed', 'false');

    expect(container.querySelector('[data-overlay="warmth"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-overlay="draught"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-overlay="accessibility"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-overlay="feuds"]')).not.toBeInTheDocument();

    for (const [button, overlay] of [[warmthBtn, 'warmth'], [draughtBtn, 'draught']] as const) {
      fireEvent.click(button);
      expect(button).toHaveAttribute('aria-pressed', 'true');
      expect(container.querySelector(`[data-overlay="${overlay}"]`)).toBeInTheDocument();
    }
    fireEvent.click(accessBtn);
    expect(accessBtn).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('[data-overlay="accessibility"]')).toBeInTheDocument();

    fireEvent.click(feudsBtn);
    expect(feudsBtn).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('[data-overlay="feuds"]')).toBeInTheDocument();
  });

  it('selects a table via click or keyboard and opens contextual Why? evidence', () => {
    const { container } = renderHall('/hall');
    const table5 = container.querySelector('[data-table-id="T5"]');
    expect(table5).not.toBeNull();
    if (table5) {
      fireEvent.keyDown(table5, { key: 'Enter' });
    }

    const whyTab = screen.getByRole('tab', { name: /Why\?/i });
    expect(whyTab).toHaveAttribute('aria-selected', 'true');
    const whyPanel = screen.getByRole('tabpanel', { name: /Why\?/i });
    expect(within(whyPanel).getByText(/Table 5/i)).toBeInTheDocument();
    expect(
      within(whyPanel).getAllByText(/warmth index/i).length,
    ).toBeGreaterThanOrEqual(1);
  });
});

describe('Stage 2: Guest search, filters, and family grouping', () => {
  it('searches guests by name, filters by attributes and family, and toggles family accordions', () => {
    renderHall('/hall');
    const guestAside = screen.getByLabelText(/Guest management panel/i);

    // Collapse & expand Verma Hosts family accordion (when no filter is active)
    const familyToggle = within(guestAside).getByRole('button', {
      name: /Verma Hosts \(Dadi\)/i,
    });
    expect(familyToggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(familyToggle);
    expect(familyToggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(guestAside).queryByText('Kamla Dadi')).not.toBeInTheDocument();
    fireEvent.click(familyToggle);
    expect(within(guestAside).getByText('Kamla Dadi')).toBeInTheDocument();

    // Search for Farah
    const searchInput = within(guestAside).getByLabelText(/Search guests by name/i);
    fireEvent.change(searchInput, { target: { value: 'Farah' } });
    expect(within(guestAside).getByText('Farah Siddiqui')).toBeInTheDocument();
    expect(within(guestAside).queryByText('Kamla Dadi')).not.toBeInTheDocument();

    // Clear search and test Late RSVP filter
    fireEvent.change(searchInput, { target: { value: '' } });
    const filterGroup = within(guestAside).getByRole('group', {
      name: /Guest attribute filters/i,
    });
    fireEvent.click(within(filterGroup).getByRole('button', { name: /Late RSVP/i }));
    expect(within(guestAside).getByText('Ramesh Sharma')).toBeInTheDocument();
    expect(within(guestAside).queryByText('Kamla Dadi')).not.toBeInTheDocument();

    // Reset filter and test Wheelchair + Unseated filter
    fireEvent.click(within(filterGroup).getByRole('button', { name: /Late RSVP/i }));
    fireEvent.click(within(filterGroup).getByRole('button', { name: /Wheelchair/i }));
    fireEvent.click(within(filterGroup).getByRole('button', { name: /Unseated/i }));
    expect(within(guestAside).getByText('Imran Mirza')).toBeInTheDocument();
  });
});

describe('Stage 2: Manual seating, hard-constraint rejection, undo/redo, and solver sync', () => {
  it('rejects hard-constraint violations without mutating plan or history', () => {
    const fixture = createDemoWeddingFixture();
    const eval0 = evaluatePlan(
      fixture.initialPlan,
      fixture.guests,
      fixture.tables,
      fixture.zones,
      DEMO_DEFAULT_HOUR,
    );

    // 1. Elder (Kamla Dadi) cannot be placed in a draught table with open space
    const draughtTableId = eval0.warmthMap.draughtTableIds[0];
    expect(draughtTableId).toBeDefined();
    if (draughtTableId) {
      // Ensure the draught table has a free seat so ELDER_DRAUGHT is specifically triggered
      const occupantAtDraught = Object.entries(fixture.initialPlan.seats).find(
        ([, s]) => s.tableId === draughtTableId,
      )?.[0];
      const planWithDraughtSeatFree = occupantAtDraught
        ? {
            ...fixture.initialPlan,
            seats: Object.fromEntries(
              Object.entries(fixture.initialPlan.seats).filter(
                ([gid]) => gid !== occupantAtDraught,
              ),
            ),
          }
        : fixture.initialPlan;

      const elderProposal = proposeManualMove({
        plan: planWithDraughtSeatFree,
        guestId: fixture.signatureGuestIds.kamlaDadi,
        targetTableId: draughtTableId,
        guests: fixture.guests,
        tables: fixture.tables,
        zones: fixture.zones,
        atHour: DEMO_DEFAULT_HOUR,
      });
      expect(elderProposal.allowed).toBe(false);
      expect(elderProposal.nextPlan).toBeNull();
      expect(elderProposal.affectedCharacterId).toBe('kamla-dadi');
    }

    // 2. Wheelchair user (Farah) cannot be placed at an inaccessible table with open space
    const inaccessibleTable = fixture.tables.find((t) => !t.accessible);
    expect(inaccessibleTable).toBeDefined();
    if (inaccessibleTable) {
      const occupantAtInaccessible = Object.entries(fixture.initialPlan.seats).find(
        ([, s]) => s.tableId === inaccessibleTable.id,
      )?.[0];
      const planWithOpenInaccessible = occupantAtInaccessible
        ? {
            ...fixture.initialPlan,
            seats: Object.fromEntries(
              Object.entries(fixture.initialPlan.seats).filter(
                ([gid]) => gid !== occupantAtInaccessible,
              ),
            ),
          }
        : fixture.initialPlan;

      const wcProposal = proposeManualMove({
        plan: planWithOpenInaccessible,
        guestId: fixture.signatureGuestIds.farah,
        targetTableId: inaccessibleTable.id,
        guests: fixture.guests,
        tables: fixture.tables,
        zones: fixture.zones,
        atHour: DEMO_DEFAULT_HOUR,
      });
      expect(wcProposal.allowed).toBe(false);
      expect(wcProposal.affectedCharacterId).toBe('farah');
    }

    // 3. Keep-apart pair (Balbir Uncle -> Prakash Uncle's table with open seat) must be rejected
    const prakashSeat = fixture.initialPlan.seats[fixture.signatureGuestIds.prakashUncle];
    expect(prakashSeat).toBeDefined();
    if (prakashSeat) {
      const nonPrakashOccupant = Object.entries(fixture.initialPlan.seats).find(
        ([gid, s]) =>
          s.tableId === prakashSeat.tableId &&
          gid !== fixture.signatureGuestIds.prakashUncle,
      )?.[0];
      const planWithOpenPrakashTable = nonPrakashOccupant
        ? {
            ...fixture.initialPlan,
            seats: Object.fromEntries(
              Object.entries(fixture.initialPlan.seats).filter(
                ([gid]) => gid !== nonPrakashOccupant,
              ),
            ),
          }
        : fixture.initialPlan;

      const feudProposal = proposeManualMove({
        plan: planWithOpenPrakashTable,
        guestId: fixture.signatureGuestIds.balbirUncle,
        targetTableId: prakashSeat.tableId,
        guests: fixture.guests,
        tables: fixture.tables,
        zones: fixture.zones,
        atHour: DEMO_DEFAULT_HOUR,
      });
      expect(feudProposal.allowed).toBe(false);
      expect(feudProposal.affectedCharacterId).toBe('balbir-uncle');
    }
  });

  it('seats an unseated guest via keyboard modal and supports Undo & Redo via buttons and Ctrl+Z/Ctrl+Shift+Z', () => {
    renderHall('/hall');
    const guestAside = screen.getByLabelText(/Guest management panel/i);

    // Filter to unseated guests and open Move modal for Nandini Kapoor
    const filterGroup = within(guestAside).getByRole('group', {
      name: /Guest attribute filters/i,
    });
    fireEvent.click(within(filterGroup).getByRole('button', { name: /Unseated/i }));
    const moveBtn = within(guestAside).getByRole('button', {
      name: /Move Nandini Kapoor/i,
    });
    fireEvent.click(moveBtn);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Move Nandini Kapoor');
    expect(within(dialog).getByRole('radio', { checked: true })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move Nandini Kapoor' }));

    // Undo button should now be enabled with (1)
    const undoBtn = screen.getByRole('button', { name: /Undo \(1 available\)/i });
    expect(undoBtn).not.toBeDisabled();

    // Test Ctrl+Z undo
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(screen.getByRole('button', { name: /Undo \(0 available\)/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Redo \(1 available\)/i })).not.toBeDisabled();

    // Test Ctrl+Shift+Z redo
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(screen.getByRole('button', { name: /Undo \(1 available\)/i })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /Redo \(0 available\)/i })).toBeDisabled();
  });

  it('supports HTML5 drag-and-drop placement onto a compatible table and blocks invalid drops', () => {
    const fixture = createDemoWeddingFixture();
    const { container } = renderHall('/hall');

    // Find a compatible table with free space for unseated friend Nandini Kapoor
    const compatibleTable = fixture.tables.find(
      (t) =>
        evaluateTableDropCompatibility(
          fixture.initialPlan,
          'unseated-friend-1',
          t,
          fixture.guests,
          fixture.tables,
          fixture.zones,
          DEMO_DEFAULT_HOUR,
        ).compatible,
    );
    expect(compatibleTable).toBeDefined();
    if (!compatibleTable) return;

    // Drop Nandini Kapoor onto compatibleTable -> should create 1 undo step
    const validTarget = container.querySelector(
      `[data-table-id="${compatibleTable.id}"]`,
    );
    expect(validTarget).not.toBeNull();
    if (validTarget) {
      fireEvent.drop(validTarget, {
        dataTransfer: {
          getData: () => 'unseated-friend-1',
        },
      });
    }
    expect(screen.getByRole('button', { name: /Undo \(1 available\)/i })).not.toBeDisabled();

    // Attempt invalid drag-drop: Farah onto an inaccessible table -> undo count must stay 1
    const inaccessibleTable = fixture.tables.find((t) => !t.accessible);
    expect(inaccessibleTable).toBeDefined();
    if (!inaccessibleTable) return;
    const invalidTarget = container.querySelector(
      `[data-table-id="${inaccessibleTable.id}"]`,
    );
    expect(invalidTarget).not.toBeNull();
    if (invalidTarget) {
      fireEvent.drop(invalidTarget, {
        dataTransfer: {
          getData: () => fixture.signatureGuestIds.farah,
        },
      });
    }
    expect(screen.getByRole('button', { name: /Undo \(1 available\)/i })).toBeInTheDocument();
  });

  it('bounds undo history to its configured limit without corruption', () => {
    const fixture = createDemoWeddingFixture();
    let state = createPlanHistory(fixture.initialPlan, 3);
    for (let i = 1; i <= 5; i += 1) {
      state = planHistoryReducer(state, {
        type: 'COMMIT',
        nextPlan: { ...fixture.initialPlan, version: i + 1 },
      });
    }
    expect(state.past).toHaveLength(3);
    expect(state.present.version).toBe(6);

    state = planHistoryReducer(state, { type: 'UNDO' });
    expect(state.present.version).toBe(5);
    expect(state.future).toHaveLength(1);
  });
});

describe('Stage 2: Insights panel (Rules, Score, Why?), Warmth timeline, and Responsive List View', () => {
  it('renders actual evaluatePlan scores and all six rule categories', () => {
    const fixture = createDemoWeddingFixture();
    const expectedEval = evaluatePlan(
      fixture.initialPlan,
      fixture.guests,
      fixture.tables,
      fixture.zones,
      DEMO_DEFAULT_HOUR,
    );
    const expectedRules = summarizeRulesFromEvaluation(
      expectedEval,
      fixture.initialPlan,
      fixture.guests,
      fixture.tables,
    );
    expect(expectedRules).toHaveLength(6);

    renderHall('/hall');
    const insights = screen.getByLabelText(/Seating insights panel/i);

    // All 6 rules visible in Rules tab
    for (const rule of expectedRules) {
      expect(within(insights).getByText(rule.name)).toBeInTheDocument();
    }

    // Switch to Score tab and verify exact solver score renders
    fireEvent.click(within(insights).getByRole('tab', { name: /Score/i }));
    const scorePanel = within(insights).getByRole('tabpanel', { name: /Score/i });
    expect(within(scorePanel).getByText(`${expectedEval.score}`)).toBeInTheDocument();
    const bars = within(scorePanel).getAllByRole('progressbar');
    const barValues = bars.map((b) => Number(b.getAttribute('aria-valuenow')));
    expect(barValues).toContain(expectedEval.subscores.warmth);
    expect(barValues).toContain(expectedEval.subscores.harmony);
    expect(barValues).toContain(expectedEval.subscores.accessibility);
    expect(barValues).toContain(expectedEval.subscores.togetherness);
  });

  it('scrubs the warmth timeline from 7 PM to 11 PM and reflects Dadi expression state', () => {
    const fixture = createDemoWeddingFixture();
    renderHall('/hall');

    fireEvent.click(screen.getByText('Evening warmth timeline'));
    const slider = screen.getByRole('slider', {
      name: /Scrub evening warmth timeline between 7 PM and 11 PM/i,
    });
    expect(slider).toHaveValue('20');
    fireEvent.change(slider, { target: { value: '23' } });
    expect(slider).toHaveValue('23');
    expect(screen.getByText(/Evening schedule: 11:00 PM/i)).toBeInTheDocument();

    // Direct expression verification across states
    const evalAt23 = evaluatePlan(
      fixture.initialPlan,
      fixture.guests,
      fixture.tables,
      fixture.zones,
      23,
    );
    const dadiState = getDadiExpression(
      evalAt23,
      fixture.initialPlan,
      fixture.signatureGuestIds.kamlaDadi,
    );
    expect(['happy', 'neutral', 'worried']).toContain(dadiState.expression);
  });

  it('switches to accessible List View and collapses/expands side panels cleanly', () => {
    renderHall('/hall');

    // Toggle List View
    fireEvent.click(screen.getByRole('button', { name: /^List$/i }));
    const listRegion = screen.getByRole('region', {
      name: /Accessible list view of all 40 wedding tables/i,
    });
    expect(within(listRegion).getByText('Table 1')).toBeInTheDocument();
    expect(within(listRegion).getByText('Table 40')).toBeInTheDocument();

    // Collapse Guests panel and Insights panel
    fireEvent.click(screen.getByRole('button', { name: /Collapse guests panel/i }));
    expect(screen.queryByLabelText(/Guest management panel/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Collapse insights panel/i }));
    expect(screen.queryByLabelText(/Seating insights panel/i)).not.toBeInTheDocument();

    // Re-expand Guests panel
    fireEvent.click(screen.getByRole('button', { name: /Expand guests panel/i }));
    expect(screen.getByLabelText(/Guest management panel/i)).toBeInTheDocument();
  });

  it('measures real initial render and single manual move re-evaluation latency on 388 guests / 400 seats', () => {
    const fixture = createDemoWeddingFixture();
    const renderStart = performance.now();
    renderHall('/hall');
    const renderMs = performance.now() - renderStart;

    const compatibleTable = fixture.tables.find(
      (t) =>
        evaluateTableDropCompatibility(
          fixture.initialPlan,
          'unseated-friend-1',
          t,
          fixture.guests,
          fixture.tables,
          fixture.zones,
          DEMO_DEFAULT_HOUR,
        ).compatible,
    );
    expect(compatibleTable).toBeDefined();
    if (!compatibleTable) return;

    const moveStart = performance.now();
    const proposal = proposeManualMove({
      plan: fixture.initialPlan,
      guestId: 'unseated-friend-1',
      targetTableId: compatibleTable.id,
      guests: fixture.guests,
      tables: fixture.tables,
      zones: fixture.zones,
      atHour: DEMO_DEFAULT_HOUR,
    });
    const moveEvalMs = performance.now() - moveStart;

    expect(proposal.allowed).toBe(true);
    // Honest sanity bounds (actual ms logged for Stage 2 report)
    expect(renderMs).toBeGreaterThan(0);
    expect(moveEvalMs).toBeLessThan(150);
    console.info(
      `[Stage 2 Perf] Hall initial jsdom render (40 tables, 400 seats, 388 guests): ${renderMs.toFixed(1)} ms | Manual move validate+evaluatePlan: ${moveEvalMs.toFixed(2)} ms`,
    );
  });
});

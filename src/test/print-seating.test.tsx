import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluatePlan } from '../../shared/solver';
import { ToastProvider } from '../components';
import { createDemoWeddingFixture, DEMO_DEFAULT_HOUR } from '../fixtures/demoWedding';
import { PrintSeatingModal } from '../features/hall/print/PrintSeatingModal';
import { HallPage } from '../routes/HallPage';

const fixture = createDemoWeddingFixture();
const namedFamily = fixture.guests.find((guest) => fixture.initialPlan.seats[guest.id])?.familyId ?? '';
const longFamilyName = 'ABCDEFGHIJKLMNOPQRST family';
const originalFamily = fixture.families[namedFamily];
if (!originalFamily) throw new Error('Expected a sample family');
const committed = {
  plan: { ...fixture.initialPlan, version: 7 },
  guests: fixture.guests.map((guest, index) => index === 0 ? { ...guest, name: 'Private Guest Canary' } : guest),
  families: { ...fixture.families, [namedFamily]: { ...originalFamily, name: longFamilyName } },
  tables: fixture.tables,
  zones: fixture.zones,
  weddingName: fixture.fixtureLabel,
  evaluation: evaluatePlan(fixture.initialPlan, fixture.guests, fixture.tables, fixture.zones, DEMO_DEFAULT_HOUR),
};

afterEach(() => {
  act(() => window.dispatchEvent(new Event('afterprint')));
  vi.restoreAllMocks();
});

function printDocument() {
  act(() => window.dispatchEvent(new Event('beforeprint')));
  const root = document.getElementById('print-root');
  if (!root) throw new Error('Expected printable document');
  return root;
}

function modal(previewActive = false) {
  render(<PrintSeatingModal open onClose={vi.fn()} source={committed} previewActive={previewActive} />);
  return screen.getByRole('dialog', { name: 'Print seating plan' });
}

describe('Print seating plan', () => {
  it('opens from the Hall menu, invokes print once, and cleans up the portal', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<MemoryRouter initialEntries={['/hall']}><ToastProvider><HallPage /></ToastProvider></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Print seating plan' }));
    const dialog = screen.getByRole('dialog', { name: 'Print seating plan' });
    expect(document.getElementById('print-root')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalledTimes(1);
    expect(document.getElementById('print-root')).toHaveAttribute('aria-hidden', 'true');
    fireEvent(window, new Event('afterprint'));
    expect(document.getElementById('print-root')).toBeNull();
  });

  it('renders the true layout and numbers without revealing guest names', () => {
    modal();
    const root = printDocument();
    const map = root.querySelector('svg');
    expect(map).toBeInTheDocument();
    const tables = map?.querySelectorAll('[data-blueprint-table]');
    expect(tables).toHaveLength(40);
    tables?.forEach((table) => {
      expect(table).toHaveTextContent(table.getAttribute('data-blueprint-table') ?? '');
    });
    expect(map?.querySelector('[data-print-mandap]')).toHaveTextContent('MANDAP');
    expect(map?.querySelector('[data-print-door]')).toHaveTextContent('ENTRANCE');
    const title = map?.querySelector('[data-print-title-block]');
    expect(title).toHaveTextContent('Plan v7');
    expect(title).toHaveTextContent(new RegExp(`${committed.evaluation.hardViolationCount} hard-rule violation`));
    expect(map).toHaveTextContent('ABCDEFGHIJKLMNO…');
    expect(map).not.toHaveTextContent(longFamilyName);
    expect(map).not.toHaveTextContent('Private Guest Canary');
    const textNodes = [...(map?.querySelectorAll('text') ?? [])].map((node) => node.textContent);
    for (const guest of committed.guests) {
      expect(textNodes).not.toContain(guest.name);
    }
    expect(map?.querySelector('[data-print-accessible]')).toBeNull();
    expect(root.querySelector('[data-care-marker]')).toBeNull();
    expect(root).not.toHaveTextContent('Wheelchair-accessible tables');
  });

  it('honors print options and enables care markers only on request', () => {
    const dialog = modal();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Table numbers only' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Show heaters, door and draught side' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Classic blue background' }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Show care markers (elder / wheelchair)' }));
    const root = printDocument();
    const map = root.querySelector('.print-blueprint-svg');
    expect(map).toHaveAttribute('data-classic', 'true');
    expect(map?.querySelector('[data-print-family]')).toBeNull();
    expect(map?.querySelector('[data-print-door]')).toBeNull();
    expect(map?.querySelectorAll('[data-print-accessible]')).toHaveLength(fixture.tables.filter((table) => table.accessible).length);
    expect(root.querySelector('[data-care-marker="elder"]')).toHaveTextContent('E');
    expect(root.querySelector('[data-care-marker="wheelchair"]')).toHaveTextContent('W');
  });

  it('lists seated guests once by table and uses the blueprint grid in the lists', () => {
    modal();
    const root = printDocument();
    const seated = committed.guests.filter((guest) => committed.plan.seats[guest.id]);
    expect([...root.querySelectorAll('[data-seated-guest]')].map((guest) => guest.getAttribute('data-seated-guest')).sort())
      .toEqual(seated.map((guest) => guest.id).sort());
    const waiting = [...root.querySelectorAll('.print-waiting-list li')].map((guest) => guest.textContent);
    expect(waiting).toEqual(committed.guests.filter((guest) => !committed.plan.seats[guest.id]).map((guest) => guest.name));

    // The first fixture table has its centre at (230, 260), in the third 100-unit column and row.
    expect(root.querySelector('[data-blueprint-table="T1"]')).toHaveAttribute('data-map-ref', 'C3');
    expect(root.querySelector('[data-print-table="T1"] h3')).toHaveTextContent('T1 · C3');
    expect(root.querySelector('[aria-labelledby="print-families"] tbody')).toHaveTextContent('C3');
  });

  it('labels printing during a preview and retains the committed version', () => {
    const dialog = modal(true);
    expect(dialog).toHaveTextContent('The Late RSVP preview is excluded.');
    expect(printDocument().querySelector('[data-print-title-block]')).toHaveTextContent('Plan v7');
  });

  it('explains why the action is unavailable without a committed plan', () => {
    render(<PrintSeatingModal open onClose={vi.fn()} source={null} previewActive={false} />);
    expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled();
    expect(screen.getByText('Commit a seating plan before printing.')).toBeInTheDocument();
  });
});

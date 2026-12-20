import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components';
import { HallGuide } from '../features/hall/HallGuide';
import { HallPage } from '../routes/HallPage';

describe('Guided Hall shell', () => {
  it('links the journey and keeps the core seating actions visible', () => {
    render(<MemoryRouter initialEntries={['/hall']}><ToastProvider><HallPage /></ToastProvider></MemoryRouter>);
    const journey = screen.getByRole('list', { name: 'Planning journey' });
    expect(within(journey).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/', '/hall', '/hall/sim']);
    expect(within(journey).getByRole('link', { name: 'Plan the hall' })).toHaveAttribute('aria-current', 'step');
    const centre = screen.getByRole('heading', { name: 'Seating plan' }).closest('.hall-center');
    expect(centre?.querySelectorAll('.btn--primary')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Undo \(0 available\)/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Late RSVP Repair' })).toBeVisible();
    expect(screen.getByRole('button', { name: /Auto-seat \((AWS|Configure AWS API)\)/ })).toBeVisible();
  });

  it('guides unseated guests toward the roster and a safe plan toward rehearsal', () => {
    const showGuests = vi.fn();
    const rehearse = vi.fn();
    const props = {
      expression: 'neutral' as const, rules: [], working: false, compareCount: null, apiConfigured: false,
      onShowRule: vi.fn(), onShowGuests: showGuests, onAutoSeat: vi.fn(), onCompare: vi.fn(), onRehearse: rehearse,
    };
    const view = render(<HallGuide {...props} unseated={6} />);
    expect(screen.getByRole('status')).toHaveTextContent('6 guests still need a seat');
    fireEvent.click(screen.getByRole('button', { name: 'Open guest list' }));
    expect(showGuests).toHaveBeenCalledOnce();
    view.rerender(<HallGuide {...props} unseated={0} />);
    expect(screen.getByRole('status')).toHaveTextContent('Plan looks good. Ready to rehearse?');
    fireEvent.click(screen.getByRole('button', { name: 'Open Chaos Simulator' }));
    expect(rehearse).toHaveBeenCalledOnce();
  });
});

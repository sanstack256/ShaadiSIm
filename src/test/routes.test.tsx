import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../App';

function renderAt(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <App />
    </MemoryRouter>,
  );
}

describe('Route resolution', () => {
  it('renders the landing page at /', () => {
    renderAt('/');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '400 guests. One draught. Two uncles who will not share a table.',
      }),
    ).toBeInTheDocument();
  });

  it('renders the interactive Hall planner at /hall', async () => {
    renderAt('/hall');
    expect(
      await screen.findByLabelText(/Wedding hall floor plan with 40 tables and 400 seats/i, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Guest management panel/i),
    ).toBeInTheDocument();
  });

  it('activates Demo Mode at /hall?demo=1', async () => {
    renderAt('/hall?demo=1');
    expect(await screen.findByText(/Demo Mode \(\?demo=1\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(screen.getByRole('button', { name: 'Exit Demo' })).toBeInTheDocument();
  });

  it('renders the dark-theme Simulator shell at /hall/sim', async () => {
    renderAt('/hall/sim');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /Chaos Rehearsal Simulator/i,
      }),
    ).toBeInTheDocument();
    expect(document.querySelector('[data-theme="night"]')).toBeInTheDocument();
  });

  it('handles unknown routes gracefully with Chintu 404 screen', () => {
    renderAt('/non-existent-room');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Chintu hid this page behind the balloons\./i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Back to the Hall/i }),
    ).toBeInTheDocument();
  });
});

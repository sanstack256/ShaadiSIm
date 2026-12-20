import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../routes/LandingPage';

function RouteMarker() {
  const { pathname, search } = useLocation();
  return <output aria-label="Current route">{pathname}{search}</output>;
}

function renderReducedLanding() {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    matches: query.includes('prefers-reduced-motion') || query.includes('pointer:fine'),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  render(<MemoryRouter><LandingPage /><RouteMarker /></MemoryRouter>);
}

afterEach(() => vi.restoreAllMocks());

describe('Landing motion', () => {
  it('keeps all five beats and the accessible headline with reduced motion', () => {
    renderReducedLanding();
    expect(screen.getByRole('heading', {
      level: 1, name: '400 guests. One draught. Two uncles who will not share a table.',
    })).toBeInTheDocument();
    for (const id of ['dadi', 'uncles', 'farah', 'sharmas', 'chintu']) {
      expect(document.getElementById(`beat-${id}`)).toBeInTheDocument();
    }
    expect(screen.queryByTestId('custom-cursor')).not.toBeInTheDocument();
    expect(document.querySelector('.landing-intro, canvas')).toBeNull();
    expect(document.querySelectorAll('.landing-marquee-group')).toHaveLength(1);
  });

  it.each([
    ['Open the Hall', '/hall'],
    ['Launch Demo Mode', '/hall?demo=1'],
    ['Chaos Simulator', '/hall/sim'],
  ])('navigates immediately from %s', (name, destination) => {
    renderReducedLanding();
    const hero = screen.getByRole('heading', { level: 1 }).closest('section');
    if (!hero) throw new Error('Missing hero section');
    fireEvent.click(within(hero).getByRole('button', { name }));
    expect(screen.getByLabelText('Current route')).toHaveTextContent(destination);
  });

  it('opens and closes the existing architecture dialog', () => {
    renderReducedLanding();
    fireEvent.click(screen.getByRole('button', { name: 'AWS Stack' }));
    const dialog = screen.getByRole('dialog', { name: /ShaadiSim AWS Architecture/i });
    expect(dialog).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: 'Escape' });
  });
});

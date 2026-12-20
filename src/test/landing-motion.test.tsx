import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components';
import { LandingPage } from '../routes/LandingPage';

function mockMediaQueries(options: {
  readonly reducedMotion?: boolean;
  readonly finePointer?: boolean;
}) {
  const { reducedMotion = false, finePointer = true } = options;
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion')
        ? reducedMotion
        : query.includes('pointer: fine')
          ? finePointer
          : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function renderLanding() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <ToastProvider>
        <LandingPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Experimental Kinetic Typography Homepage (GSAP + ScrollTrigger)', () => {
  it('renders all 8 character-free kinetic acts on desktop, enables pinned & horizontal scenes, and cleans up ScrollTriggers on unmount', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1440,
    });
    mockMediaQueries({ reducedMotion: false, finePointer: true });
    window.scrollTo = vi.fn();

    const { unmount } = renderLanding();

    // Non-negotiable visual rule: zero character illustrations or <img> elements on /
    expect(document.querySelectorAll('[data-character-id]')).toHaveLength(0);
    expect(document.querySelectorAll('img')).toHaveLength(0);

    // Custom desktop cursor mounted on fine pointer
    expect(screen.getByTestId('custom-cursor')).toBeInTheDocument();

    // Act 01: Hero Typographic Explosion (accessible single h1 despite SplitText spans)
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /400 GUESTS\. 40 TABLES\. ONE BIG PROBLEM\./i,
      }),
    ).toBeInTheDocument();

    // Act 02: Desktop pinned 220vh Kinetic Numbers
    expect(document.querySelector('[data-pinned-numbers="true"]')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'GUESTS' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'TABLES' })).toBeInTheDocument();

    // Act 03: Family Drama / Text Collision
    expect(screen.getByText('TWO UNCLES.')).toBeInTheDocument();
    expect(screen.getByText('ONE TABLE.')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /ABSOLUTELY NOT\./i }),
    ).toBeInTheDocument();

    // Act 04: Desktop pinned Five Rules
    expect(document.querySelector('[data-pinned-rules="true"]')).toBeInTheDocument();
    expect(screen.getByText('Elders stay warm.')).toBeInTheDocument();
    expect(screen.getByText('Wheelchair aisles stay clear.')).toBeInTheDocument();
    expect(screen.getByText('Feuding guests stay apart.')).toBeInTheDocument();
    expect(
      screen.getByText('Families stay together where possible.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Late RSVPs require minimal disruption.'),
    ).toBeInTheDocument();

    // Act 05: Desktop Horizontal Scroll Transformation (300vw)
    expect(document.querySelector('[data-horizontal-scene="pinned"]')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'THE PROBLEM.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'THE SOLVER.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'THE SOLUTION.' })).toBeInTheDocument();

    // Act 06: Intelligence Reveal + Sequential Pipeline + AWS Modal
    expect(
      screen.getByRole('heading', { name: /NOT JUST SEATING\..*CONSTRAINT INTELLIGENCE\./i }),
    ).toBeInTheDocument();
    const pipeline = screen.getByRole('region', {
      name: /Constraint solving pipeline/i,
    });
    expect(within(pipeline).getByText('GUESTS')).toBeInTheDocument();
    expect(within(pipeline).getByText('RULES')).toBeInTheDocument();
    expect(within(pipeline).getByText('SOLVER')).toBeInTheDocument();
    expect(within(pipeline).getByText('REPAIR')).toBeInTheDocument();
    expect(within(pipeline).getByText('PLAN')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Inspect AWS Architecture/i }),
    );
    expect(
      screen.getByRole('dialog', { name: /ShaadiSim AWS Architecture/i }),
    ).toBeInTheDocument();

    // Act 07: Chaos Transition
    expect(
      screen.getByRole('heading', { name: /EVERYTHING\s*WILL\s*GO WRONG\./i }),
    ).toBeInTheDocument();
    expect(document.querySelector('.act-chaos[data-theme="night"]')).toBeInTheDocument();

    // Act 08: Final CTA
    expect(
      screen.getByRole('heading', { name: /MAKE ROOM\.\s*FOR EVERYONE\./i }),
    ).toBeInTheDocument();

    // GSAP ScrollTriggers were registered during desktop mount and must cleanly revert on unmount
    expect(ScrollTrigger.getAll().length).toBeGreaterThan(0);
    unmount();
    expect(ScrollTrigger.getAll()).toHaveLength(0);
  });

  it('adapts cleanly for mobile (390px) with non-pinned vertical layouts and native cursor', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });
    mockMediaQueries({ reducedMotion: false, finePointer: false });

    renderLanding();

    expect(screen.queryByTestId('custom-cursor')).not.toBeInTheDocument();
    expect(document.querySelector('[data-pinned-numbers="false"]')).toBeInTheDocument();
    expect(document.querySelector('[data-pinned-rules="false"]')).toBeInTheDocument();
    expect(document.querySelector('[data-horizontal-scene="vertical"]')).toBeInTheDocument();
    expect(document.querySelector('[data-magnetic-active="true"]')).not.toBeInTheDocument();
  });

  it('respects prefers-reduced-motion by disabling scrubbed pins, custom cursor, and magnetic pull while preserving all content', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1440,
    });
    mockMediaQueries({ reducedMotion: true, finePointer: true });

    renderLanding();

    expect(screen.queryByTestId('custom-cursor')).not.toBeInTheDocument();
    expect(document.querySelector('[data-pinned-numbers="false"]')).toBeInTheDocument();
    expect(document.querySelector('[data-pinned-rules="false"]')).toBeInTheDocument();
    expect(document.querySelector('[data-horizontal-scene="vertical"]')).toBeInTheDocument();
    expect(document.querySelector('[data-magnetic-active="true"]')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /400 GUESTS\. 40 TABLES\. ONE BIG PROBLEM\./i,
      }),
    ).toBeInTheDocument();
  });
});

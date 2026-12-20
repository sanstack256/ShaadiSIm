import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components';
import { LandingPage } from '../routes/LandingPage';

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

describe('Homepage Redesign: Motion Architecture & Editorial Storytelling', () => {
  it('renders the cinematic hero, kinetic interlude, desktop pinned 5-chapter stage, animated pipeline, cast showcase, and chaos transition', async () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1440,
    });
    window.scrollTo = vi.fn();

    renderLanding();

    // Act 0: Hero masked headline remains accessible as a single coherent h1
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /400 guests\. One draught\. Two uncles who will not share a table\./i,
      }),
    ).toBeInTheDocument();

    // Kinetic Typography Interlude
    expect(
      screen.getByLabelText(/Scale of the winter wedding seating challenge/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/One very complicated family\./i)).toBeInTheDocument();

    // Act 1: Desktop pinned 500vh story track active
    const pinnedSection = document.querySelector('[data-pinned-story="true"]');
    expect(pinnedSection).toBeInTheDocument();

    // Resolve Beat 1 (Kamla Dadi) inside pinned stage
    fireEvent.click(
      screen.getByRole('button', { name: /Move Dadi Near Heater/i }),
    );
    expect(
      screen.getByText(/Interactive Wedding Story · 1\/5 Rules Learned/i),
    ).toBeInTheDocument();

    // Jump to Chapter 02 via pinned stage tab and wait for AnimatePresence chapter transition
    const chapterTabs = screen.getByRole('tablist', { name: /Story chapters/i });
    fireEvent.click(within(chapterTabs).getByRole('tab', { name: /02.*Feuds/i }));
    expect(
      await screen.findByRole('button', { name: /Separate Across the Hall/i }),
    ).toBeInTheDocument();

    // Act 2: Interactive Animated Pipeline tabs
    const pipelineTabs = screen.getByRole('tablist', {
      name: /Intelligence pipeline stages/i,
    });
    fireEvent.click(
      within(pipelineTabs).getByRole('tab', {
        name: /Immutable DynamoDB Versioning/i,
      }),
    );
    expect(screen.getByText('PLAN#v000002')).toBeInTheDocument();

    // Act 3: Editorial Cast Showcase
    const castList = screen.getByRole('list', { name: /Wedding characters/i });
    fireEvent.click(within(castList).getByRole('button', { name: /Farah/i }));
    expect(await screen.findByText('CAST 06 / 08')).toBeInTheDocument();

    // Act 4: Dramatic Dark Control Room Chaos Transition
    expect(
      screen.getByRole('heading', {
        name: /What if everything goes wrong at 9:15 PM\?/i,
      }),
    ).toBeInTheDocument();
    expect(document.querySelector('.cine-chaos[data-theme="night"]')).toBeInTheDocument();

    // Finale CTA
    expect(
      screen.getByRole('heading', {
        name: /Ready\? The baraat is 2 hours away\./i,
      }),
    ).toBeInTheDocument();
  });

  it('adapts the 5-chapter story cleanly into a non-pinned mobile layout below 1024px', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });

    renderLanding();

    const adaptedSection = document.querySelector('[data-pinned-story="false"]');
    expect(adaptedSection).toBeInTheDocument();

    // All 5 chapters are immediately accessible without pinned scroll trapping
    expect(
      screen.getByRole('button', { name: /Move Dadi Near Heater/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Separate Across the Hall/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Clear Farah’s Aisle Route/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Let The Late Sharmas In/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Preview Chaos Recovery/i }),
    ).toBeInTheDocument();
  });
});

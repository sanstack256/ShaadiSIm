import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppNav } from '../components';

describe('Responsive application navigation', () => {
  it('marks the active route and journey step accurately', () => {
    render(
      <MemoryRouter initialEntries={['/hall?demo=1']}>
        <AppNav activeStage="hall" />
      </MemoryRouter>,
    );

    const primaryNav = screen.getByRole('navigation', {
      name: 'Primary navigation',
    });
    const demoLink = primaryNav.querySelector('a[href="/hall?demo=1"]');
    expect(demoLink).toHaveAttribute('aria-current', 'page');

    const stepper = screen.getByLabelText('Planning journey');
    expect(stepper.querySelector('[aria-current="step"]')).toHaveTextContent(
      'Plan the hall',
    );
  });

  it('toggles the mobile navigation drawer and closes it after link selection', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AppNav activeStage="story" />
      </MemoryRouter>,
    );

    const toggleButton = screen.getByLabelText(/Open navigation menu/i);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');

    const mobileNav = screen.getByLabelText('Mobile navigation');
    expect(mobileNav).toHaveClass('app-nav__mobile-drawer--open');

    const mobileHallLink = mobileNav.querySelector('a[href="/hall"]');
    expect(mobileHallLink).not.toBeNull();
    if (mobileHallLink) {
      fireEvent.click(mobileHallLink);
    }

    expect(
      screen.getByLabelText(/Open navigation menu/i),
    ).toHaveAttribute('aria-expanded', 'false');
  });
});

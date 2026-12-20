import { AppJourneyNav } from './AppJourneyNav';
import { useEffect, useState, type ReactNode, type ComponentProps } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BookOpen,
  Flame,
  LayoutGrid,
  Menu,
  PlayCircle,
  Snowflake,
  X,
} from 'lucide-react';
import type { JourneyStageId } from '../domain/types';
import { cn } from '../utils/cn';
import './AppNav.css';

export interface AppNavProps {
  readonly variant?: 'app';
  readonly actions?: ComponentProps<typeof AppJourneyNav>['actions'];
  readonly demo?: boolean;
  readonly activeStage: JourneyStageId;
  readonly rightSlot?: ReactNode;
  readonly transparentAtTop?: boolean;
  readonly heroDark?: boolean;
  readonly overlayScrolled?: boolean;
  readonly overlayHidden?: boolean;
}

interface NavItem {
  readonly to: string;
  readonly label: string;
  readonly icon: ReactNode;
  readonly match: (pathname: string, search: string) => boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    to: '/',
    label: 'Story',
    icon: <BookOpen size={16} aria-hidden="true" />,
    match: (pathname) => pathname === '/',
  },
  {
    to: '/hall',
    label: 'The Hall',
    icon: <LayoutGrid size={16} aria-hidden="true" />,
    match: (pathname, search) =>
      pathname === '/hall' && !new URLSearchParams(search).has('demo'),
  },
  {
    to: '/hall?demo=1',
    label: 'Demo Mode',
    icon: <PlayCircle size={16} aria-hidden="true" />,
    match: (pathname, search) =>
      pathname === '/hall' && new URLSearchParams(search).get('demo') === '1',
  },
  {
    to: '/hall/sim',
    label: 'Simulator',
    icon: <Flame size={16} aria-hidden="true" />,
    match: (pathname) => pathname === '/hall/sim',
  },
];

const JOURNEY_STEPS: readonly { readonly id: JourneyStageId; readonly label: string }[] = [
  { id: 'story', label: 'Meet the guests' },
  { id: 'hall', label: 'Plan the hall' },
  { id: 'simulator', label: 'Rehearse' },
];

export function AppNav(props: AppNavProps) {
  if (props.variant === 'app') {
    return <AppJourneyNav stage={props.activeStage} right={props.rightSlot} actions={props.actions} demo={props.demo} />;
  }
  return <StoryNav {...props} />;
}

function StoryNav({
  activeStage,
  rightSlot,
  transparentAtTop = false,
  heroDark = false,
  overlayScrolled,
  overlayHidden,
}: AppNavProps) {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (overlayScrolled !== undefined) return;
    if (!transparentAtTop) {
      setScrolled(true);
      return;
    }
    const handleScroll = () => {
      setScrolled(window.scrollY > 60);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [transparentAtTop, overlayScrolled]);

  const isScrolled = overlayScrolled ?? scrolled;

  return (
    <header
      className={cn(
        'app-nav',
        transparentAtTop && 'app-nav--overlay',
        transparentAtTop && !isScrolled && 'app-nav--transparent',
        transparentAtTop && !isScrolled && heroDark && 'app-nav--on-dark',
        transparentAtTop && isScrolled && 'app-nav--scrolled',
      )}
      data-nav-hidden={overlayHidden && !mobileMenuOpen ? 'true' : undefined}
      data-nav-scrolled={isScrolled ? 'true' : 'false'}
    >
      <div className="container app-nav__inner">
        <Link
          to="/"
          className="app-nav__brand"
          onClick={() => setMobileMenuOpen(false)}
        >
          <span className="app-nav__brand-mark" aria-hidden="true">
            <Snowflake size={18} />
          </span>
          <span>ShaadiSim</span>
        </Link>

        <ol className="app-nav__stepper" aria-label="Planning journey">
          {JOURNEY_STEPS.map((step) => {
            const isActive = step.id === activeStage;
            return (
              <li
                key={step.id}
                className={cn(
                  'app-nav__step',
                  isActive && 'app-nav__step--active',
                )}
                aria-current={isActive ? 'step' : undefined}
              >
                <span className="app-nav__step-dot" aria-hidden="true" />
                <span>{step.label}</span>
              </li>
            );
          })}
        </ol>

        <nav className="app-nav__links" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = item.match(location.pathname, location.search);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'app-nav__link',
                  active && 'app-nav__link--active',
                )}
                aria-current={active ? 'page' : undefined}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="app-nav__actions">
          {rightSlot}
          <button
            type="button"
            className="app-nav__menu-btn"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? (
              <X size={20} aria-hidden="true" />
            ) : (
              <Menu size={20} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <nav
        id="mobile-nav-drawer"
        aria-label="Mobile navigation"
        className={cn(
          'app-nav__mobile-drawer',
          mobileMenuOpen && 'app-nav__mobile-drawer--open',
        )}
      >
        {NAV_ITEMS.map((item) => {
          const active = item.match(location.pathname, location.search);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                'app-nav__link',
                active && 'app-nav__link--active',
              )}
              aria-current={active ? 'page' : undefined}
              onClick={() => setMobileMenuOpen(false)}
            >
              {item.icon}
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

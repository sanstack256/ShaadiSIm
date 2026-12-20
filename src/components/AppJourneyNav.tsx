import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, Ellipsis, Menu, Snowflake } from 'lucide-react';
import type { JourneyStageId } from '../domain/types';
import './AppJourneyNav.css';

type Action = { label: string; ariaLabel?: string } & ({ to: string } | { onClick: () => void });
const steps = [
  { id: 'story', label: 'Meet the guests', to: '/' },
  { id: 'hall', label: 'Plan the hall', to: '/hall' },
  { id: 'simulator', label: 'Rehearse', to: '/hall/sim' },
] as const;

export function AppJourneyNav({ stage, right, actions = [], demo }: {
  stage: JourneyStageId; right?: ReactNode; actions?: readonly Action[]; demo?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = steps.findIndex((step) => step.id === stage);
  const close = () => { setOpen(false); trigger.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target) && !trigger.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      if (!menu.current?.contains(document.activeElement) && document.activeElement !== trigger.current) return;
      const items = [...(menu.current?.querySelectorAll<HTMLElement>('a,button') ?? [])].filter((item) => item.offsetParent !== null);
      if (!items.length) return;
      event.preventDefault();
      const index = items.findIndex((item) => item === document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : index < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1)
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return <header className="app-journey">
    <div className="app-journey__bar">
      <div className="app-journey__brand">
        <Link to="/" className="app-nav__brand">
          <span className="app-nav__brand-mark" aria-hidden="true"><Snowflake size={18} /></span>
          ShaadiSim
        </Link>
        {demo && <span className="status-chip status-chip--warm">Demo mode</span>}
      </div>
      <nav className="app-journey__steps" aria-label="Primary navigation">
        <ol aria-label="Planning journey">
          {steps.map(({ id: step, label, to }, index) => <li key={step}>
            <Link to={to} aria-current={index === current ? 'step' : undefined} data-done={index < current}>
              <span className="app-journey__dot" aria-hidden="true">{index < current && <Check size={14} />}</span>
              {label}
            </Link>
          </li>)}
        </ol>
      </nav>
      <div className="app-journey__right">
        {right}
        <div className="app-journey__menu" data-mobile-only={actions.length === 0}>
          <button ref={trigger} type="button" className="app-journey__trigger"
            aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>
            <Ellipsis className="app-journey__ellipsis" size={20} aria-hidden="true" />
            <Menu className="app-journey__hamburger" size={20} aria-hidden="true" />
          </button>
          <div id={id} ref={menu} hidden={!open} className="app-journey__dropdown">
            <div className="app-journey__mobile-steps">
              {steps.map(({ id: step, label, to }) =>
                <Link key={step} to={to} aria-current={step === stage ? 'step' : undefined} onClick={close}>{label}</Link>,
              )}
            </div>
            {actions.map((action) => 'to' in action
              ? <Link key={action.label} to={action.to} aria-label={action.ariaLabel} onClick={close}>{action.label}</Link>
              : <button key={action.label} type="button" aria-label={action.ariaLabel} onClick={() => { close(); action.onClick(); }}>{action.label}</button>)}
          </div>
        </div>
      </div>
    </div>
    <div className="app-journey__caption">Step {current + 1} of 3 · {steps[current]?.label}</div>
  </header>;
}

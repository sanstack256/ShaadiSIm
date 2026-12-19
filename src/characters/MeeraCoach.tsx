import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, HelpCircle, Volume2, VolumeX, X } from 'lucide-react';
import type { CharacterExpression } from '../domain/types';
import { motionDurationSec, motionSpring } from '../design-system';
import { cn } from '../utils/cn';
import { CharacterFigure } from './CharacterFigure';
import './MeeraCoach.css';

export interface MeeraCoachAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface MeeraCoachProps {
  readonly message: string;
  readonly expression?: CharacterExpression;
  readonly variant?: 'floating' | 'docked';
  readonly primaryAction?: MeeraCoachAction;
  readonly menuActions?: readonly MeeraCoachAction[];
  readonly className?: string;
}

export function MeeraCoach({
  message,
  expression = 'neutral',
  variant = 'floating',
  primaryAction,
  menuActions = [],
  className,
}: MeeraCoachProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [hintsMuted, setHintsMuted] = useState(false);

  return (
    <aside
      className={cn(
        'meera-coach',
        `meera-coach--${variant}`,
        className,
      )}
      aria-label="Meera planning assistant"
    >
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            className="meera-coach__menu"
            role="region"
            aria-label="Meera help menu"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: motionDurationSec.small }}
          >
            <div className="meera-coach__menu-header">
              <span>Meera&apos;s Checklist</span>
              <button
                type="button"
                className="meera-coach__menu-item"
                style={{ width: 'auto', minHeight: 32, padding: '4px 8px' }}
                onClick={() => setMenuOpen(false)}
                aria-label="Close Meera help menu"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {menuActions.map((action) => (
              <button
                key={action.label}
                type="button"
                className="meera-coach__menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  action.onClick();
                }}
              >
                <span>{action.label}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            ))}

            <button
              type="button"
              className="meera-coach__menu-item"
              onClick={() => setHintsMuted((prev) => !prev)}
            >
              <span>{hintsMuted ? 'Show Meera hints' : 'Mute Meera hints'}</span>
              {hintsMuted ? (
                <Volume2 size={15} aria-hidden="true" />
              ) : (
                <VolumeX size={15} aria-hidden="true" />
              )}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!hintsMuted && message && (
          <motion.div
            key={message}
            className="meera-coach__bubble"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={motionSpring}
          >
            <p className="meera-coach__bubble-text">{message}</p>
            {primaryAction && (
              <div className="meera-coach__bubble-actions">
                <button
                  type="button"
                  className="meera-coach__menu-item"
                  style={{ width: 'auto', minHeight: 36 }}
                  onClick={primaryAction.onClick}
                >
                  <span>{primaryAction.label}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="meera-coach__trigger-row">
        {variant === 'docked' && (
          <div className="meera-coach__meta">
            <span className="meera-coach__label">Meera (Coach)</span>
            <span className="meera-coach__sub">
              {hintsMuted ? 'Hints muted — click to open menu' : 'Click for help & shortcuts'}
            </span>
          </div>
        )}
        <button
          type="button"
          className="meera-coach__avatar-btn"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label="Open Meera help menu"
        >
          <CharacterFigure
            characterId="meera"
            expression={expression}
            size="sm"
            alt={`Meera coach (${expression})`}
          />
          {variant === 'floating' && (
            <HelpCircle size={18} aria-hidden="true" />
          )}
        </button>
      </div>
    </aside>
  );
}

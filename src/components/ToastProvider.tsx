import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { CharacterExpression, CharacterId } from '../domain/types';
import { CharacterFigure } from '../characters';
import { motionDurationSec, motionEase } from '../design-system';
import { cn } from '../utils/cn';
import {
  ToastContext,
  type ToastInput,
  type ToastTone,
} from './toastContext';
import './ToastProvider.css';

interface ToastRecord extends ToastInput {
  readonly id: number;
  readonly tone: ToastTone;
  readonly characterId: CharacterId;
}

const MAX_VISIBLE_TOASTS = 2;

function expressionForTone(tone: ToastTone): CharacterExpression {
  switch (tone) {
    case 'success':
      return 'happy';
    case 'warning':
      return 'worried';
    case 'info':
      return 'neutral';
  }
}

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (input: ToastInput) => {
      const id = nextIdRef.current++;
      const record: ToastRecord = {
        ...input,
        id,
        tone: input.tone ?? 'info',
        characterId: input.characterId ?? 'meera',
      };

      setToasts((prev) => [...prev.slice(-(MAX_VISIBLE_TOASTS - 1)), record]);

      const durationMs = input.durationMs ?? (document.querySelector('[data-surface="app"]') ? 4000 : 3500);
      if (durationMs > 0) {
        const timer = window.setTimeout(() => {
          dismiss(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="toast-stack"
        role="region"
        aria-label="Notifications"
        aria-live="polite"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              className={cn('toast-item', `toast-item--${toast.tone}`)}
              role="status"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{
                duration: motionDurationSec.small,
                ease: motionEase.out,
              }}
            >
              <CharacterFigure
                characterId={toast.characterId}
                expression={expressionForTone(toast.tone)}
                size="xs"
                alt=""
              />
              <div className="toast-item__body">
                <p className="toast-item__title">{toast.title}</p>
                {toast.description && (
                  <p className="toast-item__description">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                className="toast-item__dismiss"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

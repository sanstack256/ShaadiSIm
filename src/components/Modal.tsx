import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { motionDurationSec, motionSpring } from '../design-system';
import './Modal.css';

export interface ModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly appSize?: 'standard' | 'wide';
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  appSize,
}: ModalProps) {
  const reduced = Boolean(appSize && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);

        if (focusable.length === 0) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) return;

        if (event.shiftKey) {
          if (
            document.activeElement === first ||
            document.activeElement === dialogRef.current
          ) {
            event.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={appSize ? { opacity: 0, transition: { duration: reduced ? 0.001 : 0.12 } } : { opacity: 0 }}
          transition={{ duration: reduced ? 0.001 : motionDurationSec.small }}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            ref={dialogRef}
            className="modal-dialog" data-app-size={appSize}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            tabIndex={-1}
            initial={appSize ? { opacity: 0, y: reduced ? 0 : 8 } : { opacity: 0, scale: 0.96 }}
            animate={appSize ? { opacity: 1, y: 0 } : { opacity: 1, scale: 1 }}
            exit={appSize ? { opacity: 0, transition: { duration: reduced ? 0.001 : 0.12 } } : { opacity: 0, scale: 0.98 }}
            transition={appSize ? { duration: reduced ? 0.001 : 0.2, ease: [0.22, 1, 0.36, 1] } : motionSpring}
          >
            <div className="modal-dialog__header">
              <div>
                <h2 id={titleId} className="modal-dialog__title">
                  {title}
                </h2>
                {description && (
                  <p id={descriptionId} className="modal-dialog__description">
                    {description}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="modal-dialog__close"
                onClick={onClose}
                aria-label="Close modal"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className={appSize ? "modal-dialog__body" : undefined}>{children}</div>

            {footer && <div className="modal-dialog__footer">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

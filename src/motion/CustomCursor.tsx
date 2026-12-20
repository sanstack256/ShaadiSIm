import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '../utils/cn';
import { MOTION_CURSOR } from './motionConfig';
import { useFinePointer, useReducedMotion } from './useReducedMotion';
import './CustomCursor.css';

type CursorMode = 'default' | 'link' | 'interactive' | 'magnetic';

interface CursorVisualState {
  readonly mode: CursorMode;
  readonly label: string;
}

/**
 * Desktop pointer-fine custom cursor follower.
 * 10px coral dot → 28px link ring → 48px contextual label pill → 60px magnetic arrow ring.
 * Never rendered on touch devices or when `prefers-reduced-motion` is enabled.
 * Stops its rAF loop automatically when settled so idle CPU usage is zero.
 */
export function CustomCursor() {
  const reducedMotion = useReducedMotion();
  const finePointer = useFinePointer();
  const enabled = finePointer && !reducedMotion;

  const cursorRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [visual, setVisual] = useState<CursorVisualState>({
    mode: 'default',
    label: '',
  });

  useEffect(() => {
    if (!enabled) return undefined;

    let targetX = -100;
    let targetY = -100;
    let currentX = -100;
    let currentY = -100;
    let rafId = 0;
    let initialized = false;

    const tick = () => {
      rafId = 0;
      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * MOTION_CURSOR.followLerp;
      currentY += dy * MOTION_CURSOR.followLerp;

      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate3d(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px, 0)`;
      }

      if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const schedule = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const resolveTarget = (target: EventTarget | null): CursorVisualState => {
      if (!(target instanceof Element)) {
        return { mode: 'default', label: '' };
      }

      const magneticEl = target.closest('[data-cursor="magnetic"]');
      if (magneticEl) {
        return { mode: 'magnetic', label: '' };
      }

      const labelledEl = target.closest<HTMLElement>('[data-cursor-label]');
      if (labelledEl) {
        const label = labelledEl.dataset.cursorLabel ?? 'VIEW';
        return { mode: 'interactive', label };
      }

      const linkEl = target.closest('a, [role="link"]');
      if (linkEl) {
        return { mode: 'link', label: '' };
      }

      const btnEl = target.closest('button, [role="button"]');
      if (btnEl) {
        return { mode: 'interactive', label: 'OPEN' };
      }

      return { mode: 'default', label: '' };
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      targetX = event.clientX;
      targetY = event.clientY;

      if (!initialized) {
        currentX = targetX;
        currentY = targetY;
        initialized = true;
        setVisible(true);
      }

      schedule();

      const next = resolveTarget(event.target);
      setVisual((prev) =>
        prev.mode === next.mode && prev.label === next.label ? prev : next,
      );
    };

    const onPointerLeave = () => {
      setVisible(false);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [enabled]);

  if (!enabled) {
    return null;
  }

  return (
    <div
      ref={cursorRef}
      aria-hidden="true"
      data-testid="custom-cursor"
      className={cn(
        'custom-cursor',
        visible && 'custom-cursor--visible',
        visual.mode !== 'default' && `custom-cursor--${visual.mode}`,
      )}
    >
      <div className="custom-cursor__body">
        {visual.mode === 'interactive' && (
          <span className="custom-cursor__label">{visual.label}</span>
        )}
        {visual.mode === 'magnetic' && (
          <span className="custom-cursor__arrow">
            <ArrowUpRight size={18} strokeWidth={2.2} />
          </span>
        )}
      </div>
    </div>
  );
}

import { useEffect, type RefObject } from 'react';
import gsap from 'gsap';
import { GSAP_EASE } from './easing';
import { MOTION_DISTANCE } from './motionConfig';
import { useFinePointer, useReducedMotion } from './useReducedMotion';

export interface UseMagneticOptions {
  readonly disabled?: boolean;
  readonly maxX?: number;
  readonly maxY?: number;
}

/**
 * Restrained pointer-reactive magnetic translation for desktop CTA buttons.
 * Max ±12px X and ±8px Y by default; smoothly springs back to (0, 0) on leave.
 * Automatically disabled on touch devices and when `prefers-reduced-motion` is active.
 */
export function useMagnetic(
  targetRef: RefObject<HTMLElement | null>,
  options: UseMagneticOptions = {},
): boolean {
  const reducedMotion = useReducedMotion();
  const finePointer = useFinePointer();
  const maxX = options.maxX ?? MOTION_DISTANCE.desktop.magneticX;
  const maxY = options.maxY ?? MOTION_DISTANCE.desktop.magneticY;
  const active = !options.disabled && !reducedMotion && finePointer && maxX > 0;

  useEffect(() => {
    const el = targetRef.current;
    if (!el || !active) {
      if (el) {
        gsap.set(el, { x: 0, y: 0 });
      }
      return undefined;
    }

    const quickX = gsap.quickTo(el, 'x', {
      duration: 0.28,
      ease: GSAP_EASE.standardEntrance,
    });
    const quickY = gsap.quickTo(el, 'y', {
      duration: 0.28,
      ease: GSAP_EASE.standardEntrance,
    });

    const handleMove = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const relX = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const relY = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      const clampedX = Math.max(-1, Math.min(1, relX));
      const clampedY = Math.max(-1, Math.min(1, relY));
      quickX(clampedX * maxX);
      quickY(clampedY * maxY);
    };

    const handleLeave = () => {
      gsap.to(el, {
        x: 0,
        y: 0,
        duration: 0.45,
        ease: GSAP_EASE.controlledElastic,
        overwrite: 'auto',
      });
    };

    el.addEventListener('pointermove', handleMove);
    el.addEventListener('pointerleave', handleLeave);

    return () => {
      el.removeEventListener('pointermove', handleMove);
      el.removeEventListener('pointerleave', handleLeave);
      gsap.killTweensOf(el);
      gsap.set(el, { x: 0, y: 0 });
    };
  }, [targetRef, active, maxX, maxY]);

  return active;
}

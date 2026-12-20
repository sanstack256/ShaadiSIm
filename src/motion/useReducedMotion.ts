import { useEffect, useState } from 'react';
import { MOTION_BREAKPOINTS } from './motionConfig';

function readMediaQuery(query: string, fallback: boolean): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return fallback;
  }
  try {
    return window.matchMedia(query).matches;
  } catch {
    return fallback;
  }
}

/**
 * Reactively observes `(prefers-reduced-motion: reduce)`.
 * Safe in SSR and jsdom where `window.matchMedia` may be absent.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() =>
    readMediaQuery('(prefers-reduced-motion: reduce)', false),
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return reduced;
}

/**
 * Tracks whether the viewport meets desktop choreography width (>= 1024px).
 */
export function useIsDesktopMotion(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= MOTION_BREAKPOINTS.desktopPx;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => {
      setIsDesktop(window.innerWidth >= MOTION_BREAKPOINTS.desktopPx);
    };
    update();
    window.addEventListener('resize', update, { passive: true });
    return () => window.removeEventListener('resize', update);
  }, []);

  return isDesktop;
}

/**
 * Detects fine-pointer desktop capability (mouse / trackpad).
 * Used to disable custom cursor and magnetic pulls on touch devices.
 */
export function useFinePointer(): boolean {
  const [isFine, setIsFine] = useState<boolean>(() =>
    readMediaQuery('(hover: hover) and (pointer: fine)', false),
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    setIsFine(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setIsFine(event.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return isFine;
}

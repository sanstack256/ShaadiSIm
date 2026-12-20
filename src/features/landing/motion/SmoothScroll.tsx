import { useEffect, useState, type ReactNode } from 'react';
import Lenis from 'lenis';
import { SmoothContext, useLenis } from './smoothContext';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

export function SmoothScroll({ children }: { children: ReactNode }) {
  const reduce = usePrefersReducedMotion();
  const [lenis, setLenis] = useState<Lenis | null>(null);
  useEffect(() => {
    if (reduce || typeof ResizeObserver === 'undefined' || !window.matchMedia) return;
    const instance = new Lenis({
      lerp: 0.085, wheelMultiplier: 0.9, touchMultiplier: 1.15,
      smoothWheel: true, syncTouch: false,
    });
    let frame = 0;
    const tick = (time: number) => {
      instance.raf(time);
      frame = requestAnimationFrame(tick);
    };
    const visibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(tick);
    };
    visibility();
    setLenis(instance);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      cancelAnimationFrame(frame);
      instance.destroy();
    };
  }, [reduce]);
  return <SmoothContext.Provider value={reduce ? null : lenis}>{children}</SmoothContext.Provider>;
}

export function ScrollLock({ locked }: { locked: boolean }) {
  const lenis = useLenis();
  useEffect(() => {
    if (!locked || !lenis) return;
    const dialog = document.querySelector('.landing .modal-dialog');
    dialog?.setAttribute('data-lenis-prevent', '');
    lenis.stop();
    return () => {
      dialog?.removeAttribute('data-lenis-prevent');
      lenis.start();
    };
  }, [lenis, locked]);
  return null;
}

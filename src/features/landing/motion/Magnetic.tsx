import { forwardRef, useEffect, useRef, type ReactNode } from 'react';
import { motion, useSpring } from 'framer-motion';
import { springMagnet } from './presets';
import { useIsFinePointer } from './useIsFinePointer';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

export const Magnetic = forwardRef<HTMLSpanElement, { children: ReactNode; strength?: number; radius?: number }>(
  function Magnetic({ children, strength = 0.35, radius = 80 }, forwardedRef) {
    const host = useRef<HTMLSpanElement | null>(null);
    const fine = useIsFinePointer();
    const reduce = usePrefersReducedMotion();
    const x = useSpring(0, springMagnet);
    const y = useSpring(0, springMagnet);
    const labelX = useSpring(0, springMagnet);
    const labelY = useSpring(0, springMagnet);
    useEffect(() => {
      if (!fine || reduce) return;
      const reset = () => { x.set(0); y.set(0); labelX.set(0); labelY.set(0); };
      const update = (event: PointerEvent) => {
        if (event.pointerType === 'touch' || !host.current) return;
        const rect = host.current.getBoundingClientRect();
        const dx = event.clientX - (rect.left + rect.width / 2);
        const dy = event.clientY - (rect.top + rect.height / 2);
        const distance = Math.hypot(Math.max(0, Math.abs(dx) - rect.width / 2), Math.max(0, Math.abs(dy) - rect.height / 2));
        if (distance > radius) return reset();
        const clamp = (value: number) => Math.max(-14, Math.min(14, value * strength));
        x.set(clamp(dx)); y.set(clamp(dy)); labelX.set(clamp(dx) / 2); labelY.set(clamp(dy) / 2);
      };
      window.addEventListener('pointermove', update, { passive: true });
      document.addEventListener('pointerleave', reset);
      return () => {
        reset();
        window.removeEventListener('pointermove', update);
        document.removeEventListener('pointerleave', reset);
      };
    }, [fine, reduce, strength, radius, x, y, labelX, labelY]);

    return <span className="landing-magnet-anchor" ref={(node) => {
      host.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    }}><motion.span className="landing-magnet" style={{ x, y, '--label-x': labelX, '--label-y': labelY } as import('framer-motion').MotionStyle}>{children}</motion.span></span>;
  },
);

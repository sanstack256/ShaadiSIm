import { motion, useSpring, type MotionStyle } from 'framer-motion';
import type { ReactNode } from 'react';
import { useIsFinePointer } from './useIsFinePointer';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

export function TiltCard({ children, max = 7, glare = true, className, style, cursor }: {
  children: ReactNode; max?: number; glare?: boolean; className?: string; style?: MotionStyle;
  cursor?: 'Hover' | 'Play';
}) {
  const fine = useIsFinePointer();
  const reduce = usePrefersReducedMotion();
  const active = fine && !reduce;
  const rotateX = useSpring(0, { stiffness: 200, damping: 20 });
  const rotateY = useSpring(0, { stiffness: 200, damping: 20 });
  return <motion.div className={`landing-tilt ${className ?? ''}`} data-tilt={active}
    data-cursor={cursor ? 'view' : undefined} data-cursor-label={cursor}
    style={{ ...style, rotateX: active ? rotateX : 0, rotateY: active ? rotateY : 0, transformPerspective: 1000 }}
    onPointerMove={active ? (event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      rotateX.set((1 - y * 2) * max);
      rotateY.set((x * 2 - 1) * max);
      if (glare) {
        event.currentTarget.style.setProperty('--gx', `${x * 100}%`);
        event.currentTarget.style.setProperty('--gy', `${y * 100}%`);
      }
    } : undefined}
    onPointerLeave={() => { rotateX.set(0); rotateY.set(0); }}>
    {children}
    {glare && active && <span className="landing-tilt-glare" aria-hidden="true" />}
  </motion.div>;
}

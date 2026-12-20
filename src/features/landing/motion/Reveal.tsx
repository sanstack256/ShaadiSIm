import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { motionEase } from '../../../design-system';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

export function Reveal({ children, y = 40, delay = 0, amount = 0.25, once = true, duration = 0.9, className }: {
  children: ReactNode; y?: number; delay?: number; amount?: number;
  once?: boolean; duration?: number; className?: string;
}) {
  const reduce = usePrefersReducedMotion();
  const canObserve = typeof IntersectionObserver !== 'undefined';
  return <motion.div
    className={className}
    initial={canObserve ? { opacity: 0, y: reduce ? 0 : y } : false}
    whileInView={canObserve ? { opacity: 1, y: 0 } : undefined}
    viewport={{ amount, once }}
    transition={{ duration: reduce ? 0.2 : duration, delay: reduce ? 0 : delay, ease: motionEase.expo }}
  >{children}</motion.div>;
}

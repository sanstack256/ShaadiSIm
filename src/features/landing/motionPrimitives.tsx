import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';
import type { CharacterId } from '../../domain/types';
import { motionDurationSec, motionEase } from '../../design-system';
import { cn } from '../../utils/cn';

/**
 * Editorial masked line reveal: text rises from beneath an overflow-hidden clip
 * boundary with smooth deceleration. Under prefers-reduced-motion, uses a crisp fade.
 */
export interface MaskedLineProps {
  readonly children: ReactNode;
  readonly delay?: number;
  readonly className?: string;
  readonly mode?: 'mount' | 'inView';
}

export function MaskedLine({
  children,
  delay = 0,
  className,
  mode = 'mount',
}: MaskedLineProps) {
  const prefersReduced = useReducedMotion();

  const initial = prefersReduced
    ? { opacity: 0 }
    : { opacity: 0, y: '108%' };
  const target = prefersReduced ? { opacity: 1 } : { opacity: 1, y: '0%' };
  const transition = {
    duration: prefersReduced ? motionDurationSec.micro : 0.72,
    delay: prefersReduced ? 0 : delay,
    ease: motionEase.out,
  };

  return (
    <span className={cn('motion-mask', className)}>
      {mode === 'mount' ? (
        <motion.span
          className="motion-mask__inner"
          initial={initial}
          animate={target}
          transition={transition}
        >
          {children}
        </motion.span>
      ) : (
        <motion.span
          className="motion-mask__inner"
          initial={initial}
          whileInView={target}
          viewport={{ once: true, amount: 0.4 }}
          transition={transition}
        >
          {children}
        </motion.span>
      )}
    </span>
  );
}

/**
 * Hand-drawn SVG coral brush stroke that draws across beneath emphasized words.
 */
export interface AnimatedUnderlineProps {
  readonly delay?: number;
  readonly color?: string;
  readonly className?: string;
}

export function AnimatedUnderline({
  delay = 0.7,
  color = 'var(--coral)',
  className,
}: AnimatedUnderlineProps) {
  const prefersReduced = useReducedMotion();

  return (
    <svg
      className={cn('motion-underline', className)}
      viewBox="0 0 260 18"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <motion.path
        d="M 4 12 C 62 4, 152 16, 256 7"
        fill="none"
        stroke={color}
        strokeWidth="6"
        strokeLinecap="round"
        initial={{ pathLength: prefersReduced ? 1 : 0, opacity: prefersReduced ? 1 : 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{
          pathLength: {
            duration: prefersReduced ? 0.01 : 0.65,
            delay: prefersReduced ? 0 : delay,
            ease: motionEase.out,
          },
          opacity: { duration: 0.15, delay: prefersReduced ? 0 : delay },
        }}
      />
    </svg>
  );
}

/**
 * Restrained scroll-linked parallax wrapper. Automatically locks to 0 under
 * prefers-reduced-motion so motion-sensitive users never experience scroll drift.
 */
export interface ParallaxLayerProps {
  readonly children: ReactNode;
  readonly offsetPx?: number;
  readonly className?: string;
}

export function ParallaxLayer({
  children,
  offsetPx = 40,
  className,
}: ParallaxLayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [-offsetPx, offsetPx],
  );

  return (
    <motion.div ref={ref} style={{ y }} className={className}>
      {children}
    </motion.div>
  );
}

/**
 * Character-specific choreography presets so each wedding character moves
 * with a distinct, story-grounded personality rather than identical fade-ups.
 */
export interface CharacterChoreographyPreset {
  readonly initial: {
    readonly opacity: number;
    readonly x?: number;
    readonly y?: number;
    readonly scale?: number;
    readonly rotate?: number;
  };
  readonly animate: {
    readonly opacity: number;
    readonly x: number;
    readonly y: number;
    readonly scale: number;
    readonly rotate: number;
  };
  readonly exit: {
    readonly opacity: number;
    readonly x?: number;
    readonly y?: number;
    readonly scale?: number;
  };
  readonly spring: {
    readonly type: 'spring';
    readonly stiffness: number;
    readonly damping: number;
    readonly mass: number;
  };
}

const CHARACTER_CHOREOGRAPHY: Readonly<
  Record<CharacterId, CharacterChoreographyPreset>
> = {
  meera: {
    initial: { opacity: 0, x: 72, y: 12, scale: 0.96, rotate: 0 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 },
    exit: { opacity: 0, x: -36, scale: 0.97 },
    spring: { type: 'spring', stiffness: 210, damping: 24, mass: 1 },
  },
  'kamla-dadi': {
    // Gentle, composed, warm entrance
    initial: { opacity: 0, y: 28, scale: 0.96, rotate: 0 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 },
    exit: { opacity: 0, y: -22, scale: 0.97 },
    spring: { type: 'spring', stiffness: 165, damping: 24, mass: 1.1 },
  },
  'balbir-uncle': {
    // Confident, decisive entry from the left
    initial: { opacity: 0, x: -64, scale: 0.95, rotate: -1.5 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 },
    exit: { opacity: 0, x: -48, scale: 0.96 },
    spring: { type: 'spring', stiffness: 270, damping: 23, mass: 0.95 },
  },
  'prakash-uncle': {
    // Enters from the opposite right side to underscore the rivalry
    initial: { opacity: 0, x: 64, scale: 0.95, rotate: 1.5 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 },
    exit: { opacity: 0, x: 48, scale: 0.96 },
    spring: { type: 'spring', stiffness: 270, damping: 23, mass: 0.95 },
  },
  farah: {
    // Clear, smooth, deliberate horizontal glide along the aisle
    initial: { opacity: 0, x: -56, y: 0, scale: 0.98, rotate: 0 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 },
    exit: { opacity: 0, x: 44, scale: 0.98 },
    spring: { type: 'spring', stiffness: 200, damping: 26, mass: 1 },
  },
  'late-sharmas': {
    // Arriving through the doorway edge
    initial: { opacity: 0, x: 84, y: 6, scale: 0.94, rotate: 0 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 },
    exit: { opacity: 0, x: -42, scale: 0.96 },
    spring: { type: 'spring', stiffness: 240, damping: 22, mass: 0.95 },
  },
  chintu: {
    // Energetic but controlled spring pop
    initial: { opacity: 0, y: 54, scale: 0.88, rotate: -2 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 },
    exit: { opacity: 0, y: -32, scale: 0.92 },
    spring: { type: 'spring', stiffness: 320, damping: 20, mass: 0.85 },
  },
  'gupta-ji': {
    // Steady, methodical entrance
    initial: { opacity: 0, y: 24, scale: 0.97, rotate: 0 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 },
    exit: { opacity: 0, y: -16, scale: 0.98 },
    spring: { type: 'spring', stiffness: 220, damping: 25, mass: 1 },
  },
};

export interface CharacterEntranceProps {
  readonly characterId: CharacterId;
  readonly children: ReactNode;
  readonly delay?: number;
  readonly className?: string;
}

export function CharacterEntrance({
  characterId,
  children,
  delay = 0,
  className,
}: CharacterEntranceProps) {
  const prefersReduced = useReducedMotion();
  const preset = CHARACTER_CHOREOGRAPHY[characterId];

  if (prefersReduced) {
    return (
      <motion.div
        className={className}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: motionDurationSec.micro }}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      className={className}
      initial={preset.initial}
      animate={preset.animate}
      exit={{
        ...preset.exit,
        transition: { duration: motionDurationSec.small, ease: motionEase.in },
      }}
      transition={{ ...preset.spring, delay }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Smooth editorial hairline divider that wipes across as it enters the viewport.
 */
export function MotionDivider({ className }: { readonly className?: string }) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      className={cn('motion-divider', className)}
      initial={{ scaleX: prefersReduced ? 1 : 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true, amount: 0.8 }}
      transition={{ duration: prefersReduced ? 0.01 : 0.85, ease: motionEase.out }}
      style={{ transformOrigin: 'left center' }}
    />
  );
}

/**
 * Tabular animated counter that counts cleanly once when entering the viewport.
 * Renders the final value immediately under prefers-reduced-motion.
 */
export function AnimatedCounter({
  value,
  suffix = '',
  className,
}: {
  readonly value: number;
  readonly suffix?: string;
  readonly className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState<number>(prefersReduced ? value : 0);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(value);
      return;
    }
    if (!inView) return;

    const durationMs = 700;
    const start = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(eased * value));
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [inView, value, prefersReduced]);

  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {prefersReduced ? value : display}
      {suffix}
    </span>
  );
}

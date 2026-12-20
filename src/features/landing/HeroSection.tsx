import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  Accessibility,
  ArrowDown,
  ArrowRight,
  Flame,
  PlayCircle,
  ShieldCheck,
  UserPlus,
  Zap,
} from 'lucide-react';
import type { CharacterExpression } from '../../domain/types';
import { CharacterFigure } from '../../characters';
import { Button, StatusChip } from '../../components';
import { motionDurationSec, motionEase } from '../../design-system';
import {
  AnimatedUnderline,
  CharacterEntrance,
  MaskedLine,
} from './motionPrimitives';

export interface HeroSectionProps {
  readonly meeraExpression: CharacterExpression;
  readonly onMeeraExpressionChange: (expr: CharacterExpression) => void;
  readonly onOpenHall: () => void;
  readonly onOpenDemo: () => void;
  readonly onOpenSimulator: () => void;
}

export function HeroSection({
  meeraExpression,
  onMeeraExpressionChange,
  onOpenHall,
  onOpenDemo,
  onOpenSimulator,
}: HeroSectionProps) {
  const heroRef = useRef<HTMLElement>(null);
  const prefersReduced = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  // Layered scroll-linked exit choreography (disabled under reduced motion)
  const blueprintY = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [0, -70],
  );
  const windX = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [0, 64],
  );
  const copyY = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [0, -32],
  );
  const copyOpacity = useTransform(
    scrollYProgress,
    [0, 0.85],
    prefersReduced ? [1, 1] : [1, 0.25],
  );
  const meeraY = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [0, -48],
  );
  const meeraScale = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [1, 1] : [1, 0.94],
  );

  return (
    <section ref={heroRef} className="cine-hero" aria-label="Introduction">
      {/* Layer 1: Distant architectural hall blueprint (slowest parallax) */}
      <motion.svg
        className="cine-hero__blueprint"
        style={{ y: blueprintY }}
        viewBox="0 0 1440 820"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {/* Mandap canopy silhouette */}
        <path
          d="M 540 70 Q 720 20 900 70 L 900 135 L 540 135 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />
        {/* Faint 40-table architectural grid */}
        {Array.from({ length: 5 }, (_, row) =>
          Array.from({ length: 8 }, (_, col) => {
            const x = col < 4 ? 170 + col * 140 : 850 + (col - 4) * 140;
            const y = 210 + row * 120;
            return (
              <circle
                key={`${row}-${col}`}
                cx={x}
                cy={y}
                r="28"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
              />
            );
          }),
        )}
        {/* Central accessibility aisle */}
        <line
          x1="720"
          y1="150"
          x2="720"
          y2="760"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="8 10"
        />
      </motion.svg>

      {/* Layer 2: Cyan winter draught ribbons drawing across the opening frame */}
      <motion.svg
        className="cine-hero__wind"
        style={{ x: windX }}
        viewBox="0 0 1440 620"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <motion.path
          d="M -60 155 C 260 105, 510 210, 840 135 C 1090 78, 1280 165, 1510 110"
          fill="none"
          stroke="var(--ice)"
          strokeWidth="4.5"
          strokeLinecap="round"
          initial={{ pathLength: prefersReduced ? 1 : 0, opacity: prefersReduced ? 0.85 : 0 }}
          animate={{ pathLength: 1, opacity: 0.85 }}
          transition={{ duration: prefersReduced ? 0.01 : 1.15, delay: 0.35, ease: motionEase.out }}
        />
        <motion.path
          d="M -40 355 C 320 305, 570 405, 900 325 C 1140 265, 1320 355, 1500 305"
          fill="none"
          stroke="var(--ice)"
          strokeWidth="3.5"
          strokeLinecap="round"
          initial={{ pathLength: prefersReduced ? 1 : 0, opacity: prefersReduced ? 0.72 : 0 }}
          animate={{ pathLength: 1, opacity: 0.72 }}
          transition={{ duration: prefersReduced ? 0.01 : 1.25, delay: 0.5, ease: motionEase.out }}
        />
        <motion.path
          d="M -80 505 C 240 465, 540 535, 930 475 C 1200 435, 1360 495, 1520 465"
          fill="none"
          stroke="var(--frost-700)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="14 14"
          initial={{ pathLength: prefersReduced ? 1 : 0, opacity: prefersReduced ? 0.25 : 0 }}
          animate={{ pathLength: 1, opacity: 0.25 }}
          transition={{ duration: prefersReduced ? 0.01 : 1.35, delay: 0.65, ease: motionEase.out }}
        />
      </motion.svg>

      <div className="container cine-hero__grid">
        {/* Layer 3: Choreographed editorial typography & CTAs */}
        <motion.div
          className="cine-hero__copy"
          style={{ y: copyY, opacity: copyOpacity }}
        >
          <motion.div
            className="cine-hero__eyebrow"
            initial={{ opacity: 0, y: prefersReduced ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08, ease: motionEase.out }}
          >
            <StatusChip variant="cold" label="Winter Hacks 2026 · Built on AWS" />
            <span className="cine-hero__edition">
              40 tables · 400 seats · ap-south-1
            </span>
          </motion.div>

          <h1 className="cine-hero__headline">
            <MaskedLine delay={0.18}>
              400 guests.{' '}
              <span className="cine-hero__draught">One draught.</span>
            </MaskedLine>{' '}
            <MaskedLine delay={0.32}>
              <span className="cine-hero__uncles-wrap">
                Two uncles
                <AnimatedUnderline delay={0.76} />
              </span>{' '}
              who will
            </MaskedLine>{' '}
            <MaskedLine delay={0.46}>not share a table.</MaskedLine>
          </h1>

          <motion.p
            className="cine-hero__lead"
            initial={{ opacity: 0, y: prefersReduced ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.62, ease: motionEase.out }}
          >
            You are Meera&apos;s assistant planner for the Sharma-Verma winter
            wedding. Seat every elder in warmth, keep feuding uncles apart, keep
            wheelchair aisles clear — and repair the plan in seconds when
            relatives RSVP at 7:58 PM.
          </motion.p>

          <motion.div
            className="cine-hero__cta-row"
            initial={{ opacity: 0, y: prefersReduced ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.78, ease: motionEase.out }}
          >
            <Button
              variant="primary"
              size="lg"
              rightIcon={<ArrowRight size={18} aria-hidden="true" />}
              onMouseEnter={() => onMeeraExpressionChange('happy')}
              onMouseLeave={() => onMeeraExpressionChange('neutral')}
              onFocus={() => onMeeraExpressionChange('happy')}
              onBlur={() => onMeeraExpressionChange('neutral')}
              onClick={onOpenHall}
            >
              Open the Hall
            </Button>

            <Button
              variant="secondary"
              size="lg"
              leftIcon={<PlayCircle size={18} aria-hidden="true" />}
              onClick={onOpenDemo}
            >
              Launch Demo Mode
            </Button>

            <Button
              variant="ghost"
              size="md"
              leftIcon={<Zap size={16} aria-hidden="true" />}
              onClick={onOpenSimulator}
            >
              Chaos Simulator
            </Button>
          </motion.div>

          <motion.ul
            className="cine-hero__pillars"
            aria-label="Core seating constraints"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.94, ease: motionEase.out }}
          >
            <li>
              <Flame size={15} aria-hidden="true" />
              <span>Elders stay warm</span>
            </li>
            <li>
              <Accessibility size={15} aria-hidden="true" />
              <span>Clear wheelchair aisles</span>
            </li>
            <li>
              <ShieldCheck size={15} aria-hidden="true" />
              <span>Keep feuding uncles apart</span>
            </li>
            <li>
              <UserPlus size={15} aria-hidden="true" />
              <span>Minimal-move late RSVPs</span>
            </li>
          </motion.ul>

          <motion.a
            href="#kinetic-scale"
            className="cine-hero__scroll-cue"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 1.12, ease: motionEase.out }}
          >
            <span className="cine-hero__scroll-bob" aria-hidden="true">
              <ArrowDown size={15} />
            </span>
            <span>Scroll to begin the evening story</span>
          </motion.a>
        </motion.div>

        {/* Layer 4: Meera cinematic character composition */}
        <motion.div
          className="cine-hero__visual"
          style={{ y: meeraY, scale: meeraScale }}
        >
          <CharacterEntrance characterId="meera" delay={0.38} className="cine-hero__stage">
            <div className="cine-hero__glow" aria-hidden="true" />
            <div className="cine-hero__ring" aria-hidden="true" />

            {/* Subtle story detail tag */}
            <motion.div
              className="cine-hero__tag cine-hero__tag--top"
              initial={{ opacity: 0, y: prefersReduced ? 0 : -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: motionDurationSec.medium, delay: 0.88, ease: motionEase.out }}
            >
              <span>7:00 PM · Baraat incoming</span>
            </motion.div>

            <CharacterFigure
              characterId="meera"
              expression={meeraExpression}
              size="hero"
              alt="Meera, ShaadiSim's wedding planner guide"
            />

            <motion.div
              className="cine-hero__speech"
              initial={{ opacity: 0, y: prefersReduced ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: motionDurationSec.medium, delay: 0.96, ease: motionEase.out }}
            >
              <span className="cine-hero__speaker">Meera · Lead Planner</span>
              <p className="font-note">
                {meeraExpression === 'happy'
                  ? '“Let’s seat all 400 guests before the baraat arrives!”'
                  : '“Hover Open the Hall — or scroll to meet the five rules.”'}
              </p>
            </motion.div>
          </CharacterEntrance>
        </motion.div>
      </div>
    </section>
  );
}

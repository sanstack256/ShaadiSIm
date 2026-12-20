import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { AnimatedCounter, MotionDivider } from './motionPrimitives';

/**
 * Kinetic Typography Interlude bridging Act 0 (Hero) into Act 1 (Pinned Story).
 * Uses scroll-linked opposing horizontal glides and scale interpolation on desktop,
 * collapsing cleanly into a crisp typographic composition under mobile / reduced motion.
 */
export function KineticInterlude() {
  const sectionRef = useRef<HTMLElement>(null);
  const prefersReduced = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });

  const line1X = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? ['0%', '0%'] : ['8%', '-8%'],
  );
  const line2X = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? ['0%', '0%'] : ['-9%', '7%'],
  );
  const line3X = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? ['0%', '0%'] : ['6%', '-5%'],
  );
  const finaleScale = useTransform(
    scrollYProgress,
    [0.2, 0.55, 0.85],
    prefersReduced ? [1, 1, 1] : [0.92, 1.02, 0.98],
  );
  const finaleOpacity = useTransform(
    scrollYProgress,
    [0.12, 0.35, 0.88, 1],
    prefersReduced ? [1, 1, 1, 1] : [0.35, 1, 1, 0.5],
  );

  return (
    <section
      id="kinetic-scale"
      ref={sectionRef}
      className="cine-interlude"
      aria-label="Scale of the winter wedding seating challenge"
    >
      <div className="cine-interlude__sticky">
        <div className="container cine-interlude__inner">
          <div className="cine-interlude__kicker">
            <span>ACT 01 · THE SEATING EQUATION</span>
          </div>

          <MotionDivider />

          <div className="cine-interlude__lines">
            <div className="cine-interlude__row">
              <motion.p
                className="cine-interlude__display cine-interlude__display--ink"
                style={{ x: line1X }}
              >
                <AnimatedCounter value={400} /> GUESTS.
              </motion.p>
            </div>

            <div className="cine-interlude__row">
              <motion.p
                className="cine-interlude__display cine-interlude__display--coral"
                style={{ x: line2X }}
              >
                <AnimatedCounter value={40} /> TABLES.{' '}
                <span className="cine-interlude__italic">4 HEATERS.</span>
              </motion.p>
            </div>

            <div className="cine-interlude__row">
              <motion.p
                className="cine-interlude__display cine-interlude__display--frost"
                style={{ x: line3X }}
              >
                ONE COLD WINTER DRAUGHT.
              </motion.p>
            </div>

            <motion.div
              className="cine-interlude__coda"
              style={{ scale: finaleScale, opacity: finaleOpacity }}
            >
              <p className="cine-interlude__coda-title">
                One very complicated family.
              </p>
              <p className="cine-interlude__coda-sub">
                Every rule in ShaadiSim belongs to someone walking through the
                door tonight. Meet all five chapters below.
              </p>
            </motion.div>
          </div>

          <MotionDivider />
        </div>
      </div>
    </section>
  );
}

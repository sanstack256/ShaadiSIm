import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { AlertTriangle, ArrowRight, Flame, Snowflake, Zap } from 'lucide-react';
import { CharacterFigure } from '../../characters';
import { Button, StatusChip } from '../../components';
import { CharacterEntrance, MaskedLine } from './motionPrimitives';

export interface ChaosTransitionBandProps {
  readonly onOpenSimulator: () => void;
}

export function ChaosTransitionBand({
  onOpenSimulator,
}: ChaosTransitionBandProps) {
  const bandRef = useRef<HTMLElement>(null);
  const prefersReduced = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: bandRef,
    offset: ['start end', 'end start'],
  });
  const radarScale = useTransform(
    scrollYProgress,
    [0, 0.5, 1],
    prefersReduced ? [1, 1, 1] : [0.88, 1.08, 0.96],
  );

  return (
    <section
      ref={bandRef}
      className="cine-chaos"
      data-theme="night"
      aria-labelledby="chaos-transition-heading"
    >
      {/* Animated Control Room frost radar background */}
      <motion.svg
        className="cine-chaos__radar"
        style={{ scale: radarScale }}
        viewBox="0 0 800 800"
        aria-hidden="true"
      >
        <circle cx="400" cy="400" r="140" fill="none" stroke="rgba(28,255,255,0.12)" strokeWidth="1.5" />
        <circle cx="400" cy="400" r="240" fill="none" stroke="rgba(28,255,255,0.09)" strokeDasharray="8 10" strokeWidth="1.5" />
        <circle cx="400" cy="400" r="350" fill="none" stroke="rgba(255,102,109,0.08)" strokeWidth="1.5" />
      </motion.svg>

      <div className="container cine-chaos__grid">
        <div className="cine-chaos__copy">
          <StatusChip
            variant="cold"
            icon={<Zap size={14} aria-hidden="true" />}
            label="Lights Dim · Control Room Rehearsal"
          />

          <h2 id="chaos-transition-heading" className="cine-chaos__headline">
            <MaskedLine mode="inView">
              What if everything goes wrong
            </MaskedLine>{' '}
            <MaskedLine mode="inView" delay={0.14}>
              <span className="cine-chaos__accent">at 9:15 PM?</span>
            </MaskedLine>
          </h2>

          <p className="cine-chaos__lead">
            Planning is only half the evening. Step into Chintu&apos;s isolated
            Chaos Rehearsal Simulator to stress-test your 400-seat plan against
            propped-open doors, tripped angeethi heaters, table spills, and
            surprise late arrivals — with zero risk to your saved DynamoDB plan.
          </p>

          <div className="cine-chaos__telemetry" aria-label="Rehearsable disruption categories">
            <div className="cine-chaos__chip">
              <Snowflake size={15} aria-hidden="true" />
              <span>Baraat Door Propped Open</span>
            </div>
            <div className="cine-chaos__chip">
              <Flame size={15} aria-hidden="true" />
              <span>Heater H1 Trips Mid-Dinner</span>
            </div>
            <div className="cine-chaos__chip">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>8 Deterministic Scenarios</span>
            </div>
          </div>

          <div className="cine-chaos__cta">
            <Button
              variant="primary"
              size="lg"
              rightIcon={<ArrowRight size={18} aria-hidden="true" />}
              onClick={onOpenSimulator}
            >
              Enter Chintu&apos;s Chaos Simulator
            </Button>
          </div>
        </div>

        <div className="cine-chaos__visual">
          <CharacterEntrance characterId="chintu" className="cine-chaos__card">
            <CharacterFigure
              characterId="chintu"
              expression="happy"
              size="lg"
              showExpressionBadge
              dialogue="Go ahead — let's trip a heater and see if your plan survives!"
            />
          </CharacterEntrance>
        </div>
      </div>
    </section>
  );
}

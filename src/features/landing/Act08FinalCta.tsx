import { useRef } from 'react';
import { Flame, PlayCircle } from 'lucide-react';
import {
  GSAP_EASE,
  MagneticButton,
  MOTION_DISTANCE,
  MOTION_DURATION,
  useIsDesktopMotion,
  useReducedMotion,
  useScrollScene,
} from '../../motion';

export interface Act08FinalCtaProps {
  readonly onOpenHall: () => void;
  readonly onOpenDemo: () => void;
  readonly onOpenSimulator: () => void;
}

/**
 * ACT 08 — FINAL CTA
 * Calm, resolved 100svh warm cream closing composition.
 * MAKE ROOM. enters from below (+120px), FOR EVERYONE. enters from above (-120px),
 * a coral underline draws left-to-right, supporting copy enters after 300ms,
 * and Magnetic CTA buttons reveal through a crisp clip-path wipe.
 */
export function Act08FinalCta({
  onOpenHall,
  onOpenDemo,
  onOpenSimulator,
}: Act08FinalCtaProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktopMotion();

  useScrollScene(
    sectionRef,
    ({ gsap: g, scope }) => {
      if (reducedMotion) return;

      const d = isDesktop ? MOTION_DISTANCE.desktop : MOTION_DISTANCE.mobile;
      const line1 = scope.querySelector('[data-finale="line1"]');
      const line2 = scope.querySelector('[data-finale="line2"]');
      const underline = scope.querySelector('[data-finale="underline"]');
      const copy = scope.querySelector('[data-finale="copy"]');
      const ctas = scope.querySelector('[data-finale="ctas"]');

      const tl = g.timeline({
        scrollTrigger: {
          trigger: scope,
          start: 'top 72%',
          once: true,
        },
      });

      tl.fromTo(
        line1,
        { y: d.finalCtaY, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: MOTION_DURATION.headlineReveal,
          ease: GSAP_EASE.oversizedType,
        },
        0,
      )
        .fromTo(
          line2,
          { y: -d.finalCtaY, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: MOTION_DURATION.headlineReveal,
            ease: GSAP_EASE.oversizedType,
          },
          0.08,
        )
        .fromTo(
          underline,
          { scaleX: 0, transformOrigin: 'left center' },
          {
            scaleX: 1,
            duration: 0.72,
            ease: GSAP_EASE.strongEntrance,
          },
          0.35,
        )
        .fromTo(
          copy,
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: MOTION_DURATION.smallReveal,
            ease: GSAP_EASE.standardEntrance,
          },
          0.65,
        )
        .fromTo(
          ctas,
          { clipPath: 'inset(0% 100% 0% 0%)', opacity: 0 },
          {
            clipPath: 'inset(0% 0% 0% 0%)',
            opacity: 1,
            duration: 0.85,
            ease: GSAP_EASE.strongEntrance,
          },
          0.8,
        );
    },
    [reducedMotion, isDesktop],
  );

  return (
    <section
      id="act-finale"
      ref={sectionRef}
      className="act-finale"
      data-act="08"
      data-act-theme="cream"
      aria-label="Final call to action: Make room for everyone"
    >
      <div className="container act-finale__inner">
        <span className="act-eyebrow">
          <span className="act-eyebrow__dot" aria-hidden="true" />
          ACT 08 · READY FOR THE BARAAT
        </span>

        <div className="act-finale__lockup">
          <h2 className="act-finale__headline">
            <span className="act-finale__line act-finale__line--1" data-finale="line1">
              MAKE ROOM.
            </span>
            <span className="act-finale__line act-finale__line--2" data-finale="line2">
              FOR EVERYONE.
            </span>
          </h2>
          <div className="act-finale__underline" data-finale="underline" aria-hidden="true" />
        </div>

        <p className="act-finale__copy" data-finale="copy">
          Seat all 400 guests, verify warmth across 7 PM–11 PM, handle late RSVPs with minimal moves,
          and rehearse every winter wedding disruption before doors open.
        </p>

        <div className="act-finale__ctas" data-finale="ctas">
          <MagneticButton variant="coral" size="lg" onClick={onOpenHall}>
            Open the Hall
          </MagneticButton>
          <MagneticButton
            variant="cream"
            size="lg"
            showArrow={false}
            leftIcon={<PlayCircle size={18} aria-hidden="true" />}
            onClick={onOpenDemo}
          >
            Launch Demo Mode
          </MagneticButton>
          <MagneticButton
            variant="ghost-light"
            size="lg"
            showArrow={false}
            leftIcon={<Flame size={18} aria-hidden="true" />}
            onClick={onOpenSimulator}
          >
            Chaos Simulator
          </MagneticButton>
        </div>

        <footer className="act-finale__foot">
          <span>ShaadiSim · Winter Hacks 2026</span>
          <span>Synthetic data only · Powered by AWS in ap-south-1</span>
        </footer>
      </div>
    </section>
  );
}

import { useRef } from 'react';
import { Flame } from 'lucide-react';
import {
  GSAP_EASE,
  MagneticButton,
  MOTION_DISTANCE,
  useIsDesktopMotion,
  useReducedMotion,
  useScrollScene,
} from '../../motion';

export interface Act07ChaosTransitionProps {
  readonly onOpenSimulator: () => void;
}

/**
 * ACT 07 — CHAOS TRANSITION
 * Dramatic shift from warm cream (#FBF7EF) into night (#12171C).
 * Giant converging typography: EVERYTHING (x:-250), WILL (x:+250), GO WRONG. (y:+180)
 * paired with deterministic controlled geometric line/panel shifts and an expanding
 * rectangular clip-path reveal for the Chaos Simulator CTA (/hall/sim).
 */
export function Act07ChaosTransition({
  onOpenSimulator,
}: Act07ChaosTransitionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktopMotion();

  useScrollScene(
    sectionRef,
    ({ gsap: g, scope }) => {
      if (reducedMotion) return;

      const d = isDesktop ? MOTION_DISTANCE.desktop : MOTION_DISTANCE.mobile;
      const word1 = scope.querySelector('[data-chaos="everything"]');
      const word2 = scope.querySelector('[data-chaos="will"]');
      const word3 = scope.querySelector('[data-chaos="wrong"]');
      const shiftLines = scope.querySelectorAll('[data-chaos-line]');
      const panels = scope.querySelectorAll('[data-chaos-panel]');
      const ctaReveal = scope.querySelector('[data-chaos="cta-mask"]');

      if (!isDesktop) {
        const mobTl = g.timeline({
          scrollTrigger: {
            trigger: scope,
            start: 'top 76%',
            once: true,
          },
        });
        mobTl
          .fromTo(
            word1,
            { x: -d.chaosX, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.7, ease: GSAP_EASE.strongEntrance },
            0,
          )
          .fromTo(
            word2,
            { x: d.chaosX, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.7, ease: GSAP_EASE.strongEntrance },
            0.12,
          )
          .fromTo(
            word3,
            { y: d.chaosY, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.75, ease: GSAP_EASE.oversizedType },
            0.24,
          )
          .fromTo(
            ctaReveal,
            { clipPath: 'inset(0% 50% 0% 50%)', opacity: 0 },
            {
              clipPath: 'inset(0% 0% 0% 0%)',
              opacity: 1,
              duration: 0.6,
              ease: GSAP_EASE.smoothTransition,
            },
            0.45,
          );
        return;
      }

      // Desktop pinned scrubbed chaos convergence + controlled geometric shifts
      g.set(scope, { backgroundColor: '#FBF7EF' });
      g.set(word1, { x: -d.chaosX, opacity: 0 });
      g.set(word2, { x: d.chaosX, opacity: 0 });
      g.set(word3, { y: d.chaosY, opacity: 0 });
      g.set(ctaReveal, { clipPath: 'inset(0% 50% 0% 50%)', opacity: 0 });

      const tl = g.timeline({
        scrollTrigger: {
          trigger: scope,
          start: 'top top',
          end: '+=170%',
          pin: true,
          scrub: 0.65,
          anticipatePin: 1,
        },
      });

      // Coordinated background shift #FBF7EF → #12171C
      tl.to(
        scope,
        { backgroundColor: '#12171C', duration: 0.25, ease: GSAP_EASE.smoothTransition },
        0,
      )
        // Giant converging typography
        .to(
          word1,
          { x: 0, opacity: 1, duration: 0.28, ease: GSAP_EASE.strongEntrance },
          0.08,
        )
        .to(
          word2,
          { x: 0, opacity: 1, duration: 0.28, ease: GSAP_EASE.strongEntrance },
          0.14,
        )
        .to(
          word3,
          { y: 0, opacity: 1, duration: 0.3, ease: GSAP_EASE.oversizedType },
          0.2,
        )
        // Deterministic controlled geometric disruptions (10–30px line shifts + sliding panels)
        .to(
          shiftLines,
          {
            x: (idx: number) => (idx % 2 === 0 ? 28 : -24),
            opacity: 0.75,
            stagger: 0.05,
            duration: 0.22,
            ease: GSAP_EASE.smoothTransition,
          },
          0.42,
        )
        .fromTo(
          panels,
          { x: (idx: number) => (idx % 2 === 0 ? -42 : 42), opacity: 0 },
          {
            x: 0,
            opacity: 0.2,
            stagger: 0.06,
            duration: 0.22,
            ease: GSAP_EASE.standardEntrance,
          },
          0.44,
        )
        // Settle geometry + expand rectangular mask to reveal Simulator CTA
        .to(
          shiftLines,
          { x: 0, opacity: 0.35, duration: 0.18, ease: GSAP_EASE.standardEntrance },
          0.66,
        )
        .to(
          ctaReveal,
          {
            clipPath: 'inset(0% 0% 0% 0%)',
            opacity: 1,
            duration: 0.24,
            ease: GSAP_EASE.oversizedType,
          },
          0.68,
        );
    },
    [reducedMotion, isDesktop],
  );

  return (
    <section
      id="act-chaos"
      ref={sectionRef}
      className="act-chaos"
      data-act="07"
      data-act-theme="night"
      data-theme="night"
      aria-label="Chaos simulator transition: Everything will go wrong"
    >
      {/* Deterministic geometric disruption layers */}
      <div className="act-chaos__geo" aria-hidden="true">
        <div className="act-chaos__line act-chaos__line--1" data-chaos-line="0" />
        <div className="act-chaos__line act-chaos__line--2" data-chaos-line="1" />
        <div className="act-chaos__line act-chaos__line--3" data-chaos-line="2" />
        <div className="act-chaos__panel act-chaos__panel--1" data-chaos-panel="0" />
        <div className="act-chaos__panel act-chaos__panel--2" data-chaos-panel="1" />
      </div>

      <div className="container act-chaos__inner">
        <span className="act-eyebrow act-eyebrow--dark">
          <span className="act-eyebrow__dot" aria-hidden="true" />
          ACT 07 · CHAOS REHEARSAL CONTROL ROOM
        </span>

        <h2 className="act-chaos__headline">
          <span className="act-chaos__word act-chaos__word--1" data-chaos="everything">
            EVERYTHING
          </span>
          <span className="act-chaos__word act-chaos__word--2" data-chaos="will">
            WILL
          </span>
          <span className="act-chaos__word act-chaos__word--3" data-chaos="wrong">
            GO WRONG.
          </span>
        </h2>

        <div className="act-chaos__cta-mask" data-chaos="cta-mask">
          <p className="act-chaos__sub">
            Tables collapse. Late RSVPs arrive in threes. Feuding uncles collide. Rehearse 8 real
            disruption scenarios inside an isolated sandbox — without touching your saved Hall plan.
          </p>
          <MagneticButton
            variant="frost"
            size="lg"
            leftIcon={<Flame size={18} aria-hidden="true" />}
            onClick={onOpenSimulator}
          >
            Enter Chaos Simulator
          </MagneticButton>
        </div>
      </div>
    </section>
  );
}

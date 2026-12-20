import { useRef } from 'react';
import {
  GSAP_EASE,
  MaskedText,
  MOTION_DISTANCE,
  useIsDesktopMotion,
  useReducedMotion,
  useScrollScene,
} from '../../motion';

/**
 * ACT 03 — FAMILY DRAMA / TEXT COLLISION
 * Cream surface, coral collision line, oversized typography:
 * TWO UNCLES. / ONE TABLE. / ABSOLUTELY NOT.
 * Scrubbed opposing collision + crisp coral strike + clip-path exit wipe.
 */
export function Act03FamilyDrama() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktopMotion();

  useScrollScene(
    sectionRef,
    ({ gsap: g, scope }) => {
      if (reducedMotion) return;

      const stage = scope.querySelector('[data-drama="stage"]');
      const line1 = scope.querySelector('[data-drama="line1"]');
      const line2 = scope.querySelector('[data-drama="line2"]');
      const strike = scope.querySelector('[data-drama="strike"]');
      const line3 = scope.querySelector('[data-mask-inner="drama-line3"]');
      const caption = scope.querySelector('[data-drama="caption"]');

      const d = isDesktop ? MOTION_DISTANCE.desktop : MOTION_DISTANCE.mobile;

      if (!isDesktop) {
        // Mobile non-pinned entrance choreography
        const mobileTl = g.timeline({
          scrollTrigger: {
            trigger: scope,
            start: 'top 78%',
            once: true,
          },
        });

        mobileTl
          .fromTo(
            line1,
            { x: -d.collisionX, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.7, ease: GSAP_EASE.strongEntrance },
            0,
          )
          .fromTo(
            line2,
            { x: d.collisionX, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.7, ease: GSAP_EASE.strongEntrance },
            0.14,
          )
          .fromTo(
            strike,
            { scaleX: 0 },
            { scaleX: 1, duration: 0.45, ease: GSAP_EASE.oversizedType },
            0.35,
          )
          .fromTo(
            line3,
            { yPercent: 110, opacity: 0 },
            { yPercent: 0, opacity: 1, duration: 0.65, ease: GSAP_EASE.strongEntrance },
            0.42,
          );
        return;
      }

      // Desktop pinned scrubbed collision + clip-path wipe exit
      g.set(line1, { x: -d.collisionX, opacity: 0 });
      g.set(line2, { x: d.collisionX, opacity: 0 });
      g.set(strike, { scaleX: 0, transformOrigin: 'left center' });
      g.set(line3, { yPercent: 115, opacity: 0 });
      g.set(caption, { y: 24, opacity: 0 });
      g.set(stage, { clipPath: 'inset(0% 0% 0% 0%)' });

      const tl = g.timeline({
        scrollTrigger: {
          trigger: scope,
          start: 'top top',
          end: '+=165%',
          pin: true,
          scrub: 0.65,
          anticipatePin: 1,
        },
      });

      // Phase 1: Staggered opposing entrance towards collision point
      tl.to(
        line1,
        { x: -24, opacity: 1, duration: 0.24, ease: GSAP_EASE.strongEntrance },
        0,
      )
        .to(
          line2,
          { x: 24, opacity: 1, duration: 0.24, ease: GSAP_EASE.strongEntrance },
          0.08,
        )
        // Phase 2: Collision overlap tension
        .to(
          line1,
          { x: 34, duration: 0.16, ease: GSAP_EASE.smoothTransition },
          0.28,
        )
        .to(
          line2,
          { x: -34, duration: 0.16, ease: GSAP_EASE.smoothTransition },
          0.28,
        )
        // Brief pause at peak collision, then coral strike cuts straight across
        .to(
          strike,
          { scaleX: 1, duration: 0.12, ease: GSAP_EASE.oversizedType },
          0.48,
        )
        // Rapid mask reveal for ABSOLUTELY NOT.
        .to(
          line3,
          { yPercent: 0, opacity: 1, duration: 0.16, ease: GSAP_EASE.strongEntrance },
          0.54,
        )
        .to(
          caption,
          { y: 0, opacity: 1, duration: 0.14, ease: GSAP_EASE.standardEntrance },
          0.6,
        )
        // Phase 3: Clip-path exit wipe inset(0 0 0 0) → inset(0 0 100% 0)
        .to(
          stage,
          {
            clipPath: 'inset(0% 0% 100% 0%)',
            duration: 0.2,
            ease: GSAP_EASE.smoothTransition,
          },
          0.8,
        );
    },
    [reducedMotion, isDesktop],
  );

  return (
    <section
      id="act-drama"
      ref={sectionRef}
      className="act-drama"
      data-act="03"
      data-act-theme="cream"
      aria-label="Family drama constraint: Two uncles, one table, absolutely not"
    >
      <div className="act-drama__stage" data-drama="stage">
        <div className="container act-drama__inner">
          <span className="act-eyebrow">
            <span className="act-eyebrow__dot" aria-hidden="true" />
            ACT 03 · HARD CONSTRAINT: KEEP_APART
          </span>

          <div className="act-drama__collision">
            <div className="act-drama__line act-drama__line--1" data-drama="line1">
              TWO UNCLES.
            </div>
            <div className="act-drama__strike-wrap" aria-hidden="true">
              <div className="act-drama__strike" data-drama="strike" />
            </div>
            <div className="act-drama__line act-drama__line--2" data-drama="line2">
              ONE TABLE.
            </div>
          </div>

          <MaskedText dataMask="drama-line3" className="act-drama__verdict-mask">
            <h2 className="act-drama__verdict">ABSOLUTELY NOT.</h2>
          </MaskedText>

          <p className="act-drama__caption" data-drama="caption">
            Incompatible pairs are modelled as strict graph conflicts. Every solver candidate rejects
            shared-table placements before scoring even begins.
          </p>
        </div>
      </div>
    </section>
  );
}

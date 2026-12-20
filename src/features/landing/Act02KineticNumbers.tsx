import { useRef } from 'react';
import {
  GSAP_EASE,
  MaskedText,
  MOTION_SCALE,
  useIsDesktopMotion,
  useReducedMotion,
  useScrollScene,
} from '../../motion';

/**
 * ACT 02 — KINETIC NUMBERS
 * Desktop: 220vh pinned scroll choreography across Scene A (400 GUESTS),
 * Scene B (40 TABLES), and Scene C (ONE BIG PROBLEM) ending in a full-screen cream wipe.
 * Mobile / reduced motion: accessible vertical editorial typography sequence.
 */
export function Act02KineticNumbers() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktopMotion();
  const usePinned = isDesktop && !reducedMotion;

  useScrollScene(
    sectionRef,
    ({ gsap: g, scope }) => {
      if (!usePinned) return;

      const num400 = scope.querySelector('[data-knum="400"]');
      const wordGuests = scope.querySelector('[data-knum="guests"]');
      const num40 = scope.querySelector('[data-knum="40"]');
      const wordTables = scope.querySelector('[data-mask-inner="tables"]');
      const wordOne = scope.querySelector('[data-knum="one"]');
      const wordBig = scope.querySelector('[data-knum="big"]');
      const wordProblem = scope.querySelector('[data-knum="problem"]');
      const creamWipe = scope.querySelector('[data-knum="wipe"]');
      const sceneA = scope.querySelector('[data-kscene="A"]');
      const sceneB = scope.querySelector('[data-kscene="B"]');
      const sceneC = scope.querySelector('[data-kscene="C"]');

      // Initial deterministic states for pinned stage
      g.set(sceneA, { opacity: 1 });
      g.set(num400, { scale: MOTION_SCALE.numberStart, y: 120, x: 0, opacity: 0 });
      g.set(wordGuests, { x: 400, opacity: 0 });

      g.set(sceneB, { opacity: 0 });
      g.set(num40, { x: 260, scale: MOTION_SCALE.numberExpand, y: 100, opacity: 0 });
      g.set(wordTables, { yPercent: 115 });

      g.set(sceneC, { opacity: 0 });
      g.set(wordOne, { x: -240, opacity: 0 });
      g.set(wordBig, { x: 240, opacity: 0 });
      g.set(wordProblem, { y: 140, opacity: 0 });
      g.set(creamWipe, { yPercent: 100 });

      const tl = g.timeline({
        scrollTrigger: {
          trigger: scope,
          start: 'top top',
          end: '+=220%',
          pin: true,
          scrub: 0.7,
          anticipatePin: 1,
        },
      });

      // Scene A — 400 entrance
      tl.to(
        num400,
        { scale: 1, y: 0, opacity: 1, duration: 0.16, ease: GSAP_EASE.strongEntrance },
        0,
      )
        // Scene A — 400 expands & shifts left while GUESTS enters from right
        .to(
          num400,
          { scale: MOTION_SCALE.numberExpand, x: -160, opacity: 0.25, duration: 0.18, ease: GSAP_EASE.linear },
          0.18,
        )
        .to(
          wordGuests,
          { x: 0, opacity: 1, duration: 0.18, ease: GSAP_EASE.strongEntrance },
          0.18,
        )
        // Scene A → Scene B transition: 400 exits left by another 180px
        .to(
          num400,
          { x: -340, opacity: 0, duration: 0.12, ease: GSAP_EASE.exit },
          0.38,
        )
        .to(
          wordGuests,
          { x: -120, opacity: 0, duration: 0.12, ease: GSAP_EASE.exit },
          0.38,
        )
        .set(sceneB, { opacity: 1 }, 0.42)
        // Scene B — 40 enters from right, TABLES rises through independent mask
        .to(
          num40,
          { x: 0, scale: 1, y: 0, opacity: 1, duration: 0.18, ease: GSAP_EASE.strongEntrance },
          0.42,
        )
        .to(
          wordTables,
          { yPercent: 0, duration: 0.16, ease: GSAP_EASE.oversizedType },
          0.46,
        )
        // Scene B exit finishes cleanly before Scene C starts (zero text overlap)
        .to(
          sceneB,
          { y: -90, opacity: 0, duration: 0.09, ease: GSAP_EASE.exit },
          0.61,
        )
        // Scene C — ONE (left), BIG (right), PROBLEM (below) converge
        .set(sceneC, { opacity: 1 }, 0.72)
        .to(
          wordOne,
          { x: 0, opacity: 1, duration: 0.13, ease: GSAP_EASE.strongEntrance },
          0.73,
        )
        .to(
          wordBig,
          { x: 0, opacity: 1, duration: 0.13, ease: GSAP_EASE.strongEntrance },
          0.76,
        )
        .to(
          wordProblem,
          { y: 0, opacity: 1, duration: 0.14, ease: GSAP_EASE.oversizedType },
          0.8,
        )
        // Full-screen cream transition wipe into Act 03
        .to(
          creamWipe,
          { yPercent: 0, duration: 0.12, ease: GSAP_EASE.smoothTransition },
          0.91,
        );
    },
    [usePinned],
  );

  return (
    <section
      id="act-numbers"
      ref={sectionRef}
      className={usePinned ? 'act-numbers act-numbers--pinned' : 'act-numbers act-numbers--stacked'}
      data-act="02"
      data-act-theme="coral"
      data-pinned-numbers={usePinned ? 'true' : 'false'}
      aria-label="Scale of the wedding seating challenge: 400 guests, 40 tables, one big problem"
    >
      <div className="act-numbers__stage">
        <div className="act-numbers__grid-bg" aria-hidden="true" />

        {/* Scene A: 400 + GUESTS */}
        <div className="act-numbers__scene act-numbers__scene--a" data-kscene="A">
          <div className="act-numbers__giant tabular-nums" data-knum="400">
            400
          </div>
          <div className="act-numbers__label-wrap" data-knum="guests">
            <span className="act-numbers__kicker">01 / HEADCOUNT</span>
            <h2 className="act-numbers__word">GUESTS</h2>
            <p className="act-numbers__note">
              Elders, wheelchair users, feuding uncles, and families who insist on sitting side by side.
            </p>
          </div>
        </div>

        {/* Scene B: 40 + TABLES */}
        <div className="act-numbers__scene act-numbers__scene--b" data-kscene="B">
          <div className="act-numbers__giant act-numbers__giant--40 tabular-nums" data-knum="40">
            40
          </div>
          <div className="act-numbers__label-wrap">
            <span className="act-numbers__kicker">02 / FLOOR GEOMETRY</span>
            <MaskedText dataMask="tables">
              <h2 className="act-numbers__word">TABLES</h2>
            </MaskedText>
            <p className="act-numbers__note">
              Four heaters. One winter draught corridor. One unobstructed central accessibility aisle.
            </p>
          </div>
        </div>

        {/* Scene C: ONE BIG PROBLEM */}
        <div className="act-numbers__scene act-numbers__scene--c" data-kscene="C">
          <div className="act-numbers__trio">
            <span className="act-numbers__trio-line act-numbers__trio-line--one" data-knum="one">
              ONE
            </span>
            <span className="act-numbers__trio-line act-numbers__trio-line--big" data-knum="big">
              BIG
            </span>
            <span className="act-numbers__trio-line act-numbers__trio-line--problem" data-knum="problem">
              PROBLEM
            </span>
          </div>
        </div>

        {/* Full-screen cream wipe revealing Act 03 */}
        <div className="act-numbers__wipe" data-knum="wipe" aria-hidden="true" />
      </div>
    </section>
  );
}

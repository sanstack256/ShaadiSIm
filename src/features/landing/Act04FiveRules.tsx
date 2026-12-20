import { useRef, useState } from 'react';
import {
  GSAP_EASE,
  MaskedText,
  MOTION_DISTANCE,
  MOTION_SCALE,
  useIsDesktopMotion,
  useReducedMotion,
  useScrollScene,
} from '../../motion';
import { cn } from '../../utils/cn';

interface WeddingRuleItem {
  readonly id: string;
  readonly number: string;
  readonly shortLabel: string;
  readonly headline: string;
  readonly detail: string;
  readonly tag: string;
  readonly accent: 'cream' | 'coral' | 'frost';
  readonly entrance: 'bottom' | 'right' | 'left' | 'scale' | 'masked';
}

const FIVE_RULES: readonly WeddingRuleItem[] = [
  {
    id: 'warmth',
    number: '01',
    shortLabel: 'Warmth',
    headline: 'Elders stay warm.',
    detail:
      'Every table computes thermal comfort from four hall heaters minus draught exposure from the entrance and open side across 7 PM–11 PM.',
    tag: 'HARD · ELDER_DRAUGHT',
    accent: 'coral',
    entrance: 'bottom',
  },
  {
    id: 'accessibility',
    number: '02',
    shortLabel: 'Accessibility',
    headline: 'Wheelchair aisles stay clear.',
    detail:
      'Wheelchair guests are routed strictly to accessible tables lining the unobstructed central corridor — never tucked behind tight table rows.',
    tag: 'HARD · ACCESSIBILITY_AISLE',
    accent: 'frost',
    entrance: 'right',
  },
  {
    id: 'conflicts',
    number: '03',
    shortLabel: 'Conflicts',
    headline: 'Feuding guests stay apart.',
    detail:
      'Explicit keep-apart edges prevent feuding relatives from ever landing on the same table, even during late-night emergency repairs.',
    tag: 'HARD · KEEP_APART',
    accent: 'cream',
    entrance: 'left',
  },
  {
    id: 'families',
    number: '04',
    shortLabel: 'Families',
    headline: 'Families stay together where possible.',
    detail:
      'Once hard safety rules hold, local search clusters households and keep-close links while sharing warm tables fairly across families.',
    tag: 'SOFT · COHESION + FAIRNESS',
    accent: 'coral',
    entrance: 'scale',
  },
  {
    id: 'late-rsvp',
    number: '05',
    shortLabel: 'Late RSVP',
    headline: 'Late RSVPs require minimal disruption.',
    detail:
      'When extra guests confirm after the plan is locked, three distinct repair strategies compete to seat them while moving as few existing guests as possible.',
    tag: 'REPAIR · MINIMAL MOVES',
    accent: 'frost',
    entrance: 'masked',
  },
];

/**
 * Pure abstract SVG geometric indicators (zero illustrations) communicating each rule.
 */
function RuleGeometry({ id }: { readonly id: string }) {
  if (id === 'warmth') {
    return (
      <svg className="rule-geo" viewBox="0 0 260 260" fill="none" aria-hidden="true">
        <circle className="rule-geo__ring rule-geo__ring--1" cx="130" cy="130" r="28" stroke="#A8363B" strokeWidth="2.5" />
        <circle className="rule-geo__ring rule-geo__ring--2" cx="130" cy="130" r="62" stroke="#D3575B" strokeWidth="1.75" strokeDasharray="6 6" />
        <circle className="rule-geo__ring rule-geo__ring--3" cx="130" cy="130" r="98" stroke="#2B1A1C" strokeOpacity="0.28" strokeWidth="1.25" />
        <circle cx="130" cy="130" r="9" fill="#2B1A1C" />
      </svg>
    );
  }

  if (id === 'accessibility') {
    return (
      <svg className="rule-geo" viewBox="0 0 260 260" fill="none" aria-hidden="true">
        <line className="rule-geo__rail-left" x1="92" y1="24" x2="92" y2="236" stroke="#066A70" strokeWidth="3" />
        <line className="rule-geo__rail-right" x1="168" y1="24" x2="168" y2="236" stroke="#066A70" strokeWidth="3" />
        <line x1="92" y1="130" x2="168" y2="130" stroke="#2B1A1C" strokeWidth="1.5" strokeDasharray="4 4" />
        <rect x="34" y="64" width="38" height="38" rx="19" stroke="#066A70" strokeOpacity="0.55" strokeWidth="1.5" />
        <rect x="34" y="158" width="38" height="38" rx="19" stroke="#066A70" strokeOpacity="0.55" strokeWidth="1.5" />
        <rect x="188" y="64" width="38" height="38" rx="19" stroke="#066A70" strokeOpacity="0.55" strokeWidth="1.5" />
        <rect x="188" y="158" width="38" height="38" rx="19" stroke="#066A70" strokeOpacity="0.55" strokeWidth="1.5" />
      </svg>
    );
  }

  if (id === 'conflicts') {
    return (
      <svg className="rule-geo" viewBox="0 0 260 260" fill="none" aria-hidden="true">
        <line className="rule-geo__oppose-l" x1="20" y1="130" x2="108" y2="130" stroke="#2B1A1C" strokeWidth="3" />
        <circle cx="108" cy="130" r="6" fill="#FF666D" />
        <line className="rule-geo__oppose-r" x1="240" y1="130" x2="152" y2="130" stroke="#2B1A1C" strokeWidth="3" />
        <circle cx="152" cy="130" r="6" fill="#FF666D" />
        <line x1="130" y1="44" x2="130" y2="216" stroke="#A8363B" strokeWidth="2" strokeDasharray="8 6" />
      </svg>
    );
  }

  if (id === 'families') {
    return (
      <svg className="rule-geo" viewBox="0 0 260 260" fill="none" aria-hidden="true">
        <circle cx="130" cy="130" r="72" stroke="#2B1A1C" strokeOpacity="0.22" strokeWidth="1.5" />
        <circle className="rule-geo__pt" cx="102" cy="108" r="10" fill="#2B1A1C" />
        <circle className="rule-geo__pt" cx="158" cy="108" r="10" fill="#2B1A1C" />
        <circle className="rule-geo__pt" cx="106" cy="156" r="10" fill="#A8363B" />
        <circle className="rule-geo__pt" cx="154" cy="156" r="10" fill="#A8363B" />
        <line x1="102" y1="108" x2="158" y2="108" stroke="#2B1A1C" strokeWidth="1.5" />
        <line x1="106" y1="156" x2="154" y2="156" stroke="#A8363B" strokeWidth="1.5" />
        <line x1="102" y1="108" x2="106" y2="156" stroke="#2B1A1C" strokeOpacity="0.4" strokeWidth="1.5" />
        <line x1="158" y1="108" x2="154" y2="156" stroke="#2B1A1C" strokeOpacity="0.4" strokeWidth="1.5" />
      </svg>
    );
  }

  // late-rsvp: established grid admitting an additional node
  return (
    <svg className="rule-geo" viewBox="0 0 260 260" fill="none" aria-hidden="true">
      {[64, 112, 160].map((cy) =>
        [62, 110, 158].map((cx) => (
          <circle
            key={`${cx}-${cy}`}
            cx={cx}
            cy={cy}
            r="9"
            stroke="#066A70"
            strokeWidth="1.75"
            fill="rgba(6, 106, 112, 0.12)"
          />
        )),
      )}
      <path
        d="M222 198 C196 198, 194 160, 174 160"
        stroke="#A8363B"
        strokeWidth="2"
        strokeDasharray="4 4"
      />
      <circle cx="222" cy="198" r="11" fill="#FF666D" stroke="#2B1A1C" strokeWidth="2" />
    </svg>
  );
}

/**
 * ACT 04 — THE FIVE RULES
 * Desktop: 500vh pinned full-screen typography sequence (~100vh per rule) with 5 distinct
 * directional entrances, alternating cream/coral/frost accents, and abstract SVG indicators.
 * Mobile / reduced motion: clean vertical sequence with all 5 rules immediately accessible.
 */
export function Act04FiveRules() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktopMotion();
  const usePinned = isDesktop && !reducedMotion;

  useScrollScene(
    sectionRef,
    ({ gsap: g, scope }) => {
      if (!usePinned) return;

      const slides = FIVE_RULES.map((_, idx) =>
        scope.querySelector<HTMLElement>(`[data-rule-slide="${idx}"]`),
      );
      const stage = scope.querySelector<HTMLElement>('[data-rules-stage="true"]');

      const bgByAccent: Record<WeddingRuleItem['accent'], string> = {
        cream: '#FBF7EF',
        coral: '#FCD5D6',
        frost: '#E0F7F7',
      };

      // Initialize slides 1..4 off-stage
      slides.forEach((slide, idx) => {
        if (!slide) return;
        g.set(slide, {
          autoAlpha: idx === 0 ? 1 : 0,
          pointerEvents: idx === 0 ? 'auto' : 'none',
        });
      });

      const tl = g.timeline({
        scrollTrigger: {
          trigger: scope,
          start: 'top top',
          end: '+=460%',
          pin: true,
          scrub: 0.65,
          anticipatePin: 1,
          onUpdate: (self) => {
            const idx = Math.min(
              FIVE_RULES.length - 1,
              Math.floor(self.progress * FIVE_RULES.length),
            );
            setActiveIndex((prev) => (prev === idx ? prev : idx));
          },
        },
      });

      const d = MOTION_DISTANCE.desktop;

      FIVE_RULES.forEach((rule, idx) => {
        if (idx === 0) return;
        const prevSlide = slides[idx - 1];
        const nextSlide = slides[idx];
        if (!prevSlide || !nextSlide) return;

        const prevHead = prevSlide.querySelector('[data-rule-head]');
        const prevCopy = prevSlide.querySelector('[data-rule-copy]');
        const nextHead = nextSlide.querySelector('[data-rule-head]');
        const nextCopy = nextSlide.querySelector('[data-rule-copy]');
        const nextGeo = nextSlide.querySelector('[data-rule-geo]');

        const tStart = idx - 0.38;

        // Outgoing exits left by 100px and reaches autoAlpha 0 cleanly BEFORE incoming starts
        tl.to(
          prevHead,
          { x: d.ruleExitX, opacity: 0, duration: 0.18, ease: GSAP_EASE.exit },
          tStart,
        )
          .to(
            prevCopy,
            { opacity: 0, y: -16, duration: 0.16, ease: GSAP_EASE.exit },
            tStart,
          )
          .to(
            prevSlide,
            { autoAlpha: 0, pointerEvents: 'none', duration: 0.18 },
            tStart,
          );

        // Background accent transitions smoothly across the handoff
        if (stage) {
          tl.to(
            stage,
            {
              backgroundColor: bgByAccent[rule.accent],
              duration: 0.28,
              ease: GSAP_EASE.smoothTransition,
            },
            tStart + 0.12,
          );
        }

        // Incoming slide activates strictly AFTER outgoing slide is invisible (zero overlapping text)
        tl.set(nextSlide, { autoAlpha: 1, pointerEvents: 'auto' }, tStart + 0.22);

        const headFrom: gsap.TweenVars =
          rule.entrance === 'right'
            ? { x: 110, y: 0, scale: 1, opacity: 0 }
            : rule.entrance === 'left'
              ? { x: -110, y: 0, scale: 1, opacity: 0 }
              : rule.entrance === 'scale'
                ? { x: 0, y: 0, scale: MOTION_SCALE.ruleFamilyStart, opacity: 0 }
                : rule.entrance === 'masked'
                  ? { yPercent: 110, x: 0, scale: 1, opacity: 0 }
                  : { y: d.heading, x: 0, scale: 1, opacity: 0 };

        tl.fromTo(
          nextHead,
          headFrom,
          {
            x: 0,
            y: 0,
            yPercent: 0,
            scale: 1,
            opacity: 1,
            duration: 0.36,
            ease: GSAP_EASE.strongEntrance,
          },
          tStart + 0.23,
        )
          .fromTo(
            nextCopy,
            { x: d.ruleSupportX, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.32, ease: GSAP_EASE.standardEntrance },
            tStart + 0.28,
          )
          .fromTo(
            nextGeo,
            { scale: 0.86, opacity: 0, rotation: -8 },
            {
              scale: 1,
              opacity: 1,
              rotation: 0,
              duration: 0.36,
              ease: GSAP_EASE.oversizedType,
            },
            tStart + 0.25,
          );
      });
    },
    [usePinned],
  );

  const activeRule = FIVE_RULES[activeIndex] ?? FIVE_RULES[0];

  return (
    <section
      id="act-rules"
      ref={sectionRef}
      className={usePinned ? 'act-rules act-rules--pinned' : 'act-rules act-rules--stacked'}
      data-act="04"
      data-act-theme="cream"
      data-pinned-rules={usePinned ? 'true' : 'false'}
      aria-label="The five wedding seating rules"
    >
      <div
        className={cn(
          'act-rules__stage',
          !usePinned && 'act-rules__stage--stacked',
        )}
        data-rules-stage="true"
      >
        <div className="container act-rules__header">
          <span className="act-eyebrow">
            <span className="act-eyebrow__dot" aria-hidden="true" />
            ACT 04 · THE FIVE SEATING LAWS
          </span>
          {usePinned && activeRule && (
            <div className="act-rules__counter tabular-nums" aria-live="polite">
              <span>{activeRule.number}</span>
              <span className="act-rules__counter-sep">/</span>
              <span>05 · {activeRule.shortLabel}</span>
            </div>
          )}
        </div>

        <div className="container act-rules__slides">
          {FIVE_RULES.map((rule, idx) => (
            <article
              key={rule.id}
              data-rule-slide={idx}
              data-rule-accent={rule.accent}
              className={cn(
                'act-rules__slide',
                `act-rules__slide--${rule.accent}`,
              )}
            >
              <div className="act-rules__content">
                <div className="act-rules__meta">
                  <span className="act-rules__num tabular-nums">{rule.number}</span>
                  <span className="act-rules__tag">{rule.tag}</span>
                </div>

                {rule.entrance === 'masked' ? (
                  <MaskedText>
                    <h2 className="act-rules__headline" data-rule-head="">
                      {rule.headline}
                    </h2>
                  </MaskedText>
                ) : (
                  <h2 className="act-rules__headline" data-rule-head="">
                    {rule.headline}
                  </h2>
                )}

                <p className="act-rules__detail" data-rule-copy="">
                  {rule.detail}
                </p>
              </div>

              <div
                className="act-rules__geo-frame"
                data-rule-geo=""
                data-cursor-label="VIEW"
              >
                <RuleGeometry id={rule.id} />
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

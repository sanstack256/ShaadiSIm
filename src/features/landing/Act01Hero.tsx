import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { PlayCircle } from 'lucide-react';
import {
  GSAP_EASE,
  MagneticButton,
  MOTION_DISTANCE,
  MOTION_DURATION,
  MOTION_SCALE,
  MOTION_STAGGER,
  SplitText,
  useFinePointer,
  useIsDesktopMotion,
  useReducedMotion,
  useScrollScene,
} from '../../motion';

export interface Act01HeroProps {
  readonly onOpenHall: () => void;
  readonly onOpenDemo: () => void;
}

/**
 * ACT 01 — HERO: TYPOGRAPHIC EXPLOSION
 * Full-screen 100svh dark (#12171C) typographic opening. Zero character illustrations.
 * Choreographed ~2s GSAP entrance, ±8px interpolated pointer reactivity, and
 * scroll-linked exit (0.55–1.0) transitioning from night into warm cream with a rising coral panel.
 */
export function Act01Hero({ onOpenHall, onOpenDemo }: Act01HeroProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const bgRef = useRef<HTMLDivElement | null>(null);
  const headlineWrapRef = useRef<HTMLDivElement | null>(null);
  const headlinePointerRef = useRef<HTMLHeadingElement | null>(null);
  const copyWrapRef = useRef<HTMLDivElement | null>(null);
  const coralPanelRef = useRef<HTMLDivElement | null>(null);
  const bgGridRef = useRef<SVGSVGElement | null>(null);

  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktopMotion();
  const finePointer = useFinePointer();

  // Choreographed ~2s entrance + scroll-linked exit (0.55–1.0)
  useScrollScene(
    sectionRef,
    ({ gsap: g, scope }) => {
      const eyebrow = scope.querySelector('[data-hero="eyebrow"]');
      const line1Words = scope.querySelectorAll('[data-split-token="hero-l1"]');
      const line2Words = scope.querySelectorAll('[data-split-token="hero-l2"]');
      const line3El = scope.querySelector('[data-hero="line3"]');
      const copyLines = scope.querySelectorAll('[data-hero="copy-line"]');
      const ctaGroup = scope.querySelector('[data-hero="cta"]');
      const scrollCue = scope.querySelector('[data-hero="scroll-cue"]');

      if (reducedMotion) {
        g.fromTo(
          scope,
          { opacity: 0 },
          { opacity: 1, duration: MOTION_DURATION.reducedFade, ease: 'none' },
        );
        return;
      }

      const d = isDesktop ? MOTION_DISTANCE.desktop : MOTION_DISTANCE.mobile;

      // Opening timeline (~2.05s total)
      const intro = g.timeline({ defaults: { overwrite: 'auto' } });

      // 0ms — Background
      if (bgRef.current) {
        intro.fromTo(
          bgRef.current,
          { opacity: 0 },
          { opacity: 1, duration: 0.65, ease: GSAP_EASE.standardEntrance },
          0,
        );
      }

      // 120ms — Small eyebrow
      if (eyebrow) {
        intro.fromTo(
          eyebrow,
          { y: 20, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.5, ease: GSAP_EASE.standardEntrance },
          0.12,
        );
      }

      // 280ms — First headline line (split words)
      if (line1Words.length > 0) {
        intro.fromTo(
          line1Words,
          {
            y: d.heroLine1Y,
            opacity: 0,
            rotationX: isDesktop ? -12 : 0,
            scale: MOTION_SCALE.headlineStart,
            transformOrigin: '50% 100%',
          },
          {
            y: 0,
            opacity: 1,
            rotationX: 0,
            scale: 1,
            stagger: MOTION_STAGGER.wordHeroLine1,
            duration: 0.9,
            ease: GSAP_EASE.strongEntrance,
          },
          0.28,
        );
      }

      // 550ms — Second headline line (from right)
      if (line2Words.length > 0) {
        intro.fromTo(
          line2Words,
          { x: d.heroLine2X, opacity: 0 },
          {
            x: 0,
            opacity: 1,
            stagger: MOTION_STAGGER.wordHeroLine2,
            duration: 0.85,
            ease: GSAP_EASE.strongEntrance,
          },
          0.55,
        );
      }

      // 850ms — Third headline line (dramatic oversized rise)
      if (line3El) {
        intro.fromTo(
          line3El,
          { y: d.heroLine3Y, scale: MOTION_SCALE.heroLine3Start, opacity: 0 },
          {
            y: 0,
            scale: 1,
            opacity: 1,
            duration: MOTION_DURATION.dramaticHeadline,
            ease: GSAP_EASE.oversizedType,
          },
          0.85,
        );
      }

      // 1350ms — Supporting copy lines
      if (copyLines.length > 0) {
        intro.fromTo(
          copyLines,
          { y: 28, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            stagger: MOTION_STAGGER.copyLine,
            duration: MOTION_DURATION.smallReveal,
            ease: GSAP_EASE.standardEntrance,
          },
          1.35,
        );
      }

      // 1550ms — CTA entrance
      if (ctaGroup) {
        intro.fromTo(
          ctaGroup,
          { y: 24, scale: 0.96, opacity: 0 },
          {
            y: 0,
            scale: 1,
            opacity: 1,
            duration: 0.5,
            ease: GSAP_EASE.ctaSettle,
          },
          1.55,
        );
      }

      if (scrollCue) {
        intro.fromTo(
          scrollCue,
          { y: 12, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.45, ease: GSAP_EASE.standardEntrance },
          1.75,
        );
      }

      // Scroll-linked exit (hero scroll progress 0.55 → 1.0)
      const exitTl = g.timeline({
        scrollTrigger: {
          trigger: scope,
          start: '55% top',
          end: 'bottom top',
          scrub: 0.65,
        },
      });

      if (headlineWrapRef.current) {
        exitTl.to(
          headlineWrapRef.current,
          {
            y: d.heroExitY,
            scale: MOTION_SCALE.heroExitEnd,
            opacity: 0,
            ease: GSAP_EASE.linear,
          },
          0,
        );
      }

      if (copyWrapRef.current) {
        exitTl.to(
          copyWrapRef.current,
          {
            y: d.heroCopyExitY,
            opacity: 0,
            ease: GSAP_EASE.linear,
          },
          0,
        );
      }

      if (bgGridRef.current) {
        exitTl.to(
          bgGridRef.current,
          {
            y: -d.parallaxBgMax,
            opacity: 0.15,
            ease: GSAP_EASE.linear,
          },
          0,
        );
      }

      exitTl.to(
        scope,
        {
          backgroundColor: '#FBF7EF',
          ease: GSAP_EASE.linear,
        },
        0.15,
      );

      if (coralPanelRef.current) {
        exitTl.fromTo(
          coralPanelRef.current,
          { yPercent: 100, opacity: 0.9 },
          { yPercent: 0, opacity: 1, ease: GSAP_EASE.linear },
          0.1,
        );
      }
    },
    [reducedMotion, isDesktop],
  );

  // Restrained ±8px interpolated pointer reactivity on desktop headline
  useEffect(() => {
    const section = sectionRef.current;
    const heading = headlinePointerRef.current;
    if (!section || !heading || reducedMotion || !isDesktop || !finePointer) {
      return undefined;
    }

    const maxShift = MOTION_DISTANCE.desktop.heroPointerMax;
    const quickX = gsap.quickTo(heading, 'x', {
      duration: 0.45,
      ease: GSAP_EASE.standardEntrance,
    });
    const quickY = gsap.quickTo(heading, 'y', {
      duration: 0.45,
      ease: GSAP_EASE.standardEntrance,
    });

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      const rect = heading.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const nx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const ny = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      quickX(Math.max(-1, Math.min(1, nx)) * maxShift);
      quickY(Math.max(-1, Math.min(1, ny)) * maxShift);
    };

    const onLeave = () => {
      quickX(0);
      quickY(0);
    };

    section.addEventListener('pointermove', onMove, { passive: true });
    section.addEventListener('pointerleave', onLeave);

    return () => {
      section.removeEventListener('pointermove', onMove);
      section.removeEventListener('pointerleave', onLeave);
      gsap.set(heading, { x: 0, y: 0 });
    };
  }, [reducedMotion, isDesktop, finePointer]);

  return (
    <section
      id="act-hero"
      ref={sectionRef}
      className="act-hero"
      data-act="01"
      data-act-theme="night"
      data-theme="night"
      aria-label="ShaadiSim opening: 400 guests, 40 tables, one big problem"
    >
      <div ref={bgRef} className="act-hero__bg" aria-hidden="true">
        {/* Abstract architectural floor-grid geometry (no illustrations) */}
        <svg
          ref={bgGridRef}
          className="act-hero__grid-svg"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <g stroke="rgba(181, 245, 244, 0.08)" strokeWidth="1">
            <line x1="0" y1="180" x2="1440" y2="180" />
            <line x1="0" y1="360" x2="1440" y2="360" />
            <line x1="0" y1="540" x2="1440" y2="540" />
            <line x1="0" y1="720" x2="1440" y2="720" />
            <line x1="240" y1="0" x2="240" y2="900" />
            <line x1="480" y1="0" x2="480" y2="900" />
            <line x1="720" y1="0" x2="720" y2="900" />
            <line x1="960" y1="0" x2="960" y2="900" />
            <line x1="1200" y1="0" x2="1200" y2="900" />
          </g>
          <circle
            cx="1140"
            cy="260"
            r="210"
            stroke="rgba(255, 102, 109, 0.16)"
            strokeWidth="1"
            strokeDasharray="6 8"
          />
          <circle
            cx="1140"
            cy="260"
            r="130"
            stroke="rgba(28, 255, 255, 0.14)"
            strokeWidth="1"
          />
          <rect
            x="116"
            y="610"
            width="180"
            height="1"
            fill="rgba(255, 102, 109, 0.45)"
          />
        </svg>
      </div>

      <div className="container act-hero__stage">
        <div className="act-hero__meta-row" data-hero="eyebrow">
          <span className="act-eyebrow act-eyebrow--dark">
            <span className="act-eyebrow__dot" aria-hidden="true" />
            SHAADISIM · WINTER WEDDING CONSTRAINT ENGINE
          </span>
          <span className="act-hero__coords tabular-nums" aria-hidden="true">
            28.6139° N · 40 TABLES · 10 SEATS EACH
          </span>
        </div>

        <div ref={headlineWrapRef} className="act-hero__headline-wrap">
          <h1 ref={headlinePointerRef} className="act-hero__headline">
            <span className="act-hero__line act-hero__line--1">
              <SplitText text="400 GUESTS." mode="words" dataAttr="hero-l1" />
            </span>{' '}
            <span className="act-hero__line act-hero__line--2">
              <SplitText text="40 TABLES." mode="words" dataAttr="hero-l2" />
            </span>{' '}
            <span className="act-hero__line act-hero__line--3" data-hero="line3">
              ONE <span className="act-hero__frost-word">BIG</span> PROBLEM.
            </span>
          </h1>
        </div>

        <div ref={copyWrapRef} className="act-hero__footer">
          <div className="act-hero__copy">
            <p className="act-hero__copy-line" data-hero="copy-line">
              One winter draught. Two uncles who refuse to share a table.
            </p>
            <p className="act-hero__copy-line act-hero__copy-line--muted" data-hero="copy-line">
              Deterministic constraint solving and minimal-move late RSVP repair — live on AWS.
            </p>
          </div>

          <div className="act-hero__ctas" data-hero="cta">
            <MagneticButton variant="coral" size="lg" onClick={onOpenHall}>
              Open the Hall
            </MagneticButton>
            <MagneticButton
              variant="ghost-dark"
              size="lg"
              showArrow={false}
              leftIcon={<PlayCircle size={18} aria-hidden="true" />}
              onClick={onOpenDemo}
            >
              Launch Demo Mode
            </MagneticButton>
          </div>
        </div>

        <div className="act-hero__scroll-cue" data-hero="scroll-cue" aria-hidden="true">
          <span className="act-hero__scroll-line" />
          <span className="act-hero__scroll-label">SCROLL TO DECONSTRUCT</span>
        </div>
      </div>

      {/* Coral panel rising from bottom during scroll exit (0.55–1.0) */}
      <div
        ref={coralPanelRef}
        className="act-hero__coral-wipe"
        aria-hidden="true"
      />
    </section>
  );
}

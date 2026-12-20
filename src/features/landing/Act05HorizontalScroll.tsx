import { useRef } from 'react';
import { PlayCircle } from 'lucide-react';
import {
  GSAP_EASE,
  HorizontalScene,
  MagneticButton,
  useIsDesktopMotion,
  useReducedMotion,
  useScrollScene,
} from '../../motion';

export interface Act05HorizontalScrollProps {
  readonly onOpenHall: () => void;
  readonly onOpenDemo: () => void;
}

const GRID_COLS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const GRID_ROWS = [0, 1, 2, 3, 4] as const;

/**
 * ACT 05 — HORIZONTAL SCROLL TRANSFORMATION
 * Desktop: 300vw inner horizontal track travelling x: 0 → -200vw inside a pinned 100svh stage
 * controlled smoothly by vertical scroll across THE PROBLEM → THE SOLVER → THE SOLUTION.
 * Mobile / reduced motion: clean vertical 3-panel editorial layout with zero scroll trapping.
 */
export function Act05HorizontalScroll({
  onOpenHall,
  onOpenDemo,
}: Act05HorizontalScrollProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktopMotion();
  const isPinnedHorizontal = isDesktop && !reducedMotion;

  useScrollScene(
    containerRef,
    ({ gsap: g, scope }) => {
      const track = trackRef.current;
      if (!track || !isPinnedHorizontal) return;

      const problemNum = scope.querySelector('[data-hpanel="p1-num"]');
      const solverPaths = scope.querySelectorAll<SVGPathElement>('[data-hpanel="solver-line"]');
      const solverNodes = scope.querySelectorAll('[data-hpanel="solver-node"]');
      const solutionGrid = scope.querySelector('[data-hpanel="solution-grid"]');
      const solutionCta = scope.querySelector('[data-hpanel="solution-cta"]');

      solverPaths.forEach((p) => {
        const len = typeof p.getTotalLength === 'function' ? p.getTotalLength() : 280;
        g.set(p, { strokeDasharray: len, strokeDashoffset: len });
      });

      const scrollTween = g.to(track, {
        xPercent: -66.6667,
        ease: GSAP_EASE.linear,
        scrollTrigger: {
          trigger: scope,
          start: 'top top',
          end: '+=240%',
          pin: true,
          scrub: 0.75,
          anticipatePin: 1,
        },
      });

      // Panel 1 → Panel 2 geometric parallax & drawing synced to containerAnimation
      if (problemNum) {
        g.to(problemNum, {
          x: -140,
          opacity: 0.12,
          ease: GSAP_EASE.linear,
          scrollTrigger: {
            trigger: scope.querySelector('[data-hpanel="1"]'),
            containerAnimation: scrollTween,
            start: 'left left',
            end: 'right left',
            scrub: true,
          },
        });
      }

      if (solverPaths.length > 0) {
        g.to(solverPaths, {
          strokeDashoffset: 0,
          stagger: 0.12,
          ease: GSAP_EASE.standardEntrance,
          scrollTrigger: {
            trigger: scope.querySelector('[data-hpanel="2"]'),
            containerAnimation: scrollTween,
            start: 'left 80%',
            end: 'left 20%',
            scrub: 0.6,
          },
        });
      }

      if (solverNodes.length > 0) {
        g.fromTo(
          solverNodes,
          { scale: 0.6, opacity: 0.3 },
          {
            scale: 1,
            opacity: 1,
            stagger: 0.08,
            ease: GSAP_EASE.strongEntrance,
            scrollTrigger: {
              trigger: scope.querySelector('[data-hpanel="2"]'),
              containerAnimation: scrollTween,
              start: 'left 75%',
              end: 'left 15%',
              scrub: 0.6,
            },
          },
        );
      }

      if (solutionGrid) {
        g.fromTo(
          solutionGrid,
          { scale: 0.92, opacity: 0.35 },
          {
            scale: 1,
            opacity: 1,
            ease: GSAP_EASE.oversizedType,
            scrollTrigger: {
              trigger: scope.querySelector('[data-hpanel="3"]'),
              containerAnimation: scrollTween,
              start: 'left 75%',
              end: 'left 20%',
              scrub: 0.6,
            },
          },
        );
      }

      if (solutionCta) {
        g.fromTo(
          solutionCta,
          { y: 36, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            ease: GSAP_EASE.strongEntrance,
            scrollTrigger: {
              trigger: scope.querySelector('[data-hpanel="3"]'),
              containerAnimation: scrollTween,
              start: 'left 55%',
              end: 'left 15%',
              scrub: 0.5,
            },
          },
        );
      }
    },
    [isPinnedHorizontal],
  );

  return (
    <HorizontalScene
      id="act-horizontal"
      ariaLabel="Horizontal transformation from problem to solver to solution"
      isPinnedHorizontal={isPinnedHorizontal}
      className="act-horiz"
    >
      <div ref={containerRef} className="act-horiz__pin-wrap">
        <div ref={trackRef} className="act-horiz__track">
          {/* PANEL 1: THE PROBLEM */}
          <article className="act-horiz__panel act-horiz__panel--1" data-hpanel="1">
            <div className="act-horiz__panel-inner">
              <div className="act-horiz__header">
                <span className="act-eyebrow">
                  <span className="act-eyebrow__dot" aria-hidden="true" />
                  ACT 05 · PANEL 01 / 03
                </span>
                <span className="act-horiz__slide-num tabular-nums" data-hpanel="p1-num">
                  01
                </span>
              </div>

              <div className="act-horiz__grid-layout">
                <div className="act-horiz__text">
                  <h2 className="act-horiz__title">THE PROBLEM.</h2>
                  <p className="act-horiz__copy">
                    A spreadsheet cannot feel a cold draught from the baraat door, measure an
                    accessible aisle, or stop two feuding uncles from sharing a centerpiece.
                  </p>
                </div>

                <div className="act-horiz__visual" aria-hidden="true">
                  <svg viewBox="0 0 420 260" className="act-horiz__svg" fill="none">
                    {/* Raw unsettled 8×5 hall coordinate lines */}
                    {[40, 85, 130, 175, 220].map((y) => (
                      <line key={`r-${y}`} x1="20" y1={y} x2="400" y2={y} stroke="rgba(43, 26, 28, 0.16)" strokeWidth="1" />
                    ))}
                    {[40, 88, 136, 184, 246, 294, 342, 390].map((x) => (
                      <line key={`c-${x}`} x1={x} y1="20" x2={x} y2="240" stroke="rgba(43, 26, 28, 0.16)" strokeWidth="1" />
                    ))}
                    {/* Draught corridor line */}
                    <rect x="348" y="20" width="52" height="220" fill="rgba(28, 255, 255, 0.22)" />
                    <rect x="196" y="20" width="38" height="220" stroke="#066A70" strokeWidth="1.5" strokeDasharray="4 4" />
                    {/* Conflict cross marks */}
                    <circle cx="136" cy="130" r="14" stroke="#FF666D" strokeWidth="2.5" />
                    <line x1="126" y1="120" x2="146" y2="140" stroke="#A8363B" strokeWidth="2" />
                    <line x1="146" y1="120" x2="126" y2="140" stroke="#A8363B" strokeWidth="2" />
                  </svg>
                </div>
              </div>
            </div>
          </article>

          {/* PANEL 2: THE SOLVER */}
          <article className="act-horiz__panel act-horiz__panel--2" data-hpanel="2">
            <div className="act-horiz__panel-inner">
              <div className="act-horiz__header">
                <span className="act-eyebrow">
                  <span className="act-eyebrow__dot" aria-hidden="true" />
                  ACT 05 · PANEL 02 / 03
                </span>
                <span className="act-horiz__slide-num tabular-nums">02</span>
              </div>

              <div className="act-horiz__grid-layout">
                <div className="act-horiz__text">
                  <h2 className="act-horiz__title">THE SOLVER.</h2>
                  <p className="act-horiz__copy">
                    Three independently seeded candidates run in parallel on AWS Step Functions —
                    enforcing hard safety rules first, then balancing warmth and family togetherness.
                  </p>
                </div>

                <div className="act-horiz__visual" aria-hidden="true">
                  <svg viewBox="0 0 420 260" className="act-horiz__svg" fill="none">
                    {/* Parallel candidate routing lines */}
                    <path data-hpanel="solver-line" d="M36 130 C110 130, 120 58, 210 58 L374 58" stroke="#066A70" strokeWidth="2" />
                    <path data-hpanel="solver-line" d="M36 130 L374 130" stroke="#FF666D" strokeWidth="3" />
                    <path data-hpanel="solver-line" d="M36 130 C110 130, 120 202, 210 202 L374 202" stroke="#2B1A1C" strokeOpacity="0.45" strokeWidth="2" />

                    {/* Candidate seed nodes */}
                    <g data-hpanel="solver-node">
                      <rect x="184" y="42" width="84" height="32" rx="16" fill="#FFFDF8" stroke="#066A70" strokeWidth="1.5" />
                      <text x="226" y="62" textAnchor="middle" fill="#066A70" fontSize="11" fontWeight="700">SEED A</text>
                    </g>
                    <g data-hpanel="solver-node">
                      <rect x="184" y="114" width="84" height="32" rx="16" fill="#FF666D" stroke="#2B1A1C" strokeWidth="1.5" />
                      <text x="226" y="134" textAnchor="middle" fill="#2B1A1C" fontSize="11" fontWeight="800">SEED B ★</text>
                    </g>
                    <g data-hpanel="solver-node">
                      <rect x="184" y="186" width="84" height="32" rx="16" fill="#FFFDF8" stroke="#2B1A1C" strokeOpacity="0.45" strokeWidth="1.5" />
                      <text x="226" y="206" textAnchor="middle" fill="#2B1A1C" fontSize="11" fontWeight="700">SEED C</text>
                    </g>
                    <circle cx="36" cy="130" r="8" fill="#2B1A1C" />
                    <circle cx="374" cy="130" r="9" fill="#FF666D" stroke="#2B1A1C" strokeWidth="2" />
                  </svg>
                </div>
              </div>
            </div>
          </article>

          {/* PANEL 3: THE SOLUTION */}
          <article className="act-horiz__panel act-horiz__panel--3" data-hpanel="3">
            <div className="act-horiz__panel-inner">
              <div className="act-horiz__header">
                <span className="act-eyebrow">
                  <span className="act-eyebrow__dot" aria-hidden="true" />
                  ACT 05 · PANEL 03 / 03
                </span>
                <span className="act-horiz__slide-num tabular-nums">03</span>
              </div>

              <div className="act-horiz__grid-layout">
                <div className="act-horiz__text">
                  <h2 className="act-horiz__title">THE SOLUTION.</h2>
                  <p className="act-horiz__copy">
                    Every table settled, explained in plain language, and versioned immutably in
                    DynamoDB — ready for manual adjustments or last-minute arrivals.
                  </p>
                  <div className="act-horiz__cta-row" data-hpanel="solution-cta">
                    <MagneticButton variant="coral" size="lg" onClick={onOpenHall}>
                      Open the Hall
                    </MagneticButton>
                    <MagneticButton
                      variant="ghost-light"
                      size="lg"
                      showArrow={false}
                      leftIcon={<PlayCircle size={18} aria-hidden="true" />}
                      onClick={onOpenDemo}
                    >
                      Launch Demo Mode
                    </MagneticButton>
                  </div>
                </div>

                <div className="act-horiz__visual" data-hpanel="solution-grid" aria-hidden="true">
                  {/* Settled 8×5 = 40 table matrix */}
                  <svg viewBox="0 0 420 260" className="act-horiz__svg" fill="none">
                    <rect x="192" y="18" width="36" height="224" rx="8" fill="rgba(6, 106, 112, 0.1)" stroke="#066A70" strokeWidth="1.25" />
                    {GRID_ROWS.map((row) =>
                      GRID_COLS.map((col) => {
                        const cx = col < 4 ? 38 + col * 44 : 254 + (col - 4) * 44;
                        const cy = 42 + row * 44;
                        const isWarm = col === 1 || col === 2 || col === 5;
                        const isAisle = col === 3 || col === 4;
                        return (
                          <circle
                            key={`t-${row}-${col}`}
                            cx={cx}
                            cy={cy}
                            r="12"
                            fill={isWarm ? '#FF666D' : isAisle ? '#B5F5F4' : '#FFFDF8'}
                            stroke="#2B1A1C"
                            strokeWidth="1.4"
                          />
                        );
                      }),
                    )}
                  </svg>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </HorizontalScene>
  );
}

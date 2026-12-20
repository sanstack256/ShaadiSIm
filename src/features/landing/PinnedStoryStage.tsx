import { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'framer-motion';
import {
  Accessibility,
  ArrowRight,
  CheckCircle2,
  Flame,
  ShieldCheck,
  Snowflake,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { CharacterFigure } from '../../characters';
import { Button, StatusChip } from '../../components';
import { motionDurationSec, motionEase } from '../../design-system';
import { cn } from '../../utils/cn';
import { CharacterEntrance } from './motionPrimitives';

export interface StoryBeatState {
  readonly dadiWarm: boolean;
  readonly unclesSeparated: boolean;
  readonly aisleClear: boolean;
  readonly sharmasRepaired: boolean;
  readonly chintuRehearsed: boolean;
}

export interface StoryChapterMeta {
  readonly id: string;
  readonly number: string;
  readonly shortLabel: string;
  readonly ruleCode: string;
  readonly atmosphere: 'warm' | 'feud' | 'aisle' | 'late' | 'night';
}

export const STORY_CHAPTERS: readonly StoryChapterMeta[] = [
  {
    id: 'beat-dadi',
    number: '01',
    shortLabel: 'Warmth',
    ruleCode: 'ELDER_DRAUGHT',
    atmosphere: 'warm',
  },
  {
    id: 'beat-uncles',
    number: '02',
    shortLabel: 'Feuds',
    ruleCode: 'KEEP_APART',
    atmosphere: 'feud',
  },
  {
    id: 'beat-farah',
    number: '03',
    shortLabel: 'Aisles',
    ruleCode: 'WHEELCHAIR_ACCESS',
    atmosphere: 'aisle',
  },
  {
    id: 'beat-sharmas',
    number: '04',
    shortLabel: 'Late RSVP',
    ruleCode: 'MINIMAL_MOVE_REPAIR',
    atmosphere: 'late',
  },
  {
    id: 'beat-chintu',
    number: '05',
    shortLabel: 'Chaos Sim',
    ruleCode: 'CHAOS_REHEARSAL',
    atmosphere: 'night',
  },
] as const;

export interface PinnedStoryStageProps {
  readonly beats: StoryBeatState;
  readonly beatsResolvedCount: number;
  readonly onToggleBeat: (key: keyof StoryBeatState) => void;
  readonly onOpenSimulator: () => void;
  readonly onActiveChapterChange?: (chapterIndex: number) => void;
  readonly jumpToChapterRef?: React.MutableRefObject<((index: number) => void) | null>;
}

function useIsDesktopPinned(): boolean {
  const prefersReduced = useReducedMotion();
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth >= 1024;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isDesktop && !prefersReduced;
}

export function PinnedStoryStage({
  beats,
  beatsResolvedCount,
  onToggleBeat,
  onOpenSimulator,
  onActiveChapterChange,
  jumpToChapterRef,
}: PinnedStoryStageProps) {
  const containerRef = useRef<HTMLElement>(null);
  const prefersReduced = useReducedMotion();
  const isPinned = useIsDesktopPinned();
  const [activeIndex, setActiveIndex] = useState(0);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end end'],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    restDelta: 0.001,
  });

  // Update active chapter ONLY when crossing thresholds (zero per-frame React rerenders)
  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    if (!isPinned) return;
    const clamped = Math.max(0, Math.min(0.9999, latest));
    const nextIdx = Math.min(
      STORY_CHAPTERS.length - 1,
      Math.floor(clamped * STORY_CHAPTERS.length),
    );
    setActiveIndex((prev) => {
      if (prev !== nextIdx) {
        onActiveChapterChange?.(nextIdx);
      }
      return nextIdx;
    });
  });

  // Allow fixed rail or chapter pills to scroll cleanly to any chapter inside the 500vh track
  useEffect(() => {
    const jump = (index: number) => {
      const safeIndex = Math.max(0, Math.min(STORY_CHAPTERS.length - 1, index));
      setActiveIndex(safeIndex);
      onActiveChapterChange?.(safeIndex);

      if (isPinned && containerRef.current && typeof window !== 'undefined') {
        const rect = containerRef.current.getBoundingClientRect();
        const containerTop = rect.top + window.scrollY;
        const scrollable = Math.max(
          0,
          containerRef.current.offsetHeight - window.innerHeight,
        );
        const targetRatio = (safeIndex + 0.12) / STORY_CHAPTERS.length;
        window.scrollTo({
          top: containerTop + scrollable * targetRatio,
          behavior: prefersReduced ? 'auto' : 'smooth',
        });
      } else {
        const el = document.getElementById(
          STORY_CHAPTERS[safeIndex]?.id ?? 'beat-dadi',
        );
        el?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
      }
    };

    if (jumpToChapterRef) {
      jumpToChapterRef.current = jump;
    }
    return () => {
      if (jumpToChapterRef) {
        jumpToChapterRef.current = null;
      }
    };
  }, [isPinned, prefersReduced, onActiveChapterChange, jumpToChapterRef]);

  const isBeatSolved = (idx: number): boolean => {
    switch (idx) {
      case 0:
        return beats.dadiWarm;
      case 1:
        return beats.unclesSeparated;
      case 2:
        return beats.aisleClear;
      case 3:
        return beats.sharmasRepaired;
      case 4:
        return beats.chintuRehearsed;
      default:
        return false;
    }
  };

  const renderChapterContent = (chapterIdx: number) => {
    switch (chapterIdx) {
      case 0:
        return (
          <div className="pinned-stage__grid">
            <div className="pinned-stage__copy">
              <div className="pinned-stage__meta">
                <span className="pinned-stage__num">01 / 05</span>
                <StatusChip
                  variant={beats.dadiWarm ? 'valid' : 'cold'}
                  icon={
                    beats.dadiWarm ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <Snowflake size={14} aria-hidden="true" />
                    )
                  }
                  label={
                    beats.dadiWarm
                      ? 'Rule learned: Elders stay warm'
                      : 'Beat 1 · Warmth & Draught'
                  }
                />
              </div>

              <h3 className="pinned-stage__title">
                &ldquo;Dadi can feel a draught from three rooms away.&rdquo;
              </h3>

              <p className="pinned-stage__desc">
                Winter banquet halls fight a constant tug-of-war between angeethi
                heaters and cold entrance draughts. Elders are protected by a
                hard <code>ELDER_DRAUGHT</code> rule — never silently sacrificed
                for a higher soft score.
              </p>

              <div className="pinned-stage__actions">
                <Button
                  variant={beats.dadiWarm ? 'secondary' : 'primary'}
                  size="md"
                  leftIcon={<Flame size={16} aria-hidden="true" />}
                  onClick={() => onToggleBeat('dadiWarm')}
                >
                  {beats.dadiWarm
                    ? 'Test Cold Door Seat'
                    : 'Move Dadi Near Heater'}
                </Button>
              </div>
            </div>

            <div
              className={cn(
                'pinned-visual',
                beats.dadiWarm ? 'pinned-visual--warm' : 'pinned-visual--cold',
              )}
            >
              <div className="pinned-visual__zone-bar" aria-hidden="true">
                <span
                  className={cn(
                    'story-zone-tag story-zone-tag--cold',
                    !beats.dadiWarm && 'story-zone-tag--active',
                  )}
                >
                  <Snowflake size={13} /> Door Draught (T33)
                </span>
                <span className="story-zone-arrow">→</span>
                <span
                  className={cn(
                    'story-zone-tag story-zone-tag--warm',
                    beats.dadiWarm && 'story-zone-tag--active',
                  )}
                >
                  <Flame size={13} /> Angeethi Heater (T2)
                </span>
              </div>

              <CharacterEntrance characterId="kamla-dadi" className="pinned-visual__char">
                <CharacterFigure
                  characterId="kamla-dadi"
                  expression={beats.dadiWarm ? 'happy' : 'worried'}
                  size="lg"
                  showExpressionBadge
                  dialogue={
                    beats.dadiWarm
                      ? 'Ah, right beside the angeethi heater — warm all evening!'
                      : 'Brrr! The baraat door draught is hitting Table 33!'
                  }
                />
              </CharacterEntrance>

              <StatusChip
                variant={beats.dadiWarm ? 'warm' : 'violation'}
                label={
                  beats.dadiWarm
                    ? 'Table T2 · Warm Index 88 · 0 Violations'
                    : 'Table T33 · Draught Zone · ELDER_DRAUGHT'
                }
              />
            </div>
          </div>
        );

      case 1:
        return (
          <div className="pinned-stage__grid">
            <div className="pinned-stage__copy">
              <div className="pinned-stage__meta">
                <span className="pinned-stage__num">02 / 05</span>
                <StatusChip
                  variant={beats.unclesSeparated ? 'valid' : 'violation'}
                  icon={
                    beats.unclesSeparated ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <Users size={14} aria-hidden="true" />
                    )
                  }
                  label={
                    beats.unclesSeparated
                      ? 'Rule learned: Keep apart'
                      : 'Beat 2 · Family Peace Treaty'
                  }
                />
              </div>

              <h3 className="pinned-stage__title">
                &ldquo;Some seating charts are really peace treaties.&rdquo;
              </h3>

              <p className="pinned-stage__desc">
                Balbir Uncle and Prakash Uncle carry a symmetric hard{' '}
                <code>KEEP_APART</code> constraint. Even during parallel
                multi-seed Auto-seat or late RSVP repairs, the conflict graph
                strictly forbids seating them at the same table.
              </p>

              <div className="pinned-stage__actions">
                <Button
                  variant={beats.unclesSeparated ? 'secondary' : 'primary'}
                  size="md"
                  leftIcon={<ShieldCheck size={16} aria-hidden="true" />}
                  onClick={() => onToggleBeat('unclesSeparated')}
                >
                  {beats.unclesSeparated
                    ? 'Put Them Back Together'
                    : 'Separate Across the Hall'}
                </Button>
              </div>
            </div>

            <div
              className={cn(
                'pinned-visual',
                beats.unclesSeparated ? 'pinned-visual--warm' : 'pinned-visual--alert',
              )}
            >
              <div className="pinned-visual__duet">
                <CharacterEntrance characterId="balbir-uncle">
                  <CharacterFigure
                    characterId="balbir-uncle"
                    expression={beats.unclesSeparated ? 'happy' : 'worried'}
                    size="md"
                    showExpressionBadge
                  />
                </CharacterEntrance>

                <div className="pinned-visual__tether" aria-hidden="true">
                  <span
                    className={cn(
                      'story-scene__tether',
                      beats.unclesSeparated
                        ? 'story-scene__tether--calm'
                        : 'story-scene__tether--clash',
                    )}
                  >
                    {beats.unclesSeparated ? 'T10 ↔ T28' : 'CLASH · T12'}
                  </span>
                  <span className="story-scene__tether-sub">
                    {beats.unclesSeparated ? 'Peace preserved' : 'Same table!'}
                  </span>
                </div>

                <CharacterEntrance characterId="prakash-uncle" delay={0.08}>
                  <CharacterFigure
                    characterId="prakash-uncle"
                    expression={beats.unclesSeparated ? 'happy' : 'worried'}
                    size="md"
                    showExpressionBadge
                  />
                </CharacterEntrance>
              </div>

              <StatusChip
                variant={beats.unclesSeparated ? 'valid' : 'violation'}
                label={
                  beats.unclesSeparated
                    ? 'Separated: Table T10 & Table T28 · Peace preserved'
                    : 'KEEP_APART Violation: Both assigned to Table T12'
                }
              />
            </div>
          </div>
        );

      case 2:
        return (
          <div className="pinned-stage__grid">
            <div className="pinned-stage__copy">
              <div className="pinned-stage__meta">
                <span className="pinned-stage__num">03 / 05</span>
                <StatusChip
                  variant={beats.aisleClear ? 'valid' : 'wheelchair'}
                  icon={
                    beats.aisleClear ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <Accessibility size={14} aria-hidden="true" />
                    )
                  }
                  label={
                    beats.aisleClear
                      ? 'Rule learned: Clear aisles'
                      : 'Beat 3 · Wheelchair Access'
                  }
                />
              </div>

              <h3 className="pinned-stage__title">
                &ldquo;A seating plan is also a route.&rdquo;
              </h3>

              <p className="pinned-stage__desc">
                Six aisle-adjacent tables carry explicit accessibility metadata
                along Farah&apos;s central lane. The intelligence engine verifies
                both <code>WHEELCHAIR_ACCESS</code> and{' '}
                <code>AISLE_OBSTRUCTION</code> so the route stays clear from
                entrance to seat.
              </p>

              <div className="pinned-stage__actions">
                <Button
                  variant={beats.aisleClear ? 'secondary' : 'primary'}
                  size="md"
                  leftIcon={<Accessibility size={16} aria-hidden="true" />}
                  onClick={() => onToggleBeat('aisleClear')}
                >
                  {beats.aisleClear
                    ? 'Simulate Blocked Aisle'
                    : 'Clear Farah’s Aisle Route'}
                </Button>
              </div>
            </div>

            <div
              className={cn(
                'pinned-visual',
                beats.aisleClear ? 'pinned-visual--warm' : 'pinned-visual--cold',
              )}
            >
              <div className="pinned-visual__split">
                <CharacterEntrance characterId="farah">
                  <CharacterFigure
                    characterId="farah"
                    expression={beats.aisleClear ? 'happy' : 'worried'}
                    size="lg"
                    showExpressionBadge
                    dialogue={
                      beats.aisleClear
                        ? 'Central aisle clear all the way to accessible Table T4!'
                        : 'Extra chairs are jutting into the central accessibility lane.'
                    }
                  />
                </CharacterEntrance>

                <div className="story-route-diagram" aria-hidden="true">
                  <span className="story-route-diagram__node">Table T4 (Accessible)</span>
                  <div
                    className={cn(
                      'story-route-diagram__lane',
                      beats.aisleClear
                        ? 'story-route-diagram__lane--clear'
                        : 'story-route-diagram__lane--blocked',
                    )}
                  >
                    {beats.aisleClear ? 'Clear Aisle Route ✓' : 'Blocked Chair ✕'}
                  </div>
                  <span className="story-route-diagram__node">Hall Entrance</span>
                </div>
              </div>

              <StatusChip
                variant={beats.aisleClear ? 'valid' : 'violation'}
                label={
                  beats.aisleClear
                    ? 'Accessible Table T4 · Central Aisle Clear'
                    : 'AISLE_OBSTRUCTION · Route blocked at central lane'
                }
              />
            </div>
          </div>
        );

      case 3:
        return (
          <div className="pinned-stage__grid">
            <div className="pinned-stage__copy">
              <div className="pinned-stage__meta">
                <span className="pinned-stage__num">04 / 05</span>
                <StatusChip
                  variant={beats.sharmasRepaired ? 'valid' : 'late'}
                  icon={
                    beats.sharmasRepaired ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <UserPlus size={14} aria-hidden="true" />
                    )
                  }
                  label={
                    beats.sharmasRepaired
                      ? 'Rule learned: Minimal-move repair'
                      : 'Beat 4 · Late RSVP at 7:58 PM'
                  }
                />
              </div>

              <h3 className="pinned-stage__title">
                &ldquo;Then the RSVP arrives at 7:58 PM.&rdquo;
              </h3>

              <p className="pinned-stage__desc">
                Instead of scrambling 400 seated guests, AWS Step Functions
                compares three genuinely distinct strategies (
                <strong>Direct Insertion</strong>, <strong>Minimal Swap</strong>,{' '}
                <strong>Local Table Reshuffle</strong>), previews changes
                non-destructively on the Hall canvas, and commits an immutable
                new plan version.
              </p>

              <div className="pinned-stage__actions">
                <Button
                  variant={beats.sharmasRepaired ? 'secondary' : 'primary'}
                  size="md"
                  leftIcon={<UserPlus size={16} aria-hidden="true" />}
                  onClick={() => onToggleBeat('sharmasRepaired')}
                >
                  {beats.sharmasRepaired
                    ? 'Reset Doorway Arrival'
                    : 'Let The Late Sharmas In'}
                </Button>
              </div>
            </div>

            <div className="pinned-visual pinned-visual--warm">
              <div className="pinned-visual__split">
                <CharacterEntrance characterId="late-sharmas">
                  <CharacterFigure
                    characterId="late-sharmas"
                    expression={beats.sharmasRepaired ? 'happy' : 'worried'}
                    size="lg"
                    showExpressionBadge
                    dialogue={
                      beats.sharmasRepaired
                        ? 'Seated together with just 1 existing chair moved — zero rules broken!'
                        : 'Sorry we forgot to RSVP! Is there room for our family?'
                    }
                  />
                </CharacterEntrance>

                <div className="story-repair-cards" aria-hidden="true">
                  <div
                    className={cn(
                      'story-mini-opt',
                      beats.sharmasRepaired && 'story-mini-opt--active',
                    )}
                  >
                    <strong>A · Direct Insertion</strong>
                    <span>0 moved · Open seats</span>
                  </div>
                  <div
                    className={cn(
                      'story-mini-opt',
                      beats.sharmasRepaired && 'story-mini-opt--active',
                    )}
                  >
                    <strong>B · Minimal Swap</strong>
                    <span>1 moved · Family reunion</span>
                  </div>
                  <div className="story-mini-opt">
                    <strong>C · Local Reshuffle</strong>
                    <span>2 moved · Full consolidation</span>
                  </div>
                </div>
              </div>

              <StatusChip
                variant={beats.sharmasRepaired ? 'valid' : 'late'}
                label={
                  beats.sharmasRepaired
                    ? 'Plan v2 committed · Direct / Swap / Reshuffle ranked'
                    : 'Waiting at doorway · Plan v1 untouched until confirmed'
                }
              />
            </div>
          </div>
        );

      default:
        return (
          <div className="pinned-stage__grid">
            <div className="pinned-stage__copy">
              <div className="pinned-stage__meta">
                <span className="pinned-stage__num">05 / 05</span>
                <StatusChip
                  variant={beats.chintuRehearsed ? 'valid' : 'cold'}
                  icon={
                    beats.chintuRehearsed ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <Zap size={14} aria-hidden="true" />
                    )
                  }
                  label={
                    beats.chintuRehearsed
                      ? 'Rule learned: Chaos rehearsal'
                      : 'Beat 5 · Chintu’s Control Room'
                  }
                />
              </div>

              <h3 className="pinned-stage__title">
                &ldquo;And then there&apos;s Chintu.&rdquo;
              </h3>

              <p className="pinned-stage__desc">
                Heaters trip. Doors stay propped open. Tables spill right before
                dinner. Rehearse 8 deterministic winter wedding chaos scenarios
                inside an isolated Control Room sandbox without risking your
                saved seating plan.
              </p>

              <div className="pinned-stage__actions">
                <Button
                  variant={beats.chintuRehearsed ? 'secondary' : 'primary'}
                  size="md"
                  leftIcon={<Zap size={16} aria-hidden="true" />}
                  onClick={() => onToggleBeat('chintuRehearsed')}
                >
                  {beats.chintuRehearsed
                    ? 'Trigger Another Surprise'
                    : 'Preview Chaos Recovery'}
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  rightIcon={<ArrowRight size={15} aria-hidden="true" />}
                  onClick={onOpenSimulator}
                >
                  Open Chaos Simulator
                </Button>
              </div>
            </div>

            <div className="pinned-visual pinned-visual--night" data-theme="night">
              <CharacterEntrance characterId="chintu" className="pinned-visual__char">
                <CharacterFigure
                  characterId="chintu"
                  expression={beats.chintuRehearsed ? 'happy' : 'worried'}
                  size="lg"
                  showExpressionBadge
                  dialogue={
                    beats.chintuRehearsed
                      ? '8 chaos scenarios ready in Control Room — zero impact on saved plans!'
                      : 'Oops! I propped the door open AND unplugged heater H1!'
                  }
                />
              </CharacterEntrance>

              <StatusChip
                variant={beats.chintuRehearsed ? 'valid' : 'cold'}
                label={
                  beats.chintuRehearsed
                    ? 'Isolated Sandbox · Deterministic Seeded Recovery'
                    : 'Heater H1: OFF · Door Draught: 100%'
                }
              />
            </div>
          </div>
        );
    }
  };

  const activeChapter = STORY_CHAPTERS[activeIndex] ?? STORY_CHAPTERS[0];

  // Desktop: genuine 500vh pinned narrative track with sticky 100svh editorial stage
  if (isPinned) {
    return (
      <section
        ref={containerRef}
        className="pinned-story-track"
        aria-labelledby="story-beats-heading"
        data-pinned-story="true"
      >
        {/* Invisible anchor targets so hash links (#beat-dadi .. #beat-chintu) still work natively */}
        {STORY_CHAPTERS.map((ch, idx) => (
          <div
            key={ch.id}
            id={ch.id}
            className="pinned-story-anchor"
            style={{ top: `${idx * 20}%` }}
            aria-hidden="true"
          />
        ))}

        <div
          className={cn(
            'pinned-stage',
            `pinned-stage--${activeChapter?.atmosphere ?? 'warm'}`,
          )}
          data-active-chapter={activeChapter?.id}
        >
          <div className="container pinned-stage__inner">
            {/* Top chapter bar */}
            <div className="pinned-stage__header">
              <div>
                <h2 id="story-beats-heading" className="pinned-stage__heading">
                  Meet the five rules before dinner starts
                </h2>
              </div>

              <div className="pinned-stage__status">
                <StatusChip
                  variant={beatsResolvedCount === 5 ? 'valid' : 'warm'}
                  label={`Interactive Wedding Story · ${beatsResolvedCount}/5 Rules Learned`}
                />
              </div>
            </div>

            {/* Interactive chapter switcher + continuous scroll progress track */}
            <div className="pinned-stage__nav-wrap">
              <div
                className="pinned-stage__chapters"
                role="tablist"
                aria-label="Story chapters"
              >
                {STORY_CHAPTERS.map((ch, idx) => {
                  const isActive = idx === activeIndex;
                  const solved = isBeatSolved(idx);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={cn(
                        'pinned-stage__tab',
                        isActive && 'pinned-stage__tab--active',
                        solved && 'pinned-stage__tab--solved',
                      )}
                      onClick={() => jumpToChapterRef?.current?.(idx)}
                    >
                      <span className="pinned-stage__tab-num">{ch.number}</span>
                      <span>{ch.shortLabel}</span>
                      {solved && <CheckCircle2 size={13} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>

              <div className="pinned-stage__progress-track" aria-hidden="true">
                <motion.div
                  className="pinned-stage__progress-fill"
                  style={{ scaleX: smoothProgress, transformOrigin: 'left center' }}
                />
              </div>
            </div>

            {/* Coordinated chapter swap via AnimatePresence */}
            <div className="pinned-stage__viewport">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeChapter?.id ?? 'beat-dadi'}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: {
                      duration: motionDurationSec.medium,
                      ease: motionEase.out,
                    },
                  }}
                  exit={{
                    opacity: 0,
                    y: -12,
                    transition: {
                      duration: motionDurationSec.small,
                      ease: motionEase.in,
                    },
                  }}
                >
                  {renderChapterContent(activeIndex)}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Mobile / Tablet / Reduced-Motion: intentionally adapted non-pinned chapter flow (zero scroll trapping)
  return (
    <section
      ref={containerRef}
      className="landing-section landing-story-adapted"
      aria-labelledby="story-beats-heading"
      data-pinned-story="false"
    >
      <div className="container">
        <div className="landing-section__header">
          <StatusChip
            variant={beatsResolvedCount === 5 ? 'valid' : 'warm'}
            label={`Interactive Wedding Story · ${beatsResolvedCount}/5 Rules Learned`}
          />
          <h2 id="story-beats-heading" className="landing-section__title">
            Meet the five rules before dinner starts
          </h2>
          <p className="landing-section__subtitle">
            Every constraint in ShaadiSim belongs to a real person at the wedding.
            Try each chapter below to experience warmth, family peace, accessibility,
            late arrivals, and evening chaos.
          </p>
        </div>

        {/* Compact mobile chapter bar */}
        <nav className="mobile-chapter-bar" aria-label="Jump to story chapter">
          {STORY_CHAPTERS.map((ch, idx) => (
            <a key={ch.id} href={`#${ch.id}`} className="mobile-chapter-pill">
              <span>{ch.number}</span>
              <span>{ch.shortLabel}</span>
              {isBeatSolved(idx) && <CheckCircle2 size={12} aria-hidden="true" />}
            </a>
          ))}
        </nav>

        <div className="adapted-chapters-stack">
          {STORY_CHAPTERS.map((ch, idx) => (
            <article
              key={ch.id}
              id={ch.id}
              className={cn(
                'adapted-chapter-card',
                ch.atmosphere === 'night' && 'adapted-chapter-card--night',
              )}
            >
              {renderChapterContent(idx)}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useScroll, useSpring } from 'framer-motion';
import {
  Accessibility,
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Flame,
  GitBranch,
  PlayCircle,
  ShieldCheck,
  Snowflake,
  Sparkles,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import type { CharacterExpression, CharacterId } from '../domain/types';
import {
  CHARACTER_EXPRESSIONS,
  CHARACTER_LIST,
  CharacterFigure,
  MeeraCoach,
  getCharacterMetadata,
} from '../characters';
import { AppNav, Button, Card, StatusChip } from '../components';
import { motionDurationSec, motionEase } from '../design-system';
import { ArchitectureModal } from '../features/landing/ArchitectureModal';
import { cn } from '../utils/cn';
import './LandingPage.css';

interface StoryBeatState {
  readonly dadiWarm: boolean;
  readonly unclesSeparated: boolean;
  readonly aisleClear: boolean;
  readonly sharmasRepaired: boolean;
  readonly chintuRehearsed: boolean;
}

const STORY_NAV_BEATS = [
  { id: 'beat-dadi', label: '1. Warmth' },
  { id: 'beat-uncles', label: '2. Feuds' },
  { id: 'beat-farah', label: '3. Aisles' },
  { id: 'beat-sharmas', label: '4. Late RSVP' },
  { id: 'beat-chintu', label: '5. Chaos Sim' },
] as const;

const AWS_SERVICES = [
  {
    name: 'AWS Amplify Hosting',
    role: 'HTTPS global hosting, SPA routing & continuous deployment from GitHub.',
  },
  {
    name: 'API Gateway (HTTP API v2)',
    role: 'Authenticated REST routes with strict CORS and signed planner JWT verification.',
  },
  {
    name: 'AWS Lambda (11 arm64)',
    role: 'Authoritative solver, evaluator, repair engine, session auth, and plan persistence.',
  },
  {
    name: 'AWS Step Functions',
    role: 'Standard workflows orchestrating parallel multi-seed Auto-seat and preview/commit Late RSVP.',
  },
  {
    name: 'Amazon DynamoDB',
    role: 'On-demand single-table storage with optimistic concurrency and immutable plan versions.',
  },
  {
    name: 'SSM & CloudWatch',
    role: 'SecureString signing-key storage and structured JSON execution observability logs.',
  },
] as const;

export function LandingPage() {
  const navigate = useNavigate();
  const { scrollYProgress } = useScroll();
  const scaleY = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 26,
    restDelta: 0.001,
  });

  const [heroMeeraExpression, setHeroMeeraExpression] =
    useState<CharacterExpression>('neutral');
  const [selectedCharacterId, setSelectedCharacterId] =
    useState<CharacterId>('kamla-dadi');
  const [selectedExpression, setSelectedExpression] =
    useState<CharacterExpression>('neutral');
  const [architectureOpen, setArchitectureOpen] = useState(false);
  const [showFloatingCoach, setShowFloatingCoach] = useState(false);

  const [beats, setBeats] = useState<StoryBeatState>({
    dadiWarm: false,
    unclesSeparated: false,
    aisleClear: false,
    sharmasRepaired: false,
    chintuRehearsed: false,
  });

  // Only show floating MeeraCoach after scrolling past the hero so there are never two Meeras on screen
  useEffect(() => {
    const onScroll = () => {
      setShowFloatingCoach(window.scrollY > 520);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const beatsResolvedCount = useMemo(
    () => Object.values(beats).filter(Boolean).length,
    [beats],
  );

  const activeCharacter = getCharacterMetadata(selectedCharacterId);

  const meeraCoachExpression: CharacterExpression =
    beatsResolvedCount === 5 ? 'happy' : heroMeeraExpression;

  const meeraCoachMessage =
    beatsResolvedCount === 5
      ? 'All five winter wedding rules solved! You are ready for the 400-guest Hall.'
      : beatsResolvedCount > 0
        ? `${beatsResolvedCount}/5 story constraints resolved. Keep going or jump into the Hall!`
        : 'Try toggling any character scene to see the winter seating rules in action.';

  return (
    <div className="landing">
      <a href="#main-content" className="sr-only landing-skip-link">
        Skip to main content
      </a>

      {/* Fixed desktop scroll-progress rail (PLAN.md §6.1) */}
      <aside className="landing-rail" aria-label="Story progress">
        <div className="landing-rail__track" aria-hidden="true">
          <motion.div
            className="landing-rail__fill"
            style={{ scaleY, transformOrigin: 'top' }}
          />
        </div>
        <nav className="landing-rail__dots" aria-label="Jump to story beat">
          {STORY_NAV_BEATS.map((beat) => (
            <a key={beat.id} href={`#${beat.id}`} className="landing-rail__dot">
              <span className="landing-rail__dot-pip" aria-hidden="true" />
              <span className="landing-rail__dot-label">{beat.label}</span>
            </a>
          ))}
        </nav>
      </aside>

      <AppNav
        activeStage="story"
        rightSlot={
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Cloud size={15} aria-hidden="true" />}
            onClick={() => setArchitectureOpen(true)}
          >
            AWS Stack
          </Button>
        }
      />

      <main id="main-content">
        {/* ACT 0: EDITORIAL HERO */}
        <section className="landing-hero">
          <svg
            className="landing-hero__wind"
            viewBox="0 0 1440 600"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M -40 140 C 260 100, 480 200, 820 130 C 1060 80, 1260 160, 1500 105"
              fill="none"
              stroke="#B5F5F4"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M -20 350 C 310 310, 560 400, 880 330 C 1120 275, 1300 355, 1490 310"
              fill="none"
              stroke="#B5F5F4"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M -60 500 C 220 465, 520 530, 920 475 C 1180 440, 1340 495, 1500 468"
              fill="none"
              stroke="#B5F5F4"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="18 14"
            />
          </svg>

          <div className="container landing-hero__grid">
            <motion.div
              className="landing-hero__copy"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: motionDurationSec.medium,
                ease: motionEase.out,
              }}
            >
              <div className="landing-hero__eyebrow">
                <StatusChip variant="cold" label="Winter Hacks 2026 · Built on AWS" />
                <span className="landing-hero__meta">40 tables · 400 seats · 0 hard rules broken</span>
              </div>

              <h1 className="landing-hero__headline">
                400 guests.{' '}
                <span className="landing-hero__draught">One draught.</span>{' '}
                <span className="landing-hero__uncles">Two uncles</span> who will
                not share a table.
              </h1>

              <p className="landing-hero__lead">
                You&apos;re Meera&apos;s assistant planner for the Sharma-Verma winter
                wedding. Seat 400 guests across 40 tables without a family war, a
                shivering grandmother, or a blocked wheelchair — then repair the
                chart in seconds when relatives RSVP late.
              </p>

              <div className="landing-hero__cta-row">
                <Button
                  variant="primary"
                  size="lg"
                  rightIcon={<ArrowRight size={18} aria-hidden="true" />}
                  onMouseEnter={() => setHeroMeeraExpression('happy')}
                  onMouseLeave={() => setHeroMeeraExpression('neutral')}
                  onFocus={() => setHeroMeeraExpression('happy')}
                  onBlur={() => setHeroMeeraExpression('neutral')}
                  onClick={() => navigate('/hall')}
                >
                  Open the Hall
                </Button>

                <Button
                  variant="secondary"
                  size="lg"
                  leftIcon={<PlayCircle size={18} aria-hidden="true" />}
                  onClick={() => navigate('/hall?demo=1')}
                >
                  Launch Demo Mode
                </Button>

                <Button
                  variant="ghost"
                  size="md"
                  leftIcon={<Zap size={16} aria-hidden="true" />}
                  onClick={() => navigate('/hall/sim')}
                >
                  Chaos Simulator
                </Button>
              </div>

              <ul className="landing-hero__pillars" aria-label="Core seating constraints">
                <li>
                  <Flame size={15} aria-hidden="true" />
                  <span>Elders stay warm</span>
                </li>
                <li>
                  <Accessibility size={15} aria-hidden="true" />
                  <span>Clear wheelchair aisles</span>
                </li>
                <li>
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>Keep feuding uncles apart</span>
                </li>
                <li>
                  <UserPlus size={15} aria-hidden="true" />
                  <span>Minimal-move late RSVPs</span>
                </li>
              </ul>

              <a href="#beat-dadi" className="landing-hero__scroll-cue">
                <ArrowDown size={15} aria-hidden="true" />
                <span>Meet the wedding guests &amp; rules</span>
              </a>
            </motion.div>

            <motion.div
              className="landing-hero__visual"
              initial={{ opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: motionDurationSec.large,
                ease: motionEase.out,
              }}
            >
              <div className="landing-hero__stage">
                <div className="landing-hero__glow" aria-hidden="true" />
                <div className="landing-hero__ring" aria-hidden="true" />
                <CharacterFigure
                  characterId="meera"
                  expression={heroMeeraExpression}
                  size="hero"
                  alt="Meera, ShaadiSim's wedding planner guide"
                />
                <div className="landing-hero__speech">
                  <span className="landing-hero__speaker">Meera · Lead Planner</span>
                  <p className="font-note">
                    {heroMeeraExpression === 'happy'
                      ? '“Let’s seat all 400 guests before the baraat arrives!”'
                      : '“Hover Open the Hall — or scroll down to meet the five rules.”'}
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ACT 1: FIVE CHARACTER-LED INTERACTIVE STORY BEATS */}
        <section
          className="landing-section landing-story"
          aria-labelledby="story-beats-heading"
        >
          <div className="container">
            <div className="landing-section__header">
              <div className="landing-story__top-row">
                <StatusChip
                  variant={beatsResolvedCount === 5 ? 'valid' : 'warm'}
                  label={`Interactive Wedding Story · ${beatsResolvedCount}/5 Rules Learned`}
                />
              </div>
              <h2 id="story-beats-heading" className="landing-section__title">
                Meet the five rules before dinner starts
              </h2>
              <p className="landing-section__subtitle">
                Every constraint in ShaadiSim belongs to a real person at the wedding.
                Try each interactive scene to see how the solver balances winter warmth,
                family peace, accessibility, late arrivals, and evening chaos.
              </p>
            </div>

            <div className="story-beats-stack">
              {/* BEAT 1: KAMLA DADI */}
              <motion.article
                id="beat-dadi"
                className="story-beat"
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: motionDurationSec.medium, ease: motionEase.out }}
              >
                <div className="story-beat__copy">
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
                  <h3 className="story-beat__title">
                    &ldquo;Dadi can feel a draught from three rooms away.&rdquo;
                  </h3>
                  <p className="story-beat__desc">
                    Winter banquet halls fight a constant battle between angeethi heaters
                    and cold entrance draughts. Elders are protected by a hard{' '}
                    <code>ELDER_DRAUGHT</code> rule — never silently traded away for soft
                    preferences.
                  </p>
                  <div className="story-beat__actions">
                    <Button
                      variant={beats.dadiWarm ? 'secondary' : 'primary'}
                      size="md"
                      leftIcon={<Flame size={16} aria-hidden="true" />}
                      onClick={() =>
                        setBeats((prev) => ({ ...prev, dadiWarm: !prev.dadiWarm }))
                      }
                    >
                      {beats.dadiWarm
                        ? 'Test Cold Door Seat'
                        : 'Move Dadi Near Heater'}
                    </Button>
                  </div>
                </div>

                <div
                  className={cn(
                    'story-scene',
                    beats.dadiWarm ? 'story-scene--warm' : 'story-scene--cold',
                  )}
                >
                  <div className="story-scene__env-bar" aria-hidden="true">
                    <span className={cn('story-zone-tag story-zone-tag--cold', !beats.dadiWarm && 'story-zone-tag--active')}>
                      <Snowflake size={13} /> Door Draught (T33)
                    </span>
                    <span className="story-zone-arrow">→</span>
                    <span className={cn('story-zone-tag story-zone-tag--warm', beats.dadiWarm && 'story-zone-tag--active')}>
                      <Flame size={13} /> Angeethi Heater (T2)
                    </span>
                  </div>

                  <div className="story-scene__center">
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
                  </div>

                  <div className="story-scene__footer">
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
              </motion.article>

              {/* BEAT 2: BALBIR & PRAKASH UNCLE */}
              <motion.article
                id="beat-uncles"
                className="story-beat"
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: motionDurationSec.medium, ease: motionEase.out }}
              >
                <div className="story-beat__copy">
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
                  <h3 className="story-beat__title">
                    &ldquo;Some seating charts are really peace treaties.&rdquo;
                  </h3>
                  <p className="story-beat__desc">
                    Balbir Uncle and Prakash Uncle carry a symmetric hard{' '}
                    <code>KEEP_APART</code> constraint. Even during parallel multi-seed
                    solving or late RSVP repairs, the conflict graph forbids placing them
                    at the same table.
                  </p>
                  <div className="story-beat__actions">
                    <Button
                      variant={beats.unclesSeparated ? 'secondary' : 'primary'}
                      size="md"
                      leftIcon={<ShieldCheck size={16} aria-hidden="true" />}
                      onClick={() =>
                        setBeats((prev) => ({
                          ...prev,
                          unclesSeparated: !prev.unclesSeparated,
                        }))
                      }
                    >
                      {beats.unclesSeparated
                        ? 'Put Them Back Together'
                        : 'Separate Across the Hall'}
                    </Button>
                  </div>
                </div>

                <div
                  className={cn(
                    'story-scene',
                    beats.unclesSeparated ? 'story-scene--warm' : 'story-scene--alert',
                  )}
                >
                  <div className="story-scene__duet">
                    <CharacterFigure
                      characterId="balbir-uncle"
                      expression={beats.unclesSeparated ? 'happy' : 'worried'}
                      size="md"
                      showExpressionBadge
                    />

                    <div className="story-scene__tether-col" aria-hidden="true">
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
                        {beats.unclesSeparated ? 'Separate tables' : 'Same table!'}
                      </span>
                    </div>

                    <CharacterFigure
                      characterId="prakash-uncle"
                      expression={beats.unclesSeparated ? 'happy' : 'worried'}
                      size="md"
                      showExpressionBadge
                    />
                  </div>

                  <div className="story-scene__footer">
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
              </motion.article>

              {/* BEAT 3: FARAH */}
              <motion.article
                id="beat-farah"
                className="story-beat"
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: motionDurationSec.medium, ease: motionEase.out }}
              >
                <div className="story-beat__copy">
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
                  <h3 className="story-beat__title">
                    &ldquo;A seating plan is also a route.&rdquo;
                  </h3>
                  <p className="story-beat__desc">
                    Six aisle-adjacent tables carry explicit accessibility metadata along
                    the central lane. The solver enforces both{' '}
                    <code>WHEELCHAIR_ACCESS</code> and <code>AISLE_OBSTRUCTION</code>{' '}
                    checks so Farah always has a clear path from the entrance.
                  </p>
                  <div className="story-beat__actions">
                    <Button
                      variant={beats.aisleClear ? 'secondary' : 'primary'}
                      size="md"
                      leftIcon={<Accessibility size={16} aria-hidden="true" />}
                      onClick={() =>
                        setBeats((prev) => ({ ...prev, aisleClear: !prev.aisleClear }))
                      }
                    >
                      {beats.aisleClear
                        ? 'Simulate Blocked Aisle'
                        : 'Clear Farah’s Aisle Route'}
                    </Button>
                  </div>
                </div>

                <div
                  className={cn(
                    'story-scene',
                    beats.aisleClear ? 'story-scene--warm' : 'story-scene--cold',
                  )}
                >
                  <div className="story-scene__split">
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

                  <div className="story-scene__footer">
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
              </motion.article>

              {/* BEAT 4: THE LATE SHARMAS */}
              <motion.article
                id="beat-sharmas"
                className="story-beat"
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: motionDurationSec.medium, ease: motionEase.out }}
              >
                <div className="story-beat__copy">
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
                  <h3 className="story-beat__title">
                    &ldquo;Then the RSVP arrives at 7:58 PM.&rdquo;
                  </h3>
                  <p className="story-beat__desc">
                    Instead of scrambling 400 seated guests, ShaadiSim&apos;s AWS Step
                    Functions Late RSVP workflow compares three genuinely distinct
                    minimal-move strategies (<strong>Direct Insertion</strong>,{' '}
                    <strong>Minimal Swap</strong>, <strong>Local Table Reshuffle</strong>),
                    previews changes on the canvas, and commits an immutable new version.
                  </p>
                  <div className="story-beat__actions">
                    <Button
                      variant={beats.sharmasRepaired ? 'secondary' : 'primary'}
                      size="md"
                      leftIcon={<UserPlus size={16} aria-hidden="true" />}
                      onClick={() =>
                        setBeats((prev) => ({
                          ...prev,
                          sharmasRepaired: !prev.sharmasRepaired,
                        }))
                      }
                    >
                      {beats.sharmasRepaired
                        ? 'Reset Doorway Arrival'
                        : 'Let The Late Sharmas In'}
                    </Button>
                  </div>
                </div>

                <div className="story-scene story-scene--warm">
                  <div className="story-scene__split">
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
                    <div className="story-repair-cards" aria-hidden="true">
                      <div className={cn('story-mini-opt', beats.sharmasRepaired && 'story-mini-opt--active')}>
                        <strong>A · Direct Insertion</strong>
                        <span>0 moved · Open seats</span>
                      </div>
                      <div className={cn('story-mini-opt', beats.sharmasRepaired && 'story-mini-opt--active')}>
                        <strong>B · Minimal Swap</strong>
                        <span>1 moved · Family reunion</span>
                      </div>
                      <div className="story-mini-opt">
                        <strong>C · Local Reshuffle</strong>
                        <span>2 moved · Full consolidation</span>
                      </div>
                    </div>
                  </div>

                  <div className="story-scene__footer">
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
              </motion.article>

              {/* BEAT 5: CHINTU CHAOS TEASER (DARK CONTROL ROOM PREVIEW) */}
              <motion.article
                id="beat-chintu"
                className="story-beat story-beat--night"
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: motionDurationSec.medium, ease: motionEase.out }}
              >
                <div className="story-beat__copy">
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
                  <h3 className="story-beat__title">
                    &ldquo;And then there&apos;s Chintu.&rdquo;
                  </h3>
                  <p className="story-beat__desc">
                    What if a heater trips while the baraat props the door open and a table
                    suffers a catering spill? Rehearse 8 deterministic chaos scenarios in
                    our isolated dark Control Room without touching your real seating plan.
                  </p>
                  <div className="story-beat__actions">
                    <Button
                      variant={beats.chintuRehearsed ? 'secondary' : 'primary'}
                      size="md"
                      leftIcon={<Zap size={16} aria-hidden="true" />}
                      onClick={() =>
                        setBeats((prev) => ({
                          ...prev,
                          chintuRehearsed: !prev.chintuRehearsed,
                        }))
                      }
                    >
                      {beats.chintuRehearsed
                        ? 'Trigger Another Surprise'
                        : 'Preview Chaos Recovery'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      rightIcon={<ArrowRight size={15} aria-hidden="true" />}
                      onClick={() => navigate('/hall/sim')}
                    >
                      Open Chaos Simulator
                    </Button>
                  </div>
                </div>

                <div className="story-scene story-scene--night" data-theme="night">
                  <div className="story-scene__center">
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
                  </div>
                  <div className="story-scene__footer">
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
              </motion.article>
            </div>
          </div>
        </section>

        {/* UNDER THE HOOD: ENGINE + LIVE AWS ARCHITECTURE */}
        <section
          className="landing-section"
          aria-labelledby="under-hood-heading"
        >
          <div className="container">
            <div className="landing-section__header">
              <StatusChip variant="info" label="Under the Hood · Built on AWS" />
              <h2 id="under-hood-heading" className="landing-section__title">
                Rules → Parallel Solver → Minimal-Move Repair
              </h2>
              <p className="landing-section__subtitle">
                One pure, deterministic TypeScript intelligence engine runs identically
                for fast local Hall previews and authoritative AWS Lambda + Step
                Functions workflows in <code>ap-south-1</code>.
              </p>
            </div>

            <div className="experience-grid">
              <Card tone="warm">
                <StatusChip variant="warm" label="1. Interactive Hall (/hall)" />
                <h3 style={{ marginTop: 'var(--space-3)', fontSize: 'var(--t-h3)' }}>
                  40-Table Visual Planner
                </h3>
                <p style={{ marginTop: 'var(--space-2)', color: 'var(--text-secondary)', fontSize: 'var(--t-small)' }}>
                  Drag-and-drop or keyboard-seat 400 guests across 40 tables with live
                  Warmth, Draught, Accessibility, and Feud overlays, 7–11 PM warmth
                  scrubber, Undo/Redo, and evidence-backed Why? explanations.
                </p>
                <div style={{ marginTop: 'var(--space-4)' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    rightIcon={<ArrowRight size={15} aria-hidden="true" />}
                    onClick={() => navigate('/hall')}
                  >
                    Open the Hall
                  </Button>
                </div>
              </Card>

              <Card>
                <StatusChip variant="valid" label="2. AWS Workflows & History" />
                <h3 style={{ marginTop: 'var(--space-3)', fontSize: 'var(--t-h3)' }}>
                  Auto-seat &amp; Late RSVP
                </h3>
                <p style={{ marginTop: 'var(--space-2)', color: 'var(--text-secondary)', fontSize: 'var(--t-small)' }}>
                  Parallel 3-seed Step Functions Auto-seat and preview-then-commit Late
                  RSVP repair persist immutable plan versions (v1, v2, v3…) in DynamoDB
                  with optimistic concurrency and safe forward restore.
                </p>
                <div style={{ marginTop: 'var(--space-4)' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<GitBranch size={15} aria-hidden="true" />}
                    onClick={() => navigate('/hall?demo=1')}
                  >
                    Try Demo Wedding
                  </Button>
                </div>
              </Card>

              <Card tone="cold">
                <StatusChip variant="cold" label="3. Control Room (/hall/sim)" />
                <h3 style={{ marginTop: 'var(--space-3)', fontSize: 'var(--t-h3)' }}>
                  Chintu Chaos Simulator
                </h3>
                <p style={{ marginTop: 'var(--space-2)', color: 'var(--text-secondary)', fontSize: 'var(--t-small)' }}>
                  Rehearse 8 deterministic winter wedding disruptions side-by-side
                  (Original vs. Disrupted vs. Repaired) inside an isolated sandbox that
                  never alters your saved wedding plan.
                </p>
                <div style={{ marginTop: 'var(--space-4)' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Zap size={15} aria-hidden="true" />}
                    onClick={() => navigate('/hall/sim')}
                  >
                    Open Chaos Simulator
                  </Button>
                </div>
              </Card>
            </div>

            <div className="aws-strip" aria-label="AWS services powering ShaadiSim">
              <div className="aws-strip__head">
                <div>
                  <h3 style={{ margin: 0, fontSize: 'var(--t-h3)' }}>
                    Production AWS Architecture (<code>ap-south-1</code>)
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
                    Deployed via AWS SAM &amp; Amplify Hosting with least-privilege IAM,
                    on-demand DynamoDB, and zero hardcoded secrets.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<Cloud size={15} aria-hidden="true" />}
                  onClick={() => setArchitectureOpen(true)}
                >
                  Inspect Full Architecture
                </Button>
              </div>
              <div className="aws-strip__grid">
                {AWS_SERVICES.map((svc) => (
                  <div key={svc.name} className="aws-strip__item">
                    <strong>{svc.name}</strong>
                    <span>{svc.role}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* FULL 8-CHARACTER CAST GALLERY */}
        <section className="landing-section" aria-labelledby="cast-heading">
          <div className="container">
            <div className="landing-section__header">
              <StatusChip variant="valid" label="Complete Wedding Cast" />
              <h2 id="cast-heading" className="landing-section__title">
                Meet all eight wedding characters
              </h2>
              <p className="landing-section__subtitle">
                Every character reacts directly to application state with{' '}
                <code>neutral</code>, <code>worried</code>, and <code>happy</code>{' '}
                expressions — no decorative cameos.
              </p>
            </div>

            <div className="cast-grid">
              <div className="cast-selector" role="list" aria-label="Wedding characters">
                {CHARACTER_LIST.map((character) => {
                  const isSelected = character.id === selectedCharacterId;
                  return (
                    <button
                      key={character.id}
                      type="button"
                      className={cn(
                        'cast-selector__btn',
                        isSelected && 'cast-selector__btn--active',
                      )}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedCharacterId(character.id)}
                    >
                      <CharacterFigure
                        characterId={character.id}
                        expression={isSelected ? selectedExpression : 'neutral'}
                        size="xs"
                        alt=""
                      />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--t-small)' }}>
                          {character.name}
                        </div>
                        <div style={{ fontSize: 'var(--t-micro)', opacity: 0.8 }}>
                          {character.role}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <Card>
                <div className="cast-preview">
                  <CharacterFigure
                    characterId={activeCharacter.id}
                    expression={selectedExpression}
                    size="lg"
                    showExpressionBadge
                  />
                  <div>
                    <StatusChip variant="info" label={activeCharacter.role} />
                    <h3 style={{ marginTop: 'var(--space-3)', fontSize: 'var(--t-h2)' }}>
                      {activeCharacter.name}
                    </h3>
                    <p style={{ marginTop: 'var(--space-2)', color: 'var(--text-secondary)' }}>
                      {activeCharacter.constraintFocus}
                    </p>
                    <p
                      className="font-note"
                      style={{ marginTop: 'var(--space-3)', color: 'var(--coral-700)' }}
                    >
                      &ldquo;{activeCharacter.expressionDescriptions[selectedExpression]}&rdquo;
                    </p>

                    <div
                      className="cast-preview__controls"
                      role="group"
                      aria-label={`Expression selector for ${activeCharacter.name}`}
                    >
                      {CHARACTER_EXPRESSIONS.map((expression) => (
                        <Button
                          key={expression}
                          size="sm"
                          variant={
                            selectedExpression === expression
                              ? 'primary'
                              : 'secondary'
                          }
                          aria-pressed={selectedExpression === expression}
                          onClick={() => setSelectedExpression(expression)}
                        >
                          {expression.charAt(0).toUpperCase() + expression.slice(1)}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </section>

        {/* FINAL CONVERSION BAND */}
        <section className="landing-cta-band">
          <div className="container landing-cta-band__inner">
            <div className="landing-cta-band__copy">
              <CharacterFigure
                characterId="meera"
                expression="happy"
                size="sm"
                alt="Meera smiling, ready to open the wedding hall"
              />
              <div>
                <h2 style={{ fontSize: 'var(--t-h1)', lineHeight: 'var(--lh-h1)' }}>
                  Ready? The baraat is 2 hours away.
                </h2>
                <p style={{ marginTop: 'var(--space-2)', maxWidth: '54ch' }}>
                  Jump into the 40-table Hall to seat 400 guests with real AWS Step
                  Functions Auto-seat, compare Late RSVP repairs, or rehearse winter
                  chaos with Chintu.
                </p>
              </div>
            </div>

            <div className="landing-cta-band__actions">
              <Button
                variant="primary"
                size="lg"
                leftIcon={<Sparkles size={18} aria-hidden="true" />}
                onClick={() => navigate('/hall')}
              >
                Open the Hall
              </Button>
              <Button
                variant="secondary"
                size="lg"
                leftIcon={<PlayCircle size={18} aria-hidden="true" />}
                onClick={() => navigate('/hall?demo=1')}
              >
                Demo Mode
              </Button>
            </div>
          </div>
        </section>
      </main>

      {/* Floating Meera coach appears cleanly once scrolled past Hero (never duplicates Hero Meera) */}
      {showFloatingCoach && (
        <MeeraCoach
          variant="floating"
          expression={meeraCoachExpression}
          message={meeraCoachMessage}
          primaryAction={{
            label: 'Open the Hall',
            onClick: () => navigate('/hall'),
          }}
          menuActions={[
            { label: 'Go to the Hall', onClick: () => navigate('/hall') },
            { label: 'Open Demo Mode', onClick: () => navigate('/hall?demo=1') },
            { label: 'Launch Chaos Simulator', onClick: () => navigate('/hall/sim') },
            { label: 'View AWS Architecture', onClick: () => setArchitectureOpen(true) },
          ]}
        />
      )}

      <ArchitectureModal
        open={architectureOpen}
        onClose={() => setArchitectureOpen(false)}
      />
    </div>
  );
}

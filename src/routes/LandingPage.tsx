import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { animate, motion, useMotionValue, useMotionValueEvent, useScroll, useSpring, useTransform } from 'framer-motion';
import {
  Accessibility,
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Flame,
  GitBranch,
  LayoutGrid,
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
import { motionEase } from '../design-system';
import { ArchitectureModal } from '../features/landing/ArchitectureModal';
import {
  CountUp, CustomCursor, Magnetic, Marquee, Preloader, Reveal, ScrollLock, ScrollWords,
  SmoothScroll, Snowfall, SplitText, TiltCard, useIsFinePointer, useLenis,
  usePrefersReducedMotion, useShowIntro,
} from '../features/landing/motion';
import { springMagnet, springScroll } from '../features/landing/motion/presets';
import { Backdrop, HeroStage, Typewriter } from '../features/landing/HeroEffects';
import { AwsGrid, Night, StoryChip, StoryCopy, StoryParticles, StoryScene } from '../features/landing/StoryEffects';
import { useHeadlineProximity } from '../features/landing/useHeadlineProximity';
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
  return <SmoothScroll><LandingContent /></SmoothScroll>;
}

const HERO_LINES = ['400 guests. One', 'draught. Two uncles', 'who will not share a', 'table.'] as const;
const HERO_TITLE = HERO_LINES.join(' ');

function LandingContent() {
  const navigate = useNavigate();
  const { scrollY, scrollYProgress } = useScroll();
  const scaleY = useSpring(scrollYProgress, springScroll);
  const reduce = usePrefersReducedMotion();
  const fine = useIsFinePointer();
  const showIntro = useShowIntro();
  const lenis = useLenis();
  const root = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const coach = useRef<HTMLDivElement>(null);
  const bounce = useMotionValue(0);
  const [heroHeight, setHeroHeight] = useState(() => window.innerHeight);
  const [headlineReady, setHeadlineReady] = useState(() => !document.fonts || document.fonts.check('800 48px Fraunces'));
  const [navScrolled, setNavScrolled] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const [activeBeat, setActiveBeat] = useState('');
  const [castHover, setCastHover] = useState<CharacterId | null>(null);
  const heroTimer = useRef(0);
  const heroProgress = useTransform(scrollY, [0, heroHeight], [0, 1]);
  const copyY = useTransform(heroProgress, [0, 0.9], [0, -90]);
  const copyOpacity = useTransform(heroProgress, [0, 0.9], [1, 0.15]);
  const stageY = useTransform(heroProgress, [0, 1], [0, 60]);
  const stageScale = useTransform(heroProgress, [0, 1], [1, 0.9]);
  const stageRotate = useTransform(heroProgress, [0, 1], [0, -2]);
  const wind1 = useTransform(heroProgress, [0, 1], [0, -80]);
  const wind2 = useTransform(heroProgress, [0, 1], [0, -50]);
  const wind3 = useTransform(heroProgress, [0, 1], [0, -110]);
  const uncleLeft = useSpring(0, springMagnet);
  const uncleRight = useSpring(0, springMagnet);
  useHeadlineProximity(hero);

  useEffect(() => {
    if (headlineReady || !document.fonts) return;
    let disposed = false;
    const ready = () => { if (!disposed) setHeadlineReady(true); };
    const fallback = window.setTimeout(ready, 1000);
    void document.fonts.load('800 48px Fraunces').then(ready, ready);
    return () => { disposed = true; clearTimeout(fallback); };
  }, [headlineReady]);

  const [heroMeeraExpression, setHeroMeeraExpression] =
    useState<CharacterExpression>('neutral');
  const [selectedCharacterId, setSelectedCharacterId] =
    useState<CharacterId>('kamla-dadi');
  const [selectedExpression, setSelectedExpression] =
    useState<CharacterExpression>('neutral');
  const [architectureOpen, setArchitectureOpen] = useState(false);
  const closeArchitecture = useCallback(() => setArchitectureOpen(false), []);
  const [showFloatingCoach, setShowFloatingCoach] = useState(false);

  const [beats, setBeats] = useState<StoryBeatState>({
    dadiWarm: false,
    unclesSeparated: false,
    aisleClear: false,
    sharmasRepaired: false,
    chintuRehearsed: false,
  });

  useMotionValueEvent(scrollY, 'change', (latest) => {
    setShowFloatingCoach(latest > 520);
    setNavScrolled(latest > 80);
    setNavHidden(!reduce && latest > 400 && latest > (scrollY.getPrevious() ?? latest));
  });

  useEffect(() => {
    const resize = () => setHeroHeight(window.innerHeight);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      clearTimeout(heroTimer.current);
    };
  }, []);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActiveBeat(entry.target.id);
        else setActiveBeat((active) => active === entry.target.id ? '' : active);
      }
    }, { rootMargin: '-45% 0px -45% 0px' });
    STORY_NAV_BEATS.forEach(({ id }) => {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const landing = root.current;
    if (!landing || reduce || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        target.toggleAttribute('data-motion-visible', isIntersecting);
      });
    }, { rootMargin: '100px' });
    landing.querySelectorAll('.story-beat, .landing-cta-band, .landing-hero, .aws-strip').forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [reduce]);

  useEffect(() => {
    uncleLeft.set(beats.unclesSeparated && !reduce ? -24 : 0);
    uncleRight.set(beats.unclesSeparated && !reduce ? 24 : 0);
  }, [beats.unclesSeparated, reduce, uncleLeft, uncleRight]);

  const heroEntrance = (index: number) => ({
    initial: { opacity: 0, y: reduce ? 0 : 40 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduce ? 0.2 : 0.9, ease: motionEase.expo, delay: reduce ? 0 : (showIntro ? 1 : 0) + index * 0.09 },
  });

  const bounceMeera = () => {
    clearTimeout(heroTimer.current);
    setHeroMeeraExpression('happy');
    if (!reduce) {
      bounce.jump(-28);
      animate(bounce, 0, { type: 'spring', stiffness: 260, damping: 12 });
    }
    heroTimer.current = window.setTimeout(() => setHeroMeeraExpression('neutral'), 1600);
  };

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
    <div className="landing" ref={root} data-reduced={reduce} data-cursor-enabled={fine && !reduce}
      onClick={(event) => {
        if (!lenis || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
          || !(event.target instanceof Element)) return;
        const anchor = event.target.closest<HTMLAnchorElement>('a[href^="#beat-"]');
        const id = anchor?.hash;
        const target = id && document.getElementById(id.slice(1));
        if (!target) return;
        event.preventDefault();
        history.replaceState(history.state, '', id);
        lenis.resize();
        lenis.scrollTo(target, { offset: -88, duration: 1.4, easing: (t) => 1 - Math.pow(1 - t, 4) });
      }}>
      <ScrollLock locked={architectureOpen} />
      <Preloader show={showIntro} />
      <CustomCursor scrollY={scrollY} />
      <Backdrop progress={scrollYProgress} />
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
            <a key={beat.id} href={`#${beat.id}`} className="landing-rail__dot" aria-current={activeBeat === beat.id ? "location" : undefined}>
              <span className="landing-rail__dot-pip" aria-hidden="true" />
              <span className="landing-rail__dot-label">{beat.label}</span>
            </a>
          ))}
        </nav>
      </aside>

      <AppNav
        activeStage="story"
        transparentAtTop
        overlayScrolled={navScrolled}
        overlayHidden={navHidden}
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

      <main id="main-content" tabIndex={-1}>
        {/* ACT 0: EDITORIAL HERO */}
        <section className="landing-hero" ref={hero} data-headline-ready={headlineReady}>
          <Snowfall scrollY={scrollY} celebration={beatsResolvedCount === 5} coach={coach} />
          <svg
            className="landing-hero__wind"
            viewBox="0 0 1440 600"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <motion.path
              style={{ x: reduce ? 0 : wind1 }}
              d="M -40 140 C 260 100, 480 200, 820 130 C 1060 80, 1260 160, 1500 105"
              fill="none"
              stroke="#B5F5F4"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <motion.path
              style={{ x: reduce ? 0 : wind2 }}
              d="M -20 350 C 310 310, 560 400, 880 330 C 1120 275, 1300 355, 1490 310"
              fill="none"
              stroke="#B5F5F4"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <motion.path
              style={{ x: reduce ? 0 : wind3 }}
              d="M -60 500 C 220 465, 520 530, 920 475 C 1180 440, 1340 495, 1500 468"
              fill="none"
              stroke="#B5F5F4"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="18 14"
            />
          </svg>

          <div className="container landing-hero__grid">
            <motion.div className="landing-hero__copy" style={{ y: reduce ? 0 : copyY, opacity: reduce ? 1 : copyOpacity }}>
              <motion.div className="landing-hero__eyebrow" {...heroEntrance(0)}>
                <StatusChip variant="cold" label="Winter Hacks 2026 · Built on AWS" />
                <span className="landing-hero__meta">40 tables · 400 seats · 0 hard rules broken</span>
              </motion.div>

              <SplitText as="h1" text={HERO_TITLE} preferredLines={HERO_LINES} className="landing-hero__headline"
                by={fine ? 'char' : 'word'} trigger="mount" delay={showIntro ? 1 : 0} />

              <motion.p className="landing-hero__lead" {...heroEntrance(1)}>
                You&apos;re Meera&apos;s assistant planner for the Sharma-Verma winter
                wedding. Seat 400 guests across 40 tables without a family war, a
                shivering grandmother, or a blocked wheelchair — then repair the
                chart in seconds when relatives RSVP late.
              </motion.p>

              <motion.div className="landing-hero__cta-row" {...heroEntrance(2)}>
                <Magnetic><Button className="landing-wipe-button landing-pulse-button"
                  onPointerEnter={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    event.currentTarget.style.setProperty('--wipe-x', `${event.clientX - rect.left}px`);
                    event.currentTarget.style.setProperty('--wipe-y', `${event.clientY - rect.top}px`);
                  }}
                  variant="primary"
                  size="lg"
                  rightIcon={<span className="landing-arrow" aria-hidden="true"><ArrowRight size={18} /><ArrowRight size={18} /></span>}
                  onMouseEnter={() => setHeroMeeraExpression('happy')}
                  onMouseLeave={() => setHeroMeeraExpression('neutral')}
                  onFocus={() => setHeroMeeraExpression('happy')}
                  onBlur={() => setHeroMeeraExpression('neutral')}
                  onClick={() => navigate('/hall')}
                >
                  Open the Hall
                </Button></Magnetic>

                <Magnetic><Button className="landing-wipe-button"
                  onPointerEnter={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    event.currentTarget.style.setProperty('--wipe-x', `${event.clientX - rect.left}px`);
                    event.currentTarget.style.setProperty('--wipe-y', `${event.clientY - rect.top}px`);
                  }}
                  variant="secondary"
                  size="lg"
                  leftIcon={<PlayCircle size={18} aria-hidden="true" />}
                  onClick={() => navigate('/hall?demo=1')}
                >
                  Launch Demo Mode
                </Button></Magnetic>

                <Button className="landing-wipe-button"
                  onPointerEnter={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    event.currentTarget.style.setProperty('--wipe-x', `${event.clientX - rect.left}px`);
                    event.currentTarget.style.setProperty('--wipe-y', `${event.clientY - rect.top}px`);
                  }}
                  variant="ghost"
                  size="md"
                  leftIcon={<Zap size={16} aria-hidden="true" />}
                  onClick={() => navigate('/hall/sim')}
                >
                  Chaos Simulator
                </Button>
              </motion.div>

              <motion.ul {...heroEntrance(3)} className="landing-hero__pillars" aria-label="Core seating constraints">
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
              </motion.ul>

              <motion.a {...heroEntrance(4)} href="#beat-dadi" className="landing-hero__scroll-cue">
                <ArrowDown size={15} aria-hidden="true" />
                <span>Meet the wedding guests &amp; rules</span>
              </motion.a>
            </motion.div>

            <motion.div className="landing-hero__visual" style={{ y: reduce ? 0 : stageY, scale: reduce ? 1 : stageScale, rotate: reduce ? 0 : stageRotate }}>
              <motion.div {...heroEntrance(1)}>
                <HeroStage hero={hero}
                  figure={<motion.button className="landing-meera-button" type="button" aria-label="Meera, ShaadiSim's wedding planner guide"
                    onClick={bounceMeera} style={{ y: bounce }}>
                    <CharacterFigure landingMotion reduceMotion={reduce} characterId="meera" expression={heroMeeraExpression}
                      size="hero" alt="Meera, ShaadiSim's wedding planner guide" />
                  </motion.button>}
                  speech={<div className="landing-hero__speech">
                    <span className="landing-hero__speaker">Meera · Lead Planner</span>
                    <p className="font-note"><Typewriter text={heroMeeraExpression === 'happy'
                      ? '“Let’s seat all 400 guests before the baraat arrives!”'
                      : '“Hover Open the Hall — or scroll down to meet the five rules.”'} /></p>
                  </div>}
                />
              </motion.div>
            </motion.div>
          </div>
        </section>
        <Marquee scrollY={scrollY} />
        <div className="container landing-stats">
          {[[40, 'tables'], [400, 'seats'], [0, 'hard rules broken']].map(([value, label], index) =>
            <Reveal key={label} delay={index * 0.12}>
              <div className="landing-stat-value"><CountUp value={Number(value)} /></div>
              <span>{label}</span>
            </Reveal>
          )}
        </div>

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
              <SplitText as="h2" id="story-beats-heading" className="landing-section__title" text="Meet the five rules before dinner starts" />
              <p className="landing-section__subtitle"><ScrollWords text={'Every constraint in ShaadiSim belongs to a real person at the wedding. Try each interactive scene to see how the solver balances winter warmth, family peace, accessibility, late arrivals, and evening chaos.'} /></p>
            </div>

            <div className="story-beats-stack">
              {/* BEAT 1: KAMLA DADI */}
              <article id="beat-dadi" className="story-beat">
                <StoryCopy index={1}>
                  <StoryChip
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
                  <SplitText as="h3" by="line" duration={0.8} className="story-beat__title" text={'“Dadi can feel a draught from three rooms away.”'} />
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
                </StoryCopy>

                <StoryScene
                  className={cn(
                    'story-scene',
                    beats.dadiWarm ? 'story-scene--warm' : 'story-scene--cold',
                  )}
                >
                  <div className="story-dadi-frost" data-warm={beats.dadiWarm} aria-hidden="true" />
                  <StoryParticles key={String(beats.dadiWarm)} kind={beats.dadiWarm ? 'embers' : 'snow'} count={beats.dadiWarm ? 28 : 18} />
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
                    <CharacterFigure landingMotion reduceMotion={reduce}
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
                    <StoryChip
                      variant={beats.dadiWarm ? 'warm' : 'violation'}
                      label={
                        beats.dadiWarm
                          ? 'Table T2 · Warm Index 88 · 0 Violations'
                          : 'Table T33 · Draught Zone · ELDER_DRAUGHT'
                      }
                    />
                  </div>
                </StoryScene>
              </article>

              {/* BEAT 2: BALBIR & PRAKASH UNCLE */}
              <article id="beat-uncles" className="story-beat">
                <StoryCopy index={2}>
                  <StoryChip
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
                  <SplitText as="h3" by="line" duration={0.8} className="story-beat__title" text={'“Some seating charts are really peace treaties.”'} />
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
                </StoryCopy>

                <StoryScene
                  className={cn(
                    'story-scene',
                    beats.unclesSeparated ? 'story-scene--warm' : 'story-scene--alert',
                  )}
                >
                  <div className="story-scene__duet">
                    <motion.div className="story-uncle" style={{ x: uncleLeft }}><CharacterFigure landingMotion reduceMotion={reduce}
                      characterId="balbir-uncle"
                      expression={beats.unclesSeparated ? 'happy' : 'worried'}
                      size="md"
                      showExpressionBadge
                    /></motion.div>

                    <div className="story-scene__tether-col" aria-hidden="true">
                      <svg viewBox="0 0 100 24" className="story-tether-svg">
                        <path fill="none" stroke="currentColor" strokeWidth="2"
                          d="M0 12 C25 12 75 12 100 12"
                          className={beats.unclesSeparated ? 'story-tether-straight' : 'story-tether-tense'}>
                          {!reduce && (beats.unclesSeparated
                            ? <animate key="apart" attributeName="d" dur="180ms" fill="freeze"
                                values="M0 12 C25 5 75 19 100 12; M0 12 C25 15 75 9 100 12; M0 12 C25 12 75 12 100 12" />
                            : <animate key="together" attributeName="d" dur="3.2s" repeatCount="indefinite"
                                values="M0 12 C25 1 75 23 100 12; M0 12 C25 23 75 1 100 12; M0 12 C25 1 75 23 100 12" />)}
                        </path>
                      </svg>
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

                    <motion.div className="story-uncle" style={{ x: uncleRight }}><CharacterFigure landingMotion reduceMotion={reduce}
                      characterId="prakash-uncle"
                      expression={beats.unclesSeparated ? 'happy' : 'worried'}
                      size="md"
                      showExpressionBadge
                    /></motion.div>
                  </div>

                  <div className="story-scene__footer">
                    <StoryChip
                      variant={beats.unclesSeparated ? 'valid' : 'violation'}
                      label={
                        beats.unclesSeparated
                          ? 'Separated: Table T10 & Table T28 · Peace preserved'
                          : 'KEEP_APART Violation: Both assigned to Table T12'
                      }
                    />
                  </div>
                </StoryScene>
              </article>

              {/* BEAT 3: FARAH */}
              <article id="beat-farah" className="story-beat">
                <StoryCopy index={3}>
                  <StoryChip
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
                  <SplitText as="h3" by="line" duration={0.8} className="story-beat__title" text={'“A seating plan is also a route.”'} />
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
                </StoryCopy>

                <StoryScene
                  className={cn(
                    'story-scene',
                    beats.aisleClear ? 'story-scene--warm' : 'story-scene--cold',
                  )}
                >
                  <div className="story-scene__split">
                    <CharacterFigure landingMotion reduceMotion={reduce}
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
                        <svg className="story-route-flow" viewBox="0 0 100 44"><path d="M50 0V44" /></svg>
                        <i className="story-route-dot" />
                        <div className="story-route-chairs" data-clear={beats.aisleClear}><i /><i /></div>
                      </div>
                      <span className="story-route-diagram__node">Hall Entrance</span>
                    </div>
                  </div>

                  <div className="story-scene__footer">
                    <StoryChip
                      variant={beats.aisleClear ? 'valid' : 'violation'}
                      label={
                        beats.aisleClear
                          ? 'Accessible Table T4 · Central Aisle Clear'
                          : 'AISLE_OBSTRUCTION · Route blocked at central lane'
                      }
                    />
                  </div>
                </StoryScene>
              </article>

              {/* BEAT 4: THE LATE SHARMAS */}
              <article id="beat-sharmas" className="story-beat">
                <StoryCopy index={4}>
                  <StoryChip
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
                  <SplitText as="h3" by="line" duration={0.8} className="story-beat__title" text={'“Then the RSVP arrives at 7:58 PM.”'} />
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
                </StoryCopy>

                <StoryScene className="story-scene story-scene--warm">
                  <div className="story-scene__split">
                    <CharacterFigure landingMotion reduceMotion={reduce}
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
                    <div className="story-repair-cards" aria-hidden="true" data-repaired={beats.sharmasRepaired}>
                      <div className={'story-mini-opt'}>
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
                    <StoryChip
                      variant={beats.sharmasRepaired ? 'valid' : 'late'}
                      label={
                        beats.sharmasRepaired
                          ? 'Plan v2 committed · Direct / Swap / Reshuffle ranked'
                          : 'Waiting at doorway · Plan v1 untouched until confirmed'
                      }
                    />
                  </div>
                </StoryScene>
              </article>

              {/* BEAT 5: CHINTU CHAOS TEASER (DARK CONTROL ROOM PREVIEW) */}
              </div>
          </div>
          <Night>
            <article id="beat-chintu" className="story-beat story-beat--night">
                <StoryCopy index={5}>
                  <StoryChip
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
                  <SplitText as="h3" by="line" duration={0.8} className="story-beat__title" text={"“And then there's Chintu.”"} />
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
                </StoryCopy>

                <StoryScene className="story-scene story-scene--night" theme="night">
                  <StoryParticles kind="alerts" count={12} />
                  <div className="story-scene__center">
                    <CharacterFigure landingMotion reduceMotion={reduce}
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
                    <StoryChip
                      variant={beats.chintuRehearsed ? 'valid' : 'cold'}
                      label={
                        beats.chintuRehearsed
                          ? 'Isolated Sandbox · Deterministic Seeded Recovery'
                          : 'Heater H1: OFF · Door Draught: 100%'
                      }
                    />
                  </div>
                </StoryScene>
              </article>
          </Night>
        </section>

        {/* UNDER THE HOOD: ENGINE + LIVE AWS ARCHITECTURE */}
        <section
          className="landing-section"
          aria-labelledby="under-hood-heading"
        >
          <div className="container">
            <div className="landing-section__header">
              <StatusChip variant="info" label="Under the Hood · Built on AWS" />
              <SplitText as="h2" id="under-hood-heading" className="landing-section__title" text="Rules → Parallel Solver → Minimal-Move Repair" />
              <p className="landing-section__subtitle"><ScrollWords text={'One pure, deterministic TypeScript intelligence engine runs identically for fast local Hall previews and authoritative AWS Lambda + Step Functions workflows in ap-south-1.'} /></p>
            </div>

            <div className="experience-grid">
              <Reveal y={48} duration={0.8}><TiltCard max={4} className="landing-feature"><Card tone="warm">
                <LayoutGrid size={24} className="landing-feature-icon" aria-hidden="true" />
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
              </Card></TiltCard></Reveal>

              <Reveal y={48} duration={0.8} delay={1 * 0.09}><TiltCard max={4} className="landing-feature"><Card>
                <GitBranch size={24} className="landing-feature-icon" aria-hidden="true" />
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
              </Card></TiltCard></Reveal>

              <Reveal y={48} duration={0.8} delay={2 * 0.09}><TiltCard max={4} className="landing-feature"><Card tone="cold">
                <Zap size={24} className="landing-feature-icon" aria-hidden="true" />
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
              </Card></TiltCard></Reveal>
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
              <AwsGrid services={AWS_SERVICES} />
            </div>
          </div>
        </section>

        {/* FULL 8-CHARACTER CAST GALLERY */}
        <section className="landing-section" aria-labelledby="cast-heading">
          <div className="container">
            <div className="landing-section__header">
              <StatusChip variant="valid" label="Complete Wedding Cast" />
              <SplitText as="h2" id="cast-heading" className="landing-section__title" text="Meet all eight wedding characters" />
              <p className="landing-section__subtitle"><ScrollWords text={'Every character reacts directly to application state with neutral, worried, and happy expressions — no decorative cameos.'} /></p>
            </div>

            <div className="cast-grid">
              <div className="cast-selector" role="list" aria-label="Wedding characters">
                {CHARACTER_LIST.map((character, index) => {
                  const isSelected = character.id === selectedCharacterId;
                  return (
                    <motion.button
                      key={character.id}
                                            data-cursor="view"
                      onPointerEnter={() => { if (fine && !reduce) setCastHover(character.id); }}
                      onPointerLeave={() => setCastHover(null)}
                      type="button"
                      className={cn(
                        'cast-selector__btn',
                        isSelected && 'cast-selector__btn--active',
                      )}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedCharacterId(character.id)}
                    >
                      {isSelected && <motion.span className="cast-ring" layoutId={reduce ? undefined : "cast-ring"} transition={{ type: 'spring', stiffness: 300, damping: 30 }} aria-hidden="true" />}
                      <motion.span className="cast-portrait" initial={reduce || typeof IntersectionObserver === 'undefined' ? false : { clipPath: 'inset(100% 0 0 0)' }}
                        whileInView={typeof IntersectionObserver === 'undefined' ? undefined : { clipPath: 'inset(0% 0 0 0)' }}
                        viewport={{ once: true }} transition={{ duration: reduce ? 0 : 0.9, delay: reduce ? 0 : index * 0.1, ease: motionEase.quart }}>
                      <motion.span className="cast-portrait-image"
                        initial={reduce || typeof IntersectionObserver === 'undefined' ? false : { scale: 1.25 }}
                        whileInView={typeof IntersectionObserver === 'undefined' ? undefined : { scale: 1 }}
                        viewport={{ once: true }} transition={{ duration: reduce ? 0 : 1.2, delay: reduce ? 0 : index * 0.1, ease: motionEase.expo }}>
                      <CharacterFigure landingMotion reduceMotion={reduce}
                        characterId={character.id}
                        expression={castHover === character.id ? 'happy' : isSelected ? selectedExpression : 'neutral'}
                        size="lg"
                        alt=""
                      />
                      </motion.span>
                      </motion.span>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--t-small)' }}>
                          {character.name}
                        </div>
                        <div style={{ fontSize: 'var(--t-micro)', opacity: 0.8 }}>
                          {character.role}
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </div>

              <Card>
                <motion.div className="cast-preview" key={activeCharacter.id}
                  initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduce ? 0.2 : 0.3 }}>
                  <CharacterFigure landingMotion reduceMotion={reduce}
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
                </motion.div>
              </Card>
            </div>
          </div>
        </section>

        {/* FINAL CONVERSION BAND */}
        <section className="landing-cta-band" data-cursor-tone="light">
          <StoryParticles kind="marigolds" count={24} parallax />
          <div className="container landing-cta-band__inner">
            <div className="landing-cta-band__copy">
              <motion.div className="landing-finale-meera" initial={typeof IntersectionObserver === 'undefined' || reduce ? false : { x: -80, opacity: 0 }}
                whileInView={typeof IntersectionObserver === 'undefined' ? undefined : { x: 0, opacity: 1, rotate: reduce ? 0 : [0, 6, -4, 0] }}
                viewport={{ once: true }} transition={{ duration: reduce ? 0.2 : 0.9, delay: reduce ? 0 : 1.32, ease: motionEase.expo }}>
              <CharacterFigure landingMotion reduceMotion={reduce}
                characterId="meera"
                expression="happy"
                size="lg"
                alt="Meera smiling, ready to open the wedding hall"
              />
              </motion.div>
              <div>
                <SplitText as="h2" className="landing-finale-title" text="Ready? The baraat is 2 hours away." accent="baraat" stagger={0.07} />
                <Reveal delay={1.68} className="landing-finale-note">
                <p style={{ marginTop: 'var(--space-2)', maxWidth: '54ch' }}>
                  Jump into the 40-table Hall to seat 400 guests with real AWS Step
                  Functions Auto-seat, compare Late RSVP repairs, or rehearse winter
                  chaos with Chintu.
                </p>
                </Reveal>
              </div>
            </div>

            <div className="landing-cta-band__actions">
              <Magnetic strength={0.4}><Button
                variant="primary"
                size="lg"
                leftIcon={<Sparkles size={18} aria-hidden="true" />}
                onClick={() => navigate('/hall')}
              >
                Open the Hall
              </Button></Magnetic>
              <Magnetic strength={0.4}><Button
                variant="secondary"
                size="lg"
                leftIcon={<PlayCircle size={18} aria-hidden="true" />}
                onClick={() => navigate('/hall?demo=1')}
              >
                Demo Mode
              </Button></Magnetic>
            </div>
          </div>
        </section>
      </main>

      {/* Floating Meera coach appears cleanly once scrolled past Hero (never duplicates Hero Meera) */}
      {showFloatingCoach && (
        <div ref={coach} className={beatsResolvedCount === 5 ? 'landing-coach landing-coach--celebrate' : 'landing-coach'}>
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
        </div>
      )}

      <ArchitectureModal
        open={architectureOpen}
        onClose={closeArchitecture}
      />
    </div>
  );
}

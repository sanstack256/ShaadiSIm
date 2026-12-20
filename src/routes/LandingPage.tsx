import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useScroll, useSpring } from 'framer-motion';
import { Cloud } from 'lucide-react';
import type { CharacterExpression, CharacterId } from '../domain/types';
import { MeeraCoach } from '../characters';
import { AppNav, Button } from '../components';
import { ArchitectureModal } from '../features/landing/ArchitectureModal';
import { CastShowcase } from '../features/landing/CastShowcase';
import { ChaosTransitionBand } from '../features/landing/ChaosTransitionBand';
import { FinalCtaBand } from '../features/landing/FinalCtaBand';
import { HeroSection } from '../features/landing/HeroSection';
import { KineticInterlude } from '../features/landing/KineticInterlude';
import {
  PinnedStoryStage,
  STORY_CHAPTERS,
  type StoryBeatState,
} from '../features/landing/PinnedStoryStage';
import { PipelineShowcase } from '../features/landing/PipelineShowcase';
import { cn } from '../utils/cn';
import './LandingPage.css';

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
  const [activeChapterIndex, setActiveChapterIndex] = useState(0);

  const jumpToChapterRef = useRef<((index: number) => void) | null>(null);

  const [beats, setBeats] = useState<StoryBeatState>({
    dadiWarm: false,
    unclesSeparated: false,
    aisleClear: false,
    sharmasRepaired: false,
    chintuRehearsed: false,
  });

  useEffect(() => {
    const onScroll = () => {
      setShowFloatingCoach(window.scrollY > 560);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleToggleBeat = useCallback((key: keyof StoryBeatState) => {
    setBeats((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const beatsResolvedCount = useMemo(
    () => Object.values(beats).filter(Boolean).length,
    [beats],
  );

  const meeraCoachExpression: CharacterExpression =
    beatsResolvedCount === 5 ? 'happy' : heroMeeraExpression;

  const meeraCoachMessage =
    beatsResolvedCount === 5
      ? 'All five winter wedding rules solved! You are ready for the 400-guest Hall.'
      : beatsResolvedCount > 0
        ? `${beatsResolvedCount}/5 story constraints resolved. Keep scrolling or jump straight into the Hall!`
        : 'Scroll through the 5 chapters or interact with each scene to learn the seating rules.';

  const openHall = useCallback(() => navigate('/hall'), [navigate]);
  const openDemo = useCallback(() => navigate('/hall?demo=1'), [navigate]);
  const openSimulator = useCallback(() => navigate('/hall/sim'), [navigate]);

  return (
    <div className="landing">
      <a href="#main-content" className="sr-only landing-skip-link">
        Skip to main content
      </a>

      {/* Fixed desktop story-progress rail synced to active chapter */}
      <aside className="landing-rail" aria-label="Story progress">
        <div className="landing-rail__track" aria-hidden="true">
          <motion.div
            className="landing-rail__fill"
            style={{ scaleY, transformOrigin: 'top' }}
          />
        </div>
        <nav className="landing-rail__dots" aria-label="Jump to story chapter">
          {STORY_CHAPTERS.map((chapter, idx) => {
            const isActive = idx === activeChapterIndex;
            return (
              <button
                key={chapter.id}
                type="button"
                className={cn(
                  'landing-rail__dot',
                  isActive && 'landing-rail__dot--active',
                )}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`Jump to chapter ${chapter.number}: ${chapter.shortLabel}`}
                onClick={() => jumpToChapterRef.current?.(idx)}
              >
                <span className="landing-rail__dot-pip" aria-hidden="true" />
                <span className="landing-rail__dot-label">
                  {chapter.number} · {chapter.shortLabel}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>

      <AppNav
        activeStage="story"
        transparentAtTop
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
        {/* ACT 0: CINEMATIC FULL-SCREEN HERO */}
        <HeroSection
          meeraExpression={heroMeeraExpression}
          onMeeraExpressionChange={setHeroMeeraExpression}
          onOpenHall={openHall}
          onOpenDemo={openDemo}
          onOpenSimulator={openSimulator}
        />

        {/* KINETIC TYPOGRAPHY INTERLUDE */}
        <KineticInterlude />

        {/* ACT 1: 500VH PINNED FIVE-CHAPTER STORY STAGE (ADAPTED ON MOBILE / REDUCED MOTION) */}
        <PinnedStoryStage
          beats={beats}
          beatsResolvedCount={beatsResolvedCount}
          onToggleBeat={handleToggleBeat}
          onOpenSimulator={openSimulator}
          onActiveChapterChange={setActiveChapterIndex}
          jumpToChapterRef={jumpToChapterRef}
        />

        {/* ACT 2: ANIMATED TECHNICAL INTELLIGENCE PIPELINE & AWS ARCHITECTURE */}
        <PipelineShowcase
          onOpenHall={openHall}
          onOpenDemo={openDemo}
          onOpenArchitecture={() => setArchitectureOpen(true)}
        />

        {/* ACT 3: EDITORIAL FILM-POSTER CAST SHOWCASE */}
        <CastShowcase
          selectedCharacterId={selectedCharacterId}
          selectedExpression={selectedExpression}
          onSelectCharacter={setSelectedCharacterId}
          onSelectExpression={setSelectedExpression}
        />

        {/* ACT 4: DRAMATIC CONTROL ROOM CHAOS TRANSITION */}
        <ChaosTransitionBand onOpenSimulator={openSimulator} />

        {/* FINALE: CELEBRATORY STORY CTA */}
        <FinalCtaBand
          onOpenHall={openHall}
          onOpenDemo={openDemo}
          onOpenSimulator={openSimulator}
        />
      </main>

      {showFloatingCoach && (
        <MeeraCoach
          variant="floating"
          expression={meeraCoachExpression}
          message={meeraCoachMessage}
          primaryAction={{
            label: 'Open the Hall',
            onClick: openHall,
          }}
          menuActions={[
            { label: 'Go to the Hall', onClick: openHall },
            { label: 'Open Demo Mode', onClick: openDemo },
            { label: 'Launch Chaos Simulator', onClick: openSimulator },
            {
              label: 'View AWS Architecture',
              onClick: () => setArchitectureOpen(true),
            },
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

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Cloud, Flame, PlayCircle, Sparkles } from 'lucide-react';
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

export function LandingPage() {
  const navigate = useNavigate();
  const [heroMeeraExpression, setHeroMeeraExpression] =
    useState<CharacterExpression>('neutral');
  const [selectedCharacterId, setSelectedCharacterId] =
    useState<CharacterId>('balbir-uncle');
  const [selectedExpression, setSelectedExpression] =
    useState<CharacterExpression>('neutral');
  const [architectureOpen, setArchitectureOpen] = useState(false);

  const activeCharacter = getCharacterMetadata(selectedCharacterId);

  return (
    <div className="landing">
      <AppNav
        activeStage="story"
        rightSlot={
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Cloud size={16} aria-hidden="true" />}
            onClick={() => setArchitectureOpen(true)}
          >
            AWS Stack
          </Button>
        }
      />

      <main>
        <section className="landing-hero">
          <svg
            className="landing-hero__wind"
            viewBox="0 0 1440 520"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M -40 120 C 260 90, 480 180, 820 120 C 1060 80, 1260 150, 1500 100"
              fill="none"
              stroke="#B5F5F4"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M -20 310 C 310 270, 560 360, 880 290 C 1120 240, 1300 320, 1490 275"
              fill="none"
              stroke="#B5F5F4"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M -60 440 C 220 410, 520 470, 920 420 C 1180 390, 1340 440, 1500 415"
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
              <StatusChip variant="cold" label="Winter Hacks 2026 · Stage 1 Foundation" />

              <h1 className="landing-hero__headline">
                400 guests.{' '}
                <span className="landing-hero__draught">One draught.</span>{' '}
                <span className="landing-hero__uncles">Two uncles</span> who will
                not share a table.
              </h1>

              <p className="landing-hero__lead">
                ShaadiSim is an interactive Indian winter wedding seating
                planner. Balance heater warmth, family harmony, wheelchair
                clearance, and late RSVPs before the baraat arrives.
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
                  Open Demo Mode
                </Button>

                <Button
                  variant="ghost"
                  size="md"
                  onClick={() => setArchitectureOpen(true)}
                >
                  See AWS Architecture
                </Button>
              </div>

              <div className="landing-hero__chips" aria-label="Core seating constraints">
                <StatusChip variant="warm" label="Elders stay warm" />
                <StatusChip variant="wheelchair" label="Clear wheelchair aisles" />
                <StatusChip variant="violation" label="Keep feuding uncles apart" />
                <StatusChip variant="late" label="Minimal-move late RSVPs" />
              </div>
            </motion.div>

            <motion.div
              className="landing-hero__visual"
              initial={{ opacity: 0, x: 32 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: motionDurationSec.large,
                ease: motionEase.out,
              }}
            >
              <div className="landing-hero__glow" aria-hidden="true" />
              <CharacterFigure
                characterId="meera"
                expression={heroMeeraExpression}
                size="hero"
                showExpressionBadge
                alt="Meera, ShaadiSim's wedding planner guide"
              />
              <p className="font-note" style={{ color: 'var(--text-secondary)' }}>
                Hover &ldquo;Open the Hall&rdquo; to see Meera react
              </p>
            </motion.div>
          </div>
        </section>

        <section className="landing-section" aria-labelledby="experiences-heading">
          <div className="container">
            <div className="landing-section__header">
              <StatusChip variant="info" label="Three Experiences" />
              <h2 id="experiences-heading" className="landing-section__title">
                Story, Hall, and Chaos Rehearsal
              </h2>
              <p className="landing-section__subtitle">
                Every route shell is live in Stage 1 so later stages drop the
                seating canvas, solver, AWS backend, and simulator straight into
                place without rewrites.
              </p>
            </div>

            <div className="experience-grid">
              <Card tone="warm">
                <StatusChip variant="warm" label="Route: /" />
                <h3 style={{ marginTop: 'var(--space-3)', fontSize: 'var(--t-h3)' }}>
                  1. Story
                </h3>
                <p style={{ marginTop: 'var(--space-2)', color: 'var(--text-secondary)', fontSize: 'var(--t-small)' }}>
                  Introduces the wedding cast and winter seating rules through
                  interactive beats led by Meera.
                </p>
              </Card>

              <Card>
                <StatusChip variant="valid" label="Route: /hall" />
                <h3 style={{ marginTop: 'var(--space-3)', fontSize: 'var(--t-h3)' }}>
                  2. The Hall
                </h3>
                <p style={{ marginTop: 'var(--space-2)', color: 'var(--text-secondary)', fontSize: 'var(--t-small)' }}>
                  Data-driven SVG seating floor plan, guest panel, live rule
                  insights, warmth overlays, and Demo Mode at <code>/hall?demo=1</code>.
                </p>
                <div style={{ marginTop: 'var(--space-4)' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    rightIcon={<ArrowRight size={15} aria-hidden="true" />}
                    onClick={() => navigate('/hall')}
                  >
                    Enter Hall Shell
                  </Button>
                </div>
              </Card>

              <Card tone="cold">
                <StatusChip variant="cold" label="Route: /hall/sim" />
                <h3 style={{ marginTop: 'var(--space-3)', fontSize: 'var(--t-h3)' }}>
                  3. Simulator
                </h3>
                <p style={{ marginTop: 'var(--space-2)', color: 'var(--text-secondary)', fontSize: 'var(--t-small)' }}>
                  Dark Control Room theme where Chintu tests seating plans
                  against open doors, tripped heaters, and late arrivals.
                </p>
                <div style={{ marginTop: 'var(--space-4)' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Flame size={15} aria-hidden="true" />}
                    onClick={() => navigate('/hall/sim')}
                  >
                    Open Simulator Shell
                  </Button>
                </div>
              </Card>
            </div>
          </div>
        </section>

        <section className="landing-section" aria-labelledby="cast-heading">
          <div className="container">
            <div className="landing-section__header">
              <StatusChip variant="valid" label="Character Asset Architecture" />
              <h2 id="cast-heading" className="landing-section__title">
                Meet all eight wedding characters
              </h2>
              <p className="landing-section__subtitle">
                Every character supports <code>neutral</code>, <code>worried</code>,
                and <code>happy</code> state-driven expressions and automatically
                loads transparent WebP or PNG illustrations when supplied.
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

        <section className="landing-cta-band">
          <div className="container landing-cta-band__inner">
            <div>
              <h2 style={{ fontSize: 'var(--t-h1)', lineHeight: 'var(--lh-h1)' }}>
                Ready? The baraat is 2 hours away.
              </h2>
              <p style={{ marginTop: 'var(--space-2)', maxWidth: '54ch' }}>
                Inspect the Hall layout shell, overlay toggles, and docked Meera
                assistant prepared for Stage 2&apos;s interactive seating canvas.
              </p>
            </div>

            <Button
              variant="primary"
              size="lg"
              leftIcon={<Sparkles size={18} aria-hidden="true" />}
              onClick={() => navigate('/hall')}
            >
              Open the Hall
            </Button>
          </div>
        </section>
      </main>

      <MeeraCoach
        variant="floating"
        expression={heroMeeraExpression}
        message="Welcome to ShaadiSim! Start in the Hall or inspect all eight characters above."
        primaryAction={{
          label: 'Open the Hall',
          onClick: () => navigate('/hall'),
        }}
        menuActions={[
          { label: 'Go to the Hall', onClick: () => navigate('/hall') },
          { label: 'Open Demo Mode', onClick: () => navigate('/hall?demo=1') },
          { label: 'Preview Simulator', onClick: () => navigate('/hall/sim') },
          { label: 'View AWS Architecture', onClick: () => setArchitectureOpen(true) },
        ]}
      />

      <ArchitectureModal
        open={architectureOpen}
        onClose={() => setArchitectureOpen(false)}
      />
    </div>
  );
}

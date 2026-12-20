import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { CharacterExpression, CharacterId } from '../../domain/types';
import {
  CHARACTER_EXPRESSIONS,
  CHARACTER_LIST,
  CharacterFigure,
  getCharacterMetadata,
} from '../../characters';
import { Button, StatusChip } from '../../components';
import { motionDurationSec, motionEase } from '../../design-system';
import { cn } from '../../utils/cn';
import { CharacterEntrance, MaskedLine } from './motionPrimitives';

export interface CastShowcaseProps {
  readonly selectedCharacterId: CharacterId;
  readonly selectedExpression: CharacterExpression;
  readonly onSelectCharacter: (id: CharacterId) => void;
  readonly onSelectExpression: (expression: CharacterExpression) => void;
}

export function CastShowcase({
  selectedCharacterId,
  selectedExpression,
  onSelectCharacter,
  onSelectExpression,
}: CastShowcaseProps) {
  const prefersReduced = useReducedMotion();
  const activeIndex = CHARACTER_LIST.findIndex(
    (c) => c.id === selectedCharacterId,
  );
  const activeCharacter = getCharacterMetadata(selectedCharacterId);
  const castNum = String(Math.max(1, activeIndex + 1)).padStart(2, '0');

  return (
    <section className="cine-cast" aria-labelledby="cast-heading">
      <div className="container">
        <div className="cine-section-head">
          <StatusChip variant="valid" label="Complete Wedding Cast · 08 Characters" />
          <h2 id="cast-heading" className="cine-section-title">
            <MaskedLine mode="inView">
              Meet all eight wedding characters
            </MaskedLine>
          </h2>
          <p className="cine-section-sub">
            Every character carries a distinct job in the product and reacts
            directly to live solver state with <code>neutral</code>,{' '}
            <code>worried</code>, and <code>happy</code> expressions.
          </p>
        </div>

        {/* Film-poster spotlight stage */}
        <div className="cine-cast__stage">
          <span className="cine-cast__watermark" aria-hidden="true">
            {castNum}
          </span>

          <div className="cine-cast__spotlight">
            <AnimatePresence mode="wait">
              <CharacterEntrance
                key={activeCharacter.id}
                characterId={activeCharacter.id}
                className="cine-cast__figure"
              >
                <CharacterFigure
                  characterId={activeCharacter.id}
                  expression={selectedExpression}
                  size="lg"
                  showExpressionBadge
                />
              </CharacterEntrance>
            </AnimatePresence>

            <div className="cine-cast__bio">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeCharacter.id}-${selectedExpression}`}
                  initial={{ opacity: 0, y: prefersReduced ? 0 : 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: prefersReduced ? 0 : -10 }}
                  transition={{
                    duration: motionDurationSec.small,
                    ease: motionEase.out,
                  }}
                >
                  <div className="cine-cast__meta-row">
                    <span className="cine-cast__index">CAST {castNum} / 08</span>
                    <StatusChip variant="info" label={activeCharacter.role} />
                  </div>

                  <h3 className="cine-cast__name">{activeCharacter.name}</h3>
                  <p className="cine-cast__focus">
                    {activeCharacter.constraintFocus}
                  </p>
                  <blockquote className="cine-cast__quote font-note">
                    &ldquo;{activeCharacter.expressionDescriptions[selectedExpression]}&rdquo;
                  </blockquote>
                </motion.div>
              </AnimatePresence>

              <div
                className="cine-cast__expr-controls"
                role="group"
                aria-label={`Expression selector for ${activeCharacter.name}`}
              >
                {CHARACTER_EXPRESSIONS.map((expression) => (
                  <Button
                    key={expression}
                    size="sm"
                    variant={
                      selectedExpression === expression ? 'primary' : 'secondary'
                    }
                    aria-pressed={selectedExpression === expression}
                    onClick={() => onSelectExpression(expression)}
                  >
                    {expression.charAt(0).toUpperCase() + expression.slice(1)}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Sleek horizontal filmstrip roster */}
        <div
          className="cine-cast__strip"
          role="list"
          aria-label="Wedding characters"
        >
          {CHARACTER_LIST.map((character, idx) => {
            const isSelected = character.id === selectedCharacterId;
            return (
              <button
                key={character.id}
                type="button"
                className={cn(
                  'cine-cast__pill',
                  isSelected && 'cine-cast__pill--active',
                )}
                aria-pressed={isSelected}
                onClick={() => onSelectCharacter(character.id)}
              >
                <CharacterFigure
                  characterId={character.id}
                  expression={isSelected ? selectedExpression : 'neutral'}
                  size="xs"
                  alt=""
                />
                <div className="cine-cast__pill-text">
                  <span className="cine-cast__pill-num">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <strong>{character.name}</strong>
                  <small>{character.role}</small>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

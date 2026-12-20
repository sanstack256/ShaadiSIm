import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Meh, Smile } from 'lucide-react';
import type { CharacterExpression, CharacterId } from '../domain/types';
import { motionDurationSec, motionEase } from '../design-system';
import { cn } from '../utils/cn';
import {
  getCharacterMetadata,
  resolveCharacterAsset,
  type ResolvedCharacterAsset,
} from './manifest';
import './CharacterFigure.css';

export type CharacterSize = 'xs' | 'sm' | 'md' | 'lg' | 'hero';

export interface CharacterFigureProps {
  readonly characterId: CharacterId;
  readonly expression: CharacterExpression;
  readonly size?: CharacterSize;
  readonly alt?: string;
  readonly dialogue?: string;
  readonly showExpressionBadge?: boolean;
  readonly className?: string;
  readonly landingMotion?: boolean;
  readonly reduceMotion?: boolean;
  readonly assetOverride?: ResolvedCharacterAsset;
}

const EXPRESSION_LABELS: Readonly<Record<CharacterExpression, string>> = {
  neutral: 'Neutral',
  worried: 'Worried',
  happy: 'Happy',
};

function ExpressionIcon({ expression }: { readonly expression: CharacterExpression }) {
  switch (expression) {
    case 'happy':
      return <Smile size={13} aria-hidden="true" />;
    case 'worried':
      return <AlertTriangle size={13} aria-hidden="true" />;
    case 'neutral':
      return <Meh size={13} aria-hidden="true" />;
  }
}

export function CharacterFigure({
  characterId,
  expression,
  size = 'md',
  alt,
  dialogue,
  showExpressionBadge = false,
  className,
  assetOverride,
  landingMotion = false,
  reduceMotion = false,
}: CharacterFigureProps) {
  const metadata = getCharacterMetadata(characterId);
  const resolvedAsset =
    assetOverride ?? resolveCharacterAsset(characterId, expression);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [characterId, expression, resolvedAsset.src]);

  const description = alt ?? metadata.expressionDescriptions[expression];
  const isCompact = size === 'xs' || size === 'sm';
  const showImage = resolvedAsset.available && resolvedAsset.src && !imageFailed;

  return (
    <div
      className={cn(
        'character-figure',
        landingMotion && 'character-figure--landing-motion',
        `character-figure--${size}`,
        className,
      )}
      data-character-id={characterId}
      data-expression={expression}
      data-asset-status={showImage ? 'loaded' : 'fallback'}
    >
      <div className="character-figure__frame">
        <AnimatePresence mode={landingMotion ? "sync" : "wait"} initial={false}>
          <motion.div
            key={`${characterId}-${expression}`}
            className="character-figure__stage"
            initial={reduceMotion ? false : { opacity: 0, scale: landingMotion ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: landingMotion && !reduceMotion ? [1, 0.94, 1.04, 1] : 1 }}
            exit={landingMotion ? { opacity: 0, transition: { duration: reduceMotion ? 0 : 0.26 } } : { opacity: 0, scale: 0.98 }}
            transition={{
              duration: reduceMotion ? 0 : motionDurationSec.micro,
              ...(landingMotion ? { opacity: { duration: reduceMotion ? 0 : 0.26 }, scale: { duration: reduceMotion ? 0 : 0.52, ease: [0.34, 1.56, 0.64, 1] as const } } : {}),
              ease: motionEase.out,
            }}
          >
            {showImage ? (
              <img
                src={resolvedAsset.src ?? undefined}
                alt={description}
                className="character-figure__img"
                loading={size === 'hero' ? 'eager' : 'lazy'}
                fetchPriority={size === 'hero' && landingMotion ? 'high' : undefined}
                decoding={landingMotion ? 'async' : undefined}
                width={size === 'hero' && landingMotion ? 960 : undefined}
                height={size === 'hero' && landingMotion ? 1440 : undefined}
                onError={() => setImageFailed(true)}
              />
            ) : (
              <div
                role="img"
                aria-label={description}
                className={cn(
                  'character-figure__fallback',
                  `character-figure__fallback--${metadata.accentTone}`,
                )}
              >
                <span
                  className={cn(
                    'character-figure__monogram',
                    metadata.accentTone === 'cold' &&
                      'character-figure__monogram--cold',
                  )}
                  aria-hidden="true"
                >
                  {metadata.initials}
                </span>
                {!isCompact && (
                  <>
                    <span className="character-figure__name">
                      {metadata.name}
                    </span>
                    <span
                      className={cn(
                        'character-figure__expression-pill',
                        `character-figure__expression-pill--${expression}`,
                      )}
                    >
                      <ExpressionIcon expression={expression} />
                      <span>{EXPRESSION_LABELS[expression]}</span>
                    </span>
                    {(size === 'lg' || size === 'hero') && (
                      <>
                        <span className="character-figure__role">
                          {metadata.role}
                        </span>
                        <span className="character-figure__slot-note">
                          Illustration slot ready ({expression})
                        </span>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {showExpressionBadge && showImage && (
        <span
          className={cn(
            'character-figure__badge',
            `character-figure__badge--${expression}`,
          )}
        >
          <ExpressionIcon expression={expression} />
          <span>{EXPRESSION_LABELS[expression]}</span>
        </span>
      )}

      {dialogue && (
        <p className="character-figure__dialogue font-note" role="note">
          &ldquo;{dialogue}&rdquo;
        </p>
      )}
    </div>
  );
}

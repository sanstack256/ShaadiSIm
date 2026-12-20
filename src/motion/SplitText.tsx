import type { ElementType } from 'react';
import { cn } from '../utils/cn';
import { useSplitText, type SplitMode } from './useSplitText';

export interface SplitTextProps {
  readonly text: string;
  readonly mode?: SplitMode;
  readonly as?: ElementType;
  readonly className?: string;
  readonly tokenClassName?: string;
  readonly masked?: boolean;
  readonly dataAttr?: string;
}

/**
 * Accessible text splitter for GSAP kinetic typography.
 * Screen readers and automated queries read the intact string via `.sr-only`,
 * while visual spans (`aria-hidden="true"`) animate independently.
 */
export function SplitText({
  text,
  mode = 'words',
  as: Component = 'span',
  className,
  tokenClassName,
  masked = false,
  dataAttr,
}: SplitTextProps) {
  const tokens = useSplitText(text, mode);

  return (
    <Component className={cn('split-text', className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="split-text__visual">
        {tokens.map((token) => {
          if (token.isSpace) {
            return (
              <span
                key={token.id}
                className="split-text__space"
                style={{ display: 'inline-block', width: '0.26em' }}
              >
                {'\u00A0'}
              </span>
            );
          }

          if (masked) {
            return (
              <span
                key={token.id}
                style={{
                  display: 'inline-block',
                  overflow: 'hidden',
                  verticalAlign: 'bottom',
                }}
              >
                <span
                  className={cn('split-token', tokenClassName)}
                  data-split-token={dataAttr ?? 'true'}
                  style={{ display: 'inline-block' }}
                >
                  {token.text}
                </span>
              </span>
            );
          }

          return (
            <span
              key={token.id}
              className={cn('split-token', tokenClassName)}
              data-split-token={dataAttr ?? 'true'}
              style={{ display: 'inline-block' }}
            >
              {token.text}
            </span>
          );
        })}
      </span>
    </Component>
  );
}

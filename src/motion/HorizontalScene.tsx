import type { ReactNode } from 'react';
import { cn } from '../utils/cn';

export interface HorizontalSceneProps {
  readonly id?: string;
  readonly ariaLabel: string;
  readonly isPinnedHorizontal: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

/**
 * Semantic container for scroll-driven horizontal editorial tracks on desktop
 * that gracefully fall back to vertical stacked sections on mobile & reduced motion.
 */
export function HorizontalScene({
  id,
  ariaLabel,
  isPinnedHorizontal,
  className,
  children,
}: HorizontalSceneProps) {
  return (
    <section
      id={id}
      aria-label={ariaLabel}
      data-horizontal-scene={isPinnedHorizontal ? 'pinned' : 'vertical'}
      className={cn(
        'horizontal-scene',
        isPinnedHorizontal
          ? 'horizontal-scene--pinned'
          : 'horizontal-scene--vertical',
        className,
      )}
    >
      {children}
    </section>
  );
}

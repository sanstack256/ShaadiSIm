import type { ReactNode } from 'react';
import { cn } from '../utils/cn';

export type TransitionTheme = 'night' | 'cream' | 'coral' | 'frost';

export interface SectionTransitionProps {
  readonly id?: string;
  readonly ariaLabel: string;
  readonly theme: TransitionTheme;
  readonly className?: string;
  readonly children: ReactNode;
}

/**
 * Wrapper marking intentional theme and geometric transition boundaries between Acts.
 */
export function SectionTransition({
  id,
  ariaLabel,
  theme,
  className,
  children,
}: SectionTransitionProps) {
  return (
    <section
      id={id}
      aria-label={ariaLabel}
      data-act-theme={theme}
      data-theme={theme === 'night' ? 'night' : undefined}
      className={cn('section-transition', `section-transition--${theme}`, className)}
    >
      {children}
    </section>
  );
}

import type { ElementType, ReactNode } from 'react';
import { cn } from '../utils/cn';

export interface MaskedTextProps {
  readonly children: ReactNode;
  readonly as?: ElementType;
  readonly className?: string;
  readonly innerClassName?: string;
  readonly dataMask?: string;
}

/**
 * Overflow-hidden clipping container for vertical or directional text reveals.
 * GSAP targets `[data-mask-inner]` to translate from 110% → 0% without layout shift.
 */
export function MaskedText({
  children,
  as: Component = 'div',
  className,
  innerClassName,
  dataMask,
}: MaskedTextProps) {
  return (
    <Component
      className={cn('masked-text', className)}
      style={{ overflow: 'hidden' }}
    >
      <span
        className={cn('masked-text__inner', innerClassName)}
        data-mask-inner={dataMask ?? 'true'}
        style={{ display: 'block' }}
      >
        {children}
      </span>
    </Component>
  );
}

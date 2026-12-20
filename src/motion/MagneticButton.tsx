import { useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '../utils/cn';
import { useMagnetic } from './useMagnetic';
import './MagneticButton.css';

export type MagneticButtonVariant =
  | 'coral'
  | 'cream'
  | 'frost'
  | 'ghost-dark'
  | 'ghost-light';

export interface MagneticButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  readonly children: ReactNode;
  readonly variant?: MagneticButtonVariant;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly showArrow?: boolean;
  readonly leftIcon?: ReactNode;
  readonly cursorLabel?: string;
  readonly disableMagnetic?: boolean;
}

/**
 * Expressive CTA button with restrained desktop magnetic attraction (±12px X / ±8px Y),
 * 1.035 hover scale, 0.97 press scale, +5px arrow travel, and full keyboard accessibility.
 */
export function MagneticButton({
  children,
  variant = 'coral',
  size = 'md',
  showArrow = true,
  leftIcon,
  cursorLabel,
  disableMagnetic = false,
  className,
  type = 'button',
  ...rest
}: MagneticButtonProps) {
  const wrapperRef = useRef<HTMLSpanElement | null>(null);
  const isMagnetic = useMagnetic(wrapperRef, { disabled: disableMagnetic });

  return (
    <span
      ref={wrapperRef}
      className="mag-btn-wrap"
      data-magnetic-active={isMagnetic ? 'true' : 'false'}
      style={{ display: 'inline-flex' }}
    >
      <button
        type={type}
        className={cn(
          'mag-btn',
          `mag-btn--${variant}`,
          size !== 'md' && `mag-btn--${size}`,
          className,
        )}
        data-cursor="magnetic"
        data-cursor-label={cursorLabel}
        {...rest}
      >
        <span className="mag-btn__sweep" aria-hidden="true" />
        <span className="mag-btn__inner">
          {leftIcon}
          <span>{children}</span>
          {showArrow && (
            <span className="mag-btn__arrow" aria-hidden="true">
              <ArrowRight size={17} />
            </span>
          )}
        </span>
      </button>
    </span>
  );
}

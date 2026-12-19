import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { cn } from '../utils/cn';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly loading?: boolean;
  readonly loadingLabel?: string;
  readonly leftIcon?: ReactNode;
  readonly rightIcon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel = 'Loading',
  leftIcon,
  rightIcon,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const resolvedLeftIcon =
    leftIcon ??
    (variant === 'danger' ? (
      <AlertTriangle size={16} aria-hidden="true" />
    ) : null);

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'btn',
        `btn--${variant}`,
        `btn--${size}`,
        variant === 'danger' && 'pattern-hatch-violation',
        className,
      )}
      {...rest}
    >
      <span
        className={cn(
          'btn__content',
          loading && 'btn__content--hidden',
        )}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 'inherit' }}
      >
        {resolvedLeftIcon}
        <span>{children}</span>
        {rightIcon}
      </span>

      {loading && (
        <span className="btn__spinner" aria-label={loadingLabel}>
          <Loader2
            size={18}
            className="btn__spinner-icon"
            aria-hidden="true"
          />
        </span>
      )}
    </button>
  );
}

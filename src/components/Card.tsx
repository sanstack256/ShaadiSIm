import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils/cn';
import './Card.css';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly compact?: boolean;
  readonly tone?: 'default' | 'warm' | 'cold';
}

export function Card({
  compact = false,
  tone = 'default',
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        'card',
        compact && 'card--compact',
        tone !== 'default' && `card--${tone}`,
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface PanelProps extends HTMLAttributes<HTMLElement> {
  readonly title: string;
  readonly subtitle?: string;
  readonly headerAction?: ReactNode;
  readonly as?: 'section' | 'aside' | 'div';
}

export function Panel({
  title,
  subtitle,
  headerAction,
  as: Component = 'section',
  className,
  children,
  ...rest
}: PanelProps) {
  return (
    <Component className={cn('panel', className)} {...rest}>
      <div className="panel__header">
        <div>
          <h2 className="panel__title">{title}</h2>
          {subtitle && <p className="panel__subtitle">{subtitle}</p>}
        </div>
        {headerAction}
      </div>
      <div className="panel__body">{children}</div>
    </Component>
  );
}

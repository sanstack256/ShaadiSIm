import type { ReactNode } from 'react';
import {
  Accessibility,
  CheckCircle2,
  Clock,
  Flame,
  Info,
  Snowflake,
  XCircle,
} from 'lucide-react';
import { cn } from '../utils/cn';
import './StatusChip.css';

export type StatusChipVariant =
  | 'valid'
  | 'warm'
  | 'cold'
  | 'wheelchair'
  | 'violation'
  | 'late'
  | 'info';

export interface StatusChipProps {
  readonly variant: StatusChipVariant;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly className?: string;
}

function DefaultStatusIcon({ variant }: { readonly variant: StatusChipVariant }) {
  switch (variant) {
    case 'valid':
      return <CheckCircle2 size={14} aria-hidden="true" />;
    case 'warm':
      return <Flame size={14} aria-hidden="true" />;
    case 'cold':
      return <Snowflake size={14} aria-hidden="true" />;
    case 'wheelchair':
      return <Accessibility size={14} aria-hidden="true" />;
    case 'violation':
      return <XCircle size={14} aria-hidden="true" />;
    case 'late':
      return <Clock size={14} aria-hidden="true" />;
    case 'info':
      return <Info size={14} aria-hidden="true" />;
  }
}

export function StatusChip({
  variant,
  label,
  icon,
  className,
}: StatusChipProps) {
  const styleVariant = variant === 'late' ? 'warm' : variant;
  return (
    <span
      className={cn(
        'status-chip',
        `status-chip--${styleVariant}`,
        variant === 'violation' && 'pattern-hatch-violation',
        className,
      )}
    >
      {icon ?? <DefaultStatusIcon variant={variant} />}
      <span>{label}</span>
    </span>
  );
}

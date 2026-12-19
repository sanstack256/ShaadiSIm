import { useId, useState, type ReactNode } from 'react';
import { cn } from '../utils/cn';
import './Tooltip.css';

export interface TooltipProps {
  readonly content: string;
  readonly children: ReactNode;
  readonly className?: string;
}

export function Tooltip({ content, children, className }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  return (
    <span
      className={cn('tooltip-wrapper', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      aria-describedby={open ? tooltipId : undefined}
    >
      {children}
      {open && (
        <span id={tooltipId} role="tooltip" className="tooltip-bubble">
          {content}
        </span>
      )}
    </span>
  );
}

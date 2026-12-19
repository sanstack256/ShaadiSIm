import { cn } from '../utils/cn';
import './ProgressIndicator.css';

export interface ProgressBarProps {
  readonly value: number;
  readonly max?: number;
  readonly label: string;
  readonly tone?: 'warm' | 'cold';
  readonly valueText?: string;
  readonly className?: string;
}

export function ProgressBar({
  value,
  max = 100,
  label,
  tone = 'warm',
  valueText,
  className,
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.max(0, Math.min(value, safeMax));
  const ratio = clamped / safeMax;
  const percent = Math.round(ratio * 100);

  return (
    <div className={cn('progress-bar', className)}>
      <div className="progress-bar__header">
        <span>{label}</span>
        <span className="tabular-nums">{valueText ?? `${percent}%`}</span>
      </div>
      <div
        className="progress-bar__track"
        role="progressbar"
        aria-label={label}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuetext={valueText ?? `${percent}%`}
      >
        <div
          className={cn(
            'progress-bar__fill',
            tone === 'cold' && 'progress-bar__fill--cold',
          )}
          style={{ transform: `scaleX(${ratio})` }}
        />
      </div>
    </div>
  );
}

export interface ProgressRingProps {
  readonly value: number;
  readonly max?: number;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly label: string;
  readonly caption?: string;
  readonly displayText?: string;
  readonly className?: string;
}

export function ProgressRing({
  value,
  max = 100,
  size = 112,
  strokeWidth = 10,
  label,
  caption,
  displayText,
  className,
}: ProgressRingProps) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.max(0, Math.min(value, safeMax));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / safeMax);

  return (
    <div
      className={cn('progress-ring', className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuetext={displayText ?? `${clamped} of ${safeMax}`}
    >
      <svg
        width={size}
        height={size}
        className="progress-ring__svg"
        aria-hidden="true"
      >
        <circle
          className="progress-ring__track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <circle
          className="progress-ring__indicator"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="progress-ring__value">
        <span className="tabular-nums" style={{ fontSize: size >= 110 ? '1.5rem' : '0.95rem' }}>
          {displayText ?? `${Math.round(clamped)}`}
        </span>
        {caption && <span className="progress-ring__caption">{caption}</span>}
      </div>
    </div>
  );
}

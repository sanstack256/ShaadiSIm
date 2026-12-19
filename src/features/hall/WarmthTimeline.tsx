import { Clock } from 'lucide-react';
import type { EvaluationResult, HallZone, SeatingPlan } from '../../domain/types';
import { getZoneStrengthAtHour } from '../../../shared/solver';
import { CharacterFigure } from '../../characters';
import { StatusChip } from '../../components';
import { cn } from '../../utils/cn';
import { formatWeddingHour, getDadiExpression } from './hallLogic';
import './WarmthTimeline.css';

export interface WarmthTimelineProps {
  readonly atHour: number;
  readonly onChangeHour: (hour: number) => void;
  readonly zones: readonly HallZone[];
  readonly evaluation: EvaluationResult;
  readonly plan: SeatingPlan;
  readonly dadiGuestId: string;
}

const EVENING_TICKS = [
  { hour: 19, label: '7 PM' },
  { hour: 20, label: '8 PM' },
  { hour: 21, label: '9 PM' },
  { hour: 22, label: '10 PM' },
  { hour: 23, label: '11 PM' },
] as const;

export function WarmthTimeline({
  atHour,
  onChangeHour,
  zones,
  evaluation,
  plan,
  dadiGuestId,
}: WarmthTimelineProps) {
  const dadiState = getDadiExpression(evaluation, plan, dadiGuestId);
  const doorZone = zones.find((z) => z.id === 'draught-entrance');
  const openSideZone = zones.find((z) => z.id === 'draught-open-side');
  const heaterZone = zones.find((z) => z.kind === 'heater');

  const doorPct = doorZone ? Math.round(getZoneStrengthAtHour(doorZone, atHour) * 100) : null;
  const openPct = openSideZone ? Math.round(getZoneStrengthAtHour(openSideZone, atHour) * 100) : null;
  const heaterPct = heaterZone ? Math.round(getZoneStrengthAtHour(heaterZone, atHour) * 100) : null;

  return (
    <section
      className="warmth-timeline"
      aria-label="Evening warmth timeline from 7 PM to 11 PM"
    >
      <div className="warmth-timeline__dadi">
        <CharacterFigure
          characterId="kamla-dadi"
          expression={dadiState.expression}
          size="sm"
          alt={`Kamla Dadi (${dadiState.expression}) at ${formatWeddingHour(atHour)}`}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 'var(--t-small)' }}>Warmth Timeline</strong>
            <StatusChip
              variant={
                dadiState.expression === 'worried'
                  ? 'violation'
                  : dadiState.expression === 'happy'
                    ? 'warm'
                    : 'info'
              }
              label={
                dadiState.expression === 'worried'
                  ? 'Dadi draught warning'
                  : dadiState.expression === 'happy'
                    ? 'Dadi warm'
                    : 'Dadi sheltered'
              }
            />
          </div>
          <p style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)' }}>
            {dadiState.statusText}
          </p>
        </div>
      </div>

      <div className="warmth-timeline__controls">
        <div className="warmth-timeline__header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Clock size={14} aria-hidden="true" />
            <span>Evening schedule: {formatWeddingHour(atHour)}</span>
          </span>
          <span style={{ fontSize: 'var(--t-micro)', color: 'var(--text-secondary)' }}>
            Model index (not °C):{' '}
            {heaterPct !== null ? `Heaters ${heaterPct}%` : 'Heaters n/a'} ·{' '}
            {doorPct !== null ? `Door draught ${doorPct}%` : 'Door n/a'} ·{' '}
            {openPct !== null ? `Open side ${openPct}%` : 'Open side n/a'}
          </span>
        </div>

        <input
          type="range"
          min={19}
          max={23}
          step={0.5}
          value={atHour}
          onChange={(e) => onChangeHour(Number(e.target.value))}
          className="warmth-timeline__slider"
          aria-label="Scrub evening warmth timeline between 7 PM and 11 PM"
          aria-valuetext={formatWeddingHour(atHour)}
        />

        <div className="warmth-timeline__ticks">
          {EVENING_TICKS.map((tick) => (
            <button
              key={tick.hour}
              type="button"
              className={cn(
                'warmth-timeline__tick-btn',
                Math.abs(atHour - tick.hour) < 0.25 && 'warmth-timeline__tick-btn--active',
              )}
              onClick={() => onChangeHour(tick.hour)}
            >
              {tick.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

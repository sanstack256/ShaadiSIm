import { LoaderCircle } from 'lucide-react';
import { CharacterFigure } from '../../characters';
import { Button } from '../../components';
import type { CharacterExpression } from '../../domain/types';
import type { RuleSummaryItem } from './hallLogic';

interface HallGuideProps {
  expression: CharacterExpression;
  rules: readonly RuleSummaryItem[];
  unseated: number;
  compareCount: number | null;
  working: boolean;
  apiConfigured: boolean;
  onShowRule: (rule: RuleSummaryItem) => void;
  onShowGuests: () => void;
  onAutoSeat: () => void;
  onCompare: () => void;
  onRehearse: () => void;
}

export function HallGuide({ expression, rules, unseated, compareCount, working, apiConfigured,
  onShowRule, onShowGuests, onAutoSeat, onCompare, onRehearse }: HallGuideProps) {
  const failures = rules.filter((rule) => rule.kind === 'Hard rule' && rule.id !== 'capacity' && rule.status === 'fail');
  const first = failures[0];
  let guide;
  if (first) {
    guide = { step: 2, tone: 'bad', title: `Fix ${failures.length} hard-rule problem${failures.length === 1 ? '' : 's'} first`,
      detail: 'Hard rules must all pass before the plan is safe.', action: 'Show me', run: () => onShowRule(first) };
  } else if (unseated > 0) {
    guide = { step: 1, tone: 'warn', title: `${unseated} guests still need a seat`,
      detail: 'Seat them automatically, or select a guest and choose Move.',
      action: apiConfigured ? 'Auto-seat (AWS)' : 'Open guest list', run: apiConfigured ? onAutoSeat : onShowGuests };
  } else if (compareCount !== null) {
    guide = { step: 3, tone: 'info', title: `Compare ${compareCount} repair options`,
      detail: 'Each keeps as many guests in place as possible.', action: `Compare Repair (${compareCount})`, run: onCompare };
  } else if (working) {
    guide = { step: 2, tone: 'info', title: 'Auto-seat is running…', detail: 'This takes a few seconds.' };
  } else {
    guide = { step: 4, tone: 'ok', title: 'Plan looks good. Ready to rehearse?',
      detail: 'Stress-test it against late guests, a propped-open door and more.', action: 'Open Chaos Simulator', run: onRehearse };
  }

  return <section className="hall-guide" data-tone={guide.tone} aria-label="Next step">
    <CharacterFigure characterId="meera" expression={expression} size="xs" alt="" reduceMotion />
    <div className="hall-guide__text" role="status" aria-live="polite">
      <div className="hall-guide__progress" role="img" aria-label={`Step ${guide.step} of 4`}>
        {[1, 2, 3, 4].map((step) => <span key={step} data-current={step === guide.step} />)}
      </div>
      <div className="hall-guide__message" key={guide.title}>
        <strong>{guide.title}</strong>
        <p>{guide.detail}</p>
      </div>
    </div>
    {guide.run
      ? <Button size="sm" onClick={guide.run} disabled={working && guide.run === onAutoSeat}>{guide.action}</Button>
      : <LoaderCircle aria-label="Working" className="hall-guide__spinner" size={16} />}
  </section>;
}

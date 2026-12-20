import { ArrowRight, PlayCircle, Sparkles, Zap } from 'lucide-react';
import { CharacterFigure } from '../../characters';
import { Button, StatusChip } from '../../components';
import { CharacterEntrance, MaskedLine } from './motionPrimitives';

export interface FinalCtaBandProps {
  readonly onOpenHall: () => void;
  readonly onOpenDemo: () => void;
  readonly onOpenSimulator: () => void;
}

export function FinalCtaBand({
  onOpenHall,
  onOpenDemo,
  onOpenSimulator,
}: FinalCtaBandProps) {
  return (
    <section
      className="cine-finale"
      aria-labelledby="finale-cta-heading"
    >
      <div className="container cine-finale__inner">
        <div className="cine-finale__ensemble" aria-hidden="true">
          <CharacterEntrance characterId="kamla-dadi">
            <CharacterFigure
              characterId="kamla-dadi"
              expression="happy"
              size="md"
              alt=""
            />
          </CharacterEntrance>
          <CharacterEntrance characterId="meera" delay={0.1}>
            <CharacterFigure
              characterId="meera"
              expression="happy"
              size="lg"
              alt=""
            />
          </CharacterEntrance>
          <CharacterEntrance characterId="farah" delay={0.18}>
            <CharacterFigure
              characterId="farah"
              expression="happy"
              size="md"
              alt=""
            />
          </CharacterEntrance>
        </div>

        <div className="cine-finale__copy">
          <StatusChip variant="warm" label="The Baraat Is 2 Hours Away" />

          <h2 id="finale-cta-heading" className="cine-finale__headline">
            <MaskedLine mode="inView">
              Ready? The baraat is 2 hours away.
            </MaskedLine>
          </h2>

          <p className="cine-finale__lead">
            Enter the 40-table Hall to seat 400 guests with authoritative AWS
            Step Functions Auto-seat, compare minimal-move Late RSVP repairs,
            or rehearse winter chaos with Chintu.
          </p>

          <div className="cine-finale__actions">
            <Button
              variant="primary"
              size="lg"
              leftIcon={<Sparkles size={18} aria-hidden="true" />}
              rightIcon={<ArrowRight size={17} aria-hidden="true" />}
              onClick={onOpenHall}
            >
              Open the Hall
            </Button>
            <Button
              variant="secondary"
              size="lg"
              leftIcon={<PlayCircle size={18} aria-hidden="true" />}
              onClick={onOpenDemo}
            >
              Launch Demo Mode
            </Button>
            <Button
              variant="ghost"
              size="md"
              leftIcon={<Zap size={16} aria-hidden="true" />}
              onClick={onOpenSimulator}
            >
              Chaos Simulator
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

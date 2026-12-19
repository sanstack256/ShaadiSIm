import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Flame, PlayCircle, Snowflake, Zap } from 'lucide-react';
import type { CharacterExpression } from '../domain/types';
import { CHARACTER_EXPRESSIONS, CharacterFigure, MeeraCoach } from '../characters';
import { AppNav, Button, Card, StatusChip } from '../components';
import './SimulatorPage.css';

const PLANNED_SCENARIOS = [
  {
    title: 'Entrance door propped open',
    detail: 'Doubles the cold draught cone during baraat arrival and checks elder comfort.',
    icon: <Snowflake size={16} aria-hidden="true" />,
  },
  {
    title: 'Heater trips mid-evening',
    detail: 'Drops warmth around a heater zone and recommends the smallest guest swap.',
    icon: <Flame size={16} aria-hidden="true" />,
  },
  {
    title: 'Surprise chair in wheelchair aisle',
    detail: 'Tests Farah’s clear-route invariant and surfaces ranked repair plans.',
    icon: <Zap size={16} aria-hidden="true" />,
  },
] as const;

export function SimulatorPage() {
  const navigate = useNavigate();
  const [chintuExpression, setChintuExpression] =
    useState<CharacterExpression>('neutral');

  return (
    <div className="simulator-shell" data-theme="night">
      <AppNav
        activeStage="simulator"
        rightSlot={
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<ArrowLeft size={15} aria-hidden="true" />}
            onClick={() => navigate('/hall')}
          >
            Back to Hall
          </Button>
        }
      />

      <main className="container simulator-main">
        <section className="simulator-hero">
          <div>
            <StatusChip variant="cold" label="Control Room Theme · Stage 6 Preview" />
            <h1 className="simulator-title">
              Chaos Rehearsal Simulator
            </h1>
            <p className="simulator-subtitle">
              This route hosts ShaadiSim&apos;s dark Control Room theme for
              rehearsing winter wedding disruptions. Deterministic chaos
              simulation and ranked repair recommendations will connect here in
              Stage 6 without changing the route or theme tokens.
            </p>

            <div className="simulator-actions">
              <Button
                variant="primary"
                leftIcon={<ArrowLeft size={16} aria-hidden="true" />}
                onClick={() => navigate('/hall')}
              >
                Return to the Hall
              </Button>
              <Button
                variant="secondary"
                leftIcon={<PlayCircle size={16} aria-hidden="true" />}
                onClick={() => navigate('/hall?demo=1')}
              >
                Open Demo Mode
              </Button>
            </div>
          </div>

          <Card tone="cold" className="simulator-chintu-panel">
            <CharacterFigure
              characterId="chintu"
              expression={chintuExpression}
              size="lg"
              showExpressionBadge
            />
            <div
              className="simulator-expression-bar"
              role="group"
              aria-label="Preview Chintu expressions"
            >
              {CHARACTER_EXPRESSIONS.map((expression) => (
                <Button
                  key={expression}
                  size="sm"
                  variant={chintuExpression === expression ? 'primary' : 'secondary'}
                  aria-pressed={chintuExpression === expression}
                  onClick={() => setChintuExpression(expression)}
                >
                  {expression.charAt(0).toUpperCase() + expression.slice(1)}
                </Button>
              ))}
            </div>
          </Card>
        </section>

        <section
          className="simulator-scenarios"
          aria-label="Planned rehearsal scenarios"
        >
          {PLANNED_SCENARIOS.map((scenario) => (
            <Card key={scenario.title} compact>
              <StatusChip
                variant="cold"
                label="Stage 6 scenario"
                icon={scenario.icon}
              />
              <h2 style={{ marginTop: 'var(--space-3)', fontSize: 'var(--t-h3)' }}>
                {scenario.title}
              </h2>
              <p
                style={{
                  marginTop: 'var(--space-2)',
                  fontSize: 'var(--t-small)',
                  color: 'var(--text-secondary)',
                }}
              >
                {scenario.detail}
              </p>
            </Card>
          ))}
        </section>
      </main>

      <MeeraCoach
        variant="floating"
        expression="neutral"
        message="Control Room theme verified! Chintu's rehearsal scenarios connect in Stage 6."
        menuActions={[
          { label: 'Back to the Hall', onClick: () => navigate('/hall') },
          { label: 'Open Demo Mode', onClick: () => navigate('/hall?demo=1') },
          { label: 'Back to Story', onClick: () => navigate('/') },
        ]}
      />
    </div>
  );
}

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import type { CharacterId } from '../domain/types';
import { CharacterFigure } from '../characters';
import { Button } from './Button';
import { ProgressBar } from './ProgressIndicator';
import { StatusChip } from './StatusChip';
import './StateFeedback.css';

export interface LoadingStateProps {
  readonly title?: string;
  readonly message?: string;
  readonly progress?: number;
  readonly compact?: boolean;
}

export function LoadingState({
  title = 'Gupta ji is counting plates...',
  message = 'Preparing the wedding hall workspace.',
  progress,
  compact = false,
}: LoadingStateProps) {
  return (
    <section
      className={compact ? "state-feedback state-feedback--compact" : "state-feedback"}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      {compact ? <span className="state-feedback__spinner" aria-hidden="true" /> : <>
      <CharacterFigure
        characterId="gupta-ji"
        expression="neutral"
        size="md"
        alt="Gupta ji preparing the wedding hall"
      />
      <StatusChip variant="info" label="Loading workspace" />
      </>}
      <h2 className="state-feedback__title">{title}</h2>
      <p className={compact ? "sr-only" : "state-feedback__message"}>{message}</p>
      {progress !== undefined && (
        <ProgressBar
          value={progress}
          label="Loading progress"
          tone="warm"
        />
      )}
    </section>
  );
}

export interface ErrorStateProps {
  readonly title?: string;
  readonly message: string;
  readonly characterId?: CharacterId;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly secondaryAction?: ReactNode;
}

export function ErrorState({
  title = 'Something interrupted the seating plan.',
  message,
  characterId = 'gupta-ji',
  actionLabel = 'Try again',
  onAction,
  secondaryAction,
}: ErrorStateProps) {
  return (
    <section className="state-feedback state-feedback--error" role="alert">
      <AlertCircle size={24} className="state-feedback__error-icon" aria-hidden="true" />
      <CharacterFigure
        characterId={characterId}
        expression="worried"
        size="md"
      />
      <StatusChip variant="violation" label="Action needed" />
      <h2 className="state-feedback__title">{title}</h2>
      <p className="state-feedback__message">{message}</p>
      <div className="state-feedback__actions">
        {onAction && (
          <Button
            variant="primary"
            leftIcon={<RefreshCw size={16} aria-hidden="true" />}
            onClick={onAction}
          >
            {actionLabel}
          </Button>
        )}
        {secondaryAction}
      </div>
    </section>
  );
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly errorMessage: string;
}

export class AppErrorBoundary extends Component<
  { readonly children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ShaadiSim error boundary caught an error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="container">
          <ErrorState
            title="The caterer's table tipped over."
            message={this.state.errorMessage}
            actionLabel="Reload application"
            onAction={() => window.location.reload()}
          />
        </main>
      );
    }

    return this.props.children;
  }
}

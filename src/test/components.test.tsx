import { useState } from 'react';
import { render, screen, waitForElementToBeRemoved } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  Button,
  Card,
  ErrorState,
  LoadingState,
  Modal,
  Panel,
  ProgressBar,
  ProgressRing,
  StatusChip,
  ToastProvider,
  Tooltip,
  useToast,
} from '../components';
import { MeeraCoach } from '../characters';

function ModalHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Launch Modal</Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Seating Details"
        description="Modal body description"
      >
        <p>Inside modal content</p>
      </Modal>
    </>
  );
}

function ToastHarness() {
  const { notify } = useToast();
  return (
    <Button
      onClick={() =>
        notify({
          title: 'Table updated',
          description: 'Warmth overlay enabled',
          tone: 'success',
        })
      }
    >
      Show Toast
    </Button>
  );
}

describe('Shared application components', () => {
  it('renders button variants and loading state without losing accessibility', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <div>
        <Button variant="primary" onClick={onClick}>
          Primary Action
        </Button>
        <Button variant="secondary">Secondary Action</Button>
        <Button variant="ghost">Ghost Action</Button>
        <Button variant="danger">Danger Action</Button>
        <Button loading loadingLabel="Solving plan">
          Auto-seat
        </Button>
      </div>,
    );

    await user.click(screen.getByRole('button', { name: 'Primary Action' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    const loadingBtn = screen.getByRole('button', { name: /Solving plan/i });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute('aria-busy', 'true');
  });

  it('renders status chips with accessible text labels and violation hatch pattern', () => {
    const { container } = render(
      <div>
        <StatusChip variant="warm" label="Elders stay warm" />
        <StatusChip variant="violation" label="Keep apart" />
      </div>,
    );

    expect(screen.getByText('Elders stay warm')).toBeInTheDocument();
    const violationChip = container.querySelector('.pattern-hatch-violation');
    expect(violationChip).toBeInTheDocument();
  });

  it('renders Card, Panel, ProgressBar, ProgressRing, LoadingState, and ErrorState', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <div>
        <Card>Card Content</Card>
        <Panel title="Insights Panel" subtitle="Rules overview">
          <ProgressBar value={65} label="Warmth coverage" />
          <ProgressRing value={82} label="Plan score" />
        </Panel>
        <LoadingState title="Gupta ji is counting plates..." />
        <ErrorState message="Network timeout" onAction={onRetry} />
      </div>,
    );

    expect(screen.getByText('Card Content')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Insights Panel' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Warmth coverage' })).toHaveAttribute(
      'aria-valuenow',
      '65',
    );
    expect(screen.getByRole('progressbar', { name: 'Plan score' })).toHaveAttribute(
      'aria-valuenow',
      '82',
    );
    expect(screen.getByText('Gupta ji is counting plates...')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('opens and closes Modal via button and Escape key', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);

    await user.click(screen.getByRole('button', { name: 'Launch Modal' }));
    expect(screen.getByRole('dialog', { name: 'Seating Details' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'));
  });

  it('shows Tooltip on hover and Toast via ToastProvider', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Tooltip content="Warm zone guidance">
          <Button variant="secondary">Hover target</Button>
        </Tooltip>
        <ToastHarness />
      </ToastProvider>,
    );

    await user.hover(screen.getByRole('button', { name: 'Hover target' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Warm zone guidance');

    await user.click(screen.getByRole('button', { name: 'Show Toast' }));
    expect(screen.getByText('Table updated')).toBeInTheDocument();
  });

  it('renders MeeraCoach and allows toggling help menu and muting hints', async () => {
    const user = userEvent.setup();
    const onGuideAction = vi.fn();

    render(
      <MeeraCoach
        message="Coral is warm, cyan is cold."
        menuActions={[{ label: 'Jump to Hall', onClick: onGuideAction }]}
      />,
    );

    expect(screen.getByText('Coral is warm, cyan is cold.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open Meera help menu' }));
    expect(screen.getByText("Meera's Checklist")).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mute Meera hints' }));
    await waitForElementToBeRemoved(() =>
      screen.queryByText('Coral is warm, cyan is cold.'),
    );

    await user.click(screen.getByRole('button', { name: 'Jump to Hall' }));
    expect(onGuideAction).toHaveBeenCalledTimes(1);
  });
});

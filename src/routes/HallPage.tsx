import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Cloud,
  Flame,
  Info,
  PlayCircle,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { appEnv } from '../config/env';
import { MeeraCoach } from '../characters';
import {
  AppNav,
  Button,
  Panel,
  ProgressBar,
  ProgressRing,
  StatusChip,
  Tooltip,
  useToast,
} from '../components';
import {
  HallCanvasShell,
  type HallOverlayState,
} from '../features/hall/HallCanvasShell';
import { ArchitectureModal } from '../features/landing/ArchitectureModal';
import { cn } from '../utils/cn';
import './HallPage.css';

type InsightsTab = 'rules' | 'score' | 'why';

const PLANNED_RULES = [
  { name: 'Table capacity', kind: 'Hard rule' },
  { name: 'Elders away from draught', kind: 'Hard rule' },
  { name: 'Keep-apart pairs separated', kind: 'Hard rule' },
  { name: 'Wheelchair aisle clearance', kind: 'Hard rule' },
  { name: 'Families seated together', kind: 'Soft goal' },
  { name: 'Warm tables shared fairly', kind: 'Soft goal' },
] as const;

export function HallPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();

  const isDemoMode = searchParams.get('demo') === '1';

  const [overlays, setOverlays] = useState<HallOverlayState>({
    warmth: true,
    draught: true,
    aisle: true,
  });
  const [zoom, setZoom] = useState(1);
  const [activeTab, setActiveTab] = useState<InsightsTab>('rules');
  const [architectureOpen, setArchitectureOpen] = useState(false);

  const toggleOverlay = (key: keyof HallOverlayState) => {
    setOverlays((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      notify({
        title: `${key.charAt(0).toUpperCase() + key.slice(1)} overlay ${next[key] ? 'shown' : 'hidden'}`,
        tone: 'info',
        characterId: key === 'draught' ? 'kamla-dadi' : key === 'aisle' ? 'farah' : 'meera',
      });
      return next;
    });
  };

  const toggleDemoMode = () => {
    if (isDemoMode) {
      setSearchParams({});
      notify({
        title: 'Exited Demo Mode',
        description: 'Returned to standard /hall route.',
        tone: 'info',
      });
    } else {
      setSearchParams({ demo: '1' });
      notify({
        title: 'Demo Mode active (/hall?demo=1)',
        description: 'Stage 2 will load the seeded 400-guest wedding automatically here.',
        tone: 'success',
      });
    }
  };

  return (
    <div className="hall-page">
      <AppNav
        activeStage="hall"
        rightSlot={
          <Button
            variant={isDemoMode ? 'primary' : 'secondary'}
            size="sm"
            leftIcon={<PlayCircle size={15} aria-hidden="true" />}
            onClick={toggleDemoMode}
          >
            {isDemoMode ? 'Exit Demo' : 'Demo Mode'}
          </Button>
        }
      />

      <main className="hall-workspace">
        {/* Left panel: Guest panel placeholder */}
        <Panel
          as="aside"
          title="Guests"
          subtitle="Guest list & filters (Stage 2)"
          headerAction={<Users size={18} aria-hidden="true" />}
        >
          <div className="hall-placeholder-slot">
            <StatusChip
              variant={isDemoMode ? 'warm' : 'info'}
              label={isDemoMode ? 'Demo Mode route active' : 'Awaiting guest dataset'}
            />
            <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
              {isDemoMode
                ? 'Demo Mode (/hall?demo=1) is wired and verified. Synthetic 400-guest seed loading connects in Stage 2.'
                : 'Family accordions, search, and constraint filter chips will populate this panel in Stage 2.'}
            </p>
          </div>

          <div>
            <p style={{ fontSize: 'var(--t-small)', fontWeight: 600, marginBottom: 'var(--space-2)' }}>
              Supported guest tags
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
              <StatusChip variant="warm" label="Elders" />
              <StatusChip variant="wheelchair" label="Wheelchair" />
              <StatusChip variant="violation" label="Keep apart" />
              <StatusChip variant="late" label="Late RSVP" />
            </div>
          </div>

          <div style={{ marginTop: 'auto' }}>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Cloud size={15} aria-hidden="true" />}
              onClick={() => setArchitectureOpen(true)}
            >
              Inspect API &amp; AWS Status
            </Button>
          </div>
        </Panel>

        {/* Centre: Hall canvas + bottom action dock */}
        <div className="hall-center">
          <div className="hall-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <StatusChip
                variant={isDemoMode ? 'warm' : 'valid'}
                label={isDemoMode ? 'Demo Mode (?demo=1)' : 'Hall Workspace Shell'}
              />
              <span style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
                Toggle warmth, draught, and aisle layers or zoom the 1600×1000 SVG floor plan.
              </span>
            </div>
            <Tooltip content="Backend API URL will be provided via VITE_API_BASE_URL in Stage 4.">
              <StatusChip
                variant={appEnv.isApiConfigured ? 'valid' : 'info'}
                label={appEnv.isApiConfigured ? 'API connected' : 'Local shell (API Stage 4)'}
              />
            </Tooltip>
          </div>

          <HallCanvasShell
            overlays={overlays}
            onToggleOverlay={toggleOverlay}
            zoom={zoom}
            onZoomIn={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
            onZoomOut={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}
            onZoomReset={() => setZoom(1)}
          />

          {/* Bottom action dock placeholder */}
          <section className="hall-dock" aria-label="Hall action dock">
            <div className="hall-dock__group">
              <StatusChip variant="info" label="Stage 1 Action Dock" />
              <span style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
                Auto-seat &amp; Late RSVP repair activate in Stage 3.
              </span>
            </div>

            <div className="hall-dock__group">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Info size={15} aria-hidden="true" />}
                onClick={() => setArchitectureOpen(true)}
              >
                AWS Stack
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Flame size={15} aria-hidden="true" />}
                onClick={() => navigate('/hall/sim')}
              >
                Open Simulator
              </Button>
            </div>
          </section>
        </div>

        {/* Right panel: Insights (Rules / Score / Why?) + docked Meera coach */}
        <Panel
          as="aside"
          title="Insights"
          subtitle="Rules, score & explanations"
          headerAction={<ShieldCheck size={18} aria-hidden="true" />}
        >
          <div className="hall-tabs" role="tablist" aria-label="Insights panels">
            {(['rules', 'score', 'why'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                id={`tab-${tab}`}
                aria-selected={activeTab === tab}
                aria-controls={`panel-${tab}`}
                className={cn(
                  'hall-tabs__tab',
                  activeTab === tab && 'hall-tabs__tab--active',
                )}
                onClick={() => setActiveTab(tab)}
              >
                {tab === 'rules' ? 'Rules' : tab === 'score' ? 'Score' : 'Why?'}
              </button>
            ))}
          </div>

          {activeTab === 'rules' && (
            <div role="tabpanel" id="panel-rules" aria-labelledby="tab-rules">
              <ul className="hall-rule-list">
                {PLANNED_RULES.map((rule) => (
                  <li key={rule.name} className="hall-rule-item">
                    <span>{rule.name}</span>
                    <StatusChip variant="info" label={rule.kind} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activeTab === 'score' && (
            <div
              role="tabpanel"
              id="panel-score"
              aria-labelledby="tab-score"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 'var(--space-4)',
              }}
            >
              <ProgressRing
                value={0}
                max={100}
                label="Seating quality score (awaiting Stage 3 solver)"
                displayText="--"
                caption="Stage 3"
              />
              <ProgressBar value={0} label="Warmth" valueText="Pending" tone="warm" />
              <ProgressBar value={0} label="Harmony" valueText="Pending" tone="warm" />
              <ProgressBar value={0} label="Accessibility" valueText="Pending" tone="cold" />
            </div>
          )}

          {activeTab === 'why' && (
            <div
              role="tabpanel"
              id="panel-why"
              aria-labelledby="tab-why"
              className="hall-placeholder-slot"
            >
              <StatusChip variant="info" label="Clarity Engine (Stage 2–3)" />
              <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
                Selecting any guest or table will explain in plain language why
                they were placed there—distance to heaters, draught safety,
                keep-apart pairs, and aisle clearance.
              </p>
            </div>
          )}

          <div style={{ marginTop: 'auto' }}>
            <MeeraCoach
              variant="docked"
              expression={isDemoMode ? 'happy' : 'neutral'}
              message={
                isDemoMode
                  ? 'Demo Mode route is active. Try toggling the Warmth, Draught, and Aisle layers.'
                  : 'This is the Hall layout shell. Coral marks warm zones; cyan marks cold winter draughts.'
              }
              menuActions={[
                { label: 'Back to Story', onClick: () => navigate('/') },
                {
                  label: isDemoMode ? 'Exit Demo Mode' : 'Switch to Demo Mode',
                  onClick: toggleDemoMode,
                },
                { label: 'Open Simulator', onClick: () => navigate('/hall/sim') },
                { label: 'View AWS Architecture', onClick: () => setArchitectureOpen(true) },
              ]}
            />
          </div>
        </Panel>
      </main>

      <ArchitectureModal
        open={architectureOpen}
        onClose={() => setArchitectureOpen(false)}
      />
    </div>
  );
}

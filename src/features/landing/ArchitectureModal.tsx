import { Cloud, Cpu, Database, GitBranch, Globe, Server } from 'lucide-react';
import { appEnv } from '../../config/env';
import { Button, Modal, StatusChip } from '../../components';

export interface ArchitectureModalProps {
  readonly open: boolean;
  readonly appSurface?: boolean;
  readonly onClose: () => void;
}

const AWS_RESPONSIBILITIES = [
  {
    service: 'AWS Amplify Hosting',
    stage: 'Live · Frontend CI/CD',
    role: 'HTTPS global hosting, SPA 200 rewrites, and continuous deployment from GitHub main.',
    icon: <Globe size={18} aria-hidden="true" />,
    active: true,
  },
  {
    service: 'Amazon API Gateway (HTTP API v2)',
    stage: 'Live · ap-south-1',
    role: 'Authenticated 11-route HTTP entry point with CORS, throttling, and Lambda REQUEST Authorizer.',
    icon: <Server size={18} aria-hidden="true" />,
    active: true,
  },
  {
    service: 'AWS Lambda (11 arm64 functions)',
    stage: 'Live · nodejs22.x',
    role: 'Authoritative deterministic solver, evaluator, 3-strategy Late RSVP repair, session auth, and plan persistence.',
    icon: <Cpu size={18} aria-hidden="true" />,
    active: true,
  },
  {
    service: 'AWS Step Functions (Standard)',
    stage: 'Live · 2 Workflows',
    role: 'Parallel 3-seed Auto-seat Map workflow and preview-then-commit Late RSVP orchestration.',
    icon: <GitBranch size={18} aria-hidden="true" />,
    active: true,
  },
  {
    service: 'Amazon DynamoDB (PAY_PER_REQUEST)',
    stage: 'Live · Single-Table + OCC',
    role: 'Persistent wedding layouts, guests, idempotency records, and immutable forward plan versions (v1, v2, v3…).',
    icon: <Database size={18} aria-hidden="true" />,
    active: true,
  },
] as const;

export function ArchitectureModal({ open, onClose, appSurface }: ArchitectureModalProps) {
  return (
    <Modal appSize={appSurface ? "standard" : undefined}
      open={open}
      onClose={onClose}
      title="ShaadiSim AWS Architecture"
      description="Production AWS architecture separating frontend hosting, authenticated APIs, Step Functions orchestration, and DynamoDB persistence in ap-south-1."
      footer={
        <Button variant="primary" onClick={onClose}>
          Got it
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div
          style={{
            padding: 'var(--space-3) var(--space-4)',
            borderRadius: 'var(--r-input)',
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-2)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--t-small)' }}>
              <Cloud size={16} aria-hidden="true" />
              Backend API Configuration (`VITE_API_BASE_URL`)
            </strong>
            <StatusChip
              variant={appEnv.isApiConfigured ? 'valid' : 'info'}
              label={appEnv.isApiConfigured ? 'Connected' : 'Local Solver Only (Set VITE_API_BASE_URL)'}
            />
          </div>
          <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
            {appEnv.apiBaseUrl
              ? `Connected live endpoint: ${appEnv.apiBaseUrl}`
              : 'VITE_API_BASE_URL is unset in this local environment. Local previews and the Chaos Simulator run offline; configure VITE_API_BASE_URL to invoke AWS Step Functions.'}
          </p>
        </div>

        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          {AWS_RESPONSIBILITIES.map((item) => (
            <li
              key={item.service}
              style={{
                padding: 'var(--space-3)',
                borderRadius: 'var(--r-input)',
                border: '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-page)',
                display: 'flex',
                flexDirection: 'column',
                gap: 'var(--space-1)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)', fontWeight: 600, fontSize: 'var(--t-small)' }}>
                  {item.icon}
                  {item.service}
                </span>
                <StatusChip
                  variant={item.active ? 'warm' : 'info'}
                  label={item.stage}
                />
              </div>
              <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
                {item.role}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

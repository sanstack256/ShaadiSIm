import { Cloud, Cpu, Database, GitBranch, Globe, Server } from 'lucide-react';
import { appEnv } from '../../config/env';
import { Button, Modal, StatusChip } from '../../components';

export interface ArchitectureModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

const AWS_RESPONSIBILITIES = [
  {
    service: 'AWS Amplify Hosting',
    stage: 'Stage 1 (Current)',
    role: 'Frontend hosting, HTTPS, SPA rewrites, and GitHub continuous deployment.',
    icon: <Globe size={18} aria-hidden="true" />,
    active: true,
  },
  {
    service: 'Amazon API Gateway',
    stage: 'Upcoming (Stage 4)',
    role: 'Backend HTTP entry point supplied via VITE_API_BASE_URL.',
    icon: <Server size={18} aria-hidden="true" />,
    active: false,
  },
  {
    service: 'AWS Lambda',
    stage: 'Upcoming (Stage 4)',
    role: 'Authoritative deterministic seating solver and late-RSVP repair compute.',
    icon: <Cpu size={18} aria-hidden="true" />,
    active: false,
  },
  {
    service: 'AWS Step Functions',
    stage: 'Upcoming (Stage 5)',
    role: 'Solve, validate, and minimal-move re-solve workflow orchestration.',
    icon: <GitBranch size={18} aria-hidden="true" />,
    active: false,
  },
  {
    service: 'Amazon DynamoDB',
    stage: 'Upcoming (Stage 4)',
    role: 'On-demand persistence for guests, constraints, and plan versions.',
    icon: <Database size={18} aria-hidden="true" />,
    active: false,
  },
] as const;

export function ArchitectureModal({ open, onClose }: ArchitectureModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="ShaadiSim AWS Architecture"
      description="Separated frontend and backend responsibilities across the six-stage build."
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
              label={appEnv.isApiConfigured ? 'Configured' : 'Awaiting Stage 4 API Gateway'}
            />
          </div>
          <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
            {appEnv.apiBaseUrl
              ? `Connected endpoint: ${appEnv.apiBaseUrl}`
              : 'No backend URL is configured in Stage 1. The API client boundary is ready and does not use hardcoded or fake responses.'}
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

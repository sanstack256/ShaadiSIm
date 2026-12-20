import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Cloud,
  Cpu,
  Database,
  GitBranch,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { Button, StatusChip } from '../../components';
import { motionDurationSec, motionEase } from '../../design-system';
import { cn } from '../../utils/cn';
import { MaskedLine, MotionDivider } from './motionPrimitives';

export interface PipelineShowcaseProps {
  readonly onOpenHall: () => void;
  readonly onOpenDemo: () => void;
  readonly onOpenArchitecture: () => void;
}

interface PipelineStageSpec {
  readonly id: 'rules' | 'solver' | 'repair' | 'persist';
  readonly number: string;
  readonly title: string;
  readonly badge: string;
  readonly summary: string;
  readonly detail: string;
  readonly guestPositions: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly tone: 'warm' | 'feud' | 'access' | 'late';
  }>;
  readonly showFeudTether: boolean;
  readonly showLatePath: boolean;
  readonly showVersionStamp: boolean;
}

const PIPELINE_STAGES: readonly PipelineStageSpec[] = [
  {
    id: 'rules',
    number: '01',
    title: 'Rules & Feasibility Graph',
    badge: 'validateSolverInputs · checkFeasibility',
    summary:
      'Every hard constraint — capacity, elder draught avoidance, wheelchair accessibility, and symmetric keep-apart pairs — is verified before search begins.',
    detail:
      'Distinguishes proven mathematical impossibility from heuristic search budgets so impossible requests fail honestly.',
    guestPositions: [
      { id: 'dadi', label: 'KD', x: 96, y: 80, tone: 'warm' },
      { id: 'balbir', label: 'BU', x: 96, y: 145, tone: 'feud' },
      { id: 'prakash', label: 'PU', x: 96, y: 205, tone: 'feud' },
      { id: 'farah', label: 'FA', x: 96, y: 268, tone: 'access' },
    ],
    showFeudTether: true,
    showLatePath: false,
    showVersionStamp: false,
  },
  {
    id: 'solver',
    number: '02',
    title: 'Parallel Multi-Seed Solver',
    badge: 'AWS Step Functions Map · 3 Lambda Seeds',
    summary:
      'Step Functions fans out three deterministic candidate seeds in parallel across Lambda, evaluates each independently, and ranks the best valid plan.',
    detail:
      'Hard constraints are never relaxed; Jain fairness balances warm tables across families rather than letting one group monopolize heaters.',
    guestPositions: [
      { id: 'dadi', label: 'KD', x: 256, y: 98, tone: 'warm' },
      { id: 'balbir', label: 'BU', x: 240, y: 238, tone: 'feud' },
      { id: 'prakash', label: 'PU', x: 438, y: 112, tone: 'feud' },
      { id: 'farah', label: 'FA', x: 422, y: 242, tone: 'access' },
    ],
    showFeudTether: true,
    showLatePath: false,
    showVersionStamp: false,
  },
  {
    id: 'repair',
    number: '03',
    title: 'Minimal-Move Late RSVP Repair',
    badge: 'Direct Insertion · Minimal Swap · Local Reshuffle',
    summary:
      'When late guests arrive, the repair workflow freezes unaffected tables and evaluates three genuinely distinct minimal-move strategies with transparent audit.',
    detail:
      'Planners preview any alternative non-destructively on the Hall canvas before committing a single change.',
    guestPositions: [
      { id: 'dadi', label: 'KD', x: 256, y: 98, tone: 'warm' },
      { id: 'balbir', label: 'BU', x: 240, y: 238, tone: 'feud' },
      { id: 'prakash', label: 'PU', x: 438, y: 112, tone: 'feud' },
      { id: 'farah', label: 'FA', x: 422, y: 242, tone: 'access' },
      { id: 'sharma', label: 'LS', x: 288, y: 122, tone: 'late' },
    ],
    showFeudTether: true,
    showLatePath: true,
    showVersionStamp: false,
  },
  {
    id: 'persist',
    number: '04',
    title: 'Immutable DynamoDB Versioning',
    badge: 'TransactWriteItems · OCC · Forward Restore',
    summary:
      'Each confirmed Auto-seat, Late RSVP commit, or forward restore writes a brand-new immutable version (v1, v2, v3…) protected by optimistic concurrency.',
    detail:
      'Previous versions are never overwritten; restoring v1 while v2 is active safely validates and creates immutable v3.',
    guestPositions: [
      { id: 'dadi', label: 'KD', x: 256, y: 98, tone: 'warm' },
      { id: 'balbir', label: 'BU', x: 240, y: 238, tone: 'feud' },
      { id: 'prakash', label: 'PU', x: 438, y: 112, tone: 'feud' },
      { id: 'farah', label: 'FA', x: 422, y: 242, tone: 'access' },
      { id: 'sharma', label: 'LS', x: 288, y: 122, tone: 'late' },
    ],
    showFeudTether: false,
    showLatePath: false,
    showVersionStamp: true,
  },
];

const AWS_SERVICES = [
  {
    name: 'AWS Amplify Hosting',
    role: 'HTTPS SPA hosting, 200 rewrites & continuous GitHub deployment.',
    icon: <Sparkles size={15} aria-hidden="true" />,
  },
  {
    name: 'API Gateway (HTTP API v2)',
    role: '11 authenticated routes, strict CORS & signed planner JWT auth.',
    icon: <Cloud size={15} aria-hidden="true" />,
  },
  {
    name: 'AWS Lambda (11 arm64)',
    role: 'Canonical shared/solver engine bundled across session, API & task handlers.',
    icon: <Cpu size={15} aria-hidden="true" />,
  },
  {
    name: 'AWS Step Functions',
    role: 'Standard workflows orchestrating parallel Auto-seat & preview/commit Late RSVP.',
    icon: <GitBranch size={15} aria-hidden="true" />,
  },
  {
    name: 'Amazon DynamoDB',
    role: 'On-demand single-table store with OCC, idempotency & immutable plan history.',
    icon: <Database size={15} aria-hidden="true" />,
  },
  {
    name: 'SSM & CloudWatch',
    role: 'SecureString signing-key storage and structured JSON execution telemetry.',
    icon: <ShieldCheck size={15} aria-hidden="true" />,
  },
] as const;

export function PipelineShowcase({
  onOpenHall,
  onOpenDemo,
  onOpenArchitecture,
}: PipelineShowcaseProps) {
  const [activeIdx, setActiveIdx] = useState(1);
  const prefersReduced = useReducedMotion();
  const stage = PIPELINE_STAGES[activeIdx] ?? PIPELINE_STAGES[0];
  if (!stage) return null;

  const balbirPos = stage.guestPositions.find((g) => g.id === 'balbir');
  const prakashPos = stage.guestPositions.find((g) => g.id === 'prakash');

  return (
    <section
      className="cine-pipeline"
      aria-labelledby="under-hood-heading"
    >
      <div className="container">
        <div className="cine-section-head">
          <StatusChip variant="info" label="Under the Hood · Real Intelligence & AWS" />
          <h2 id="under-hood-heading" className="cine-section-title">
            <MaskedLine mode="inView">
              Rules → Solver → Repair → Persisted Plan
            </MaskedLine>
          </h2>
          <p className="cine-section-sub">
            One deterministic TypeScript intelligence engine runs identically for
            instant local Hall previews and authoritative AWS Lambda + Step
            Functions executions in <code>ap-south-1</code>.
          </p>
        </div>

        <MotionDivider />

        <div className="cine-pipeline__grid">
          {/* Interactive stage selector */}
          <div
            className="cine-pipeline__steps"
            role="tablist"
            aria-label="Intelligence pipeline stages"
          >
            {PIPELINE_STAGES.map((item, idx) => {
              const isActive = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={cn(
                    'cine-pipeline__step',
                    isActive && 'cine-pipeline__step--active',
                  )}
                  onClick={() => setActiveIdx(idx)}
                >
                  <div className="cine-pipeline__step-top">
                    <span className="cine-pipeline__step-num">{item.number}</span>
                    <strong>{item.title}</strong>
                  </div>
                  <p className="cine-pipeline__step-summary">{item.summary}</p>
                </button>
              );
            })}
          </div>

          {/* Live animated SVG hall pipeline diagram */}
          <div className="cine-pipeline__stage">
            <div className="cine-pipeline__stage-head">
              <StatusChip variant="warm" label={stage.badge} />
              <span className="cine-pipeline__stage-idx">
                Stage {stage.number} / 04
              </span>
            </div>

            <svg
              className="cine-pipeline__svg"
              viewBox="0 0 560 340"
              role="img"
              aria-label={`Animated diagram of ${stage.title}`}
            >
              {/* Warm heater field (top-left table T1) */}
              <circle cx="270" cy="112" r="76" fill="rgba(255, 102, 109, 0.16)" />
              {/* Cold draught polygon (bottom-left corner) */}
              <polygon
                points="155,330 155,220 265,245 265,330"
                fill="rgba(28, 255, 255, 0.16)"
                stroke="#066A70"
                strokeDasharray="6 6"
                strokeWidth="1.2"
              />
              {/* Central aisle strip */}
              <rect
                x="336"
                y="34"
                width="36"
                height="282"
                rx="8"
                fill="rgba(181, 245, 244, 0.35)"
                stroke="#066A70"
                strokeDasharray="5 5"
                strokeWidth="1.2"
              />

              {/* Four representative hall tables */}
              {[
                { id: 'T1', x: 270, y: 112, tag: 'Warm', warm: true, access: false },
                { id: 'T2', x: 245, y: 245, tag: 'Draught Edge', warm: false, access: false },
                { id: 'T3', x: 440, y: 112, tag: 'East Wing', warm: false, access: false },
                { id: 'T4', x: 428, y: 245, tag: 'Accessible', warm: false, access: true },
              ].map((t) => (
                <g key={t.id}>
                  <circle
                    cx={t.x}
                    cy={t.y}
                    r="44"
                    fill="#FFFDF8"
                    stroke={t.warm ? '#FF666D' : t.access ? '#066A70' : 'rgba(43,26,28,0.22)'}
                    strokeWidth={t.warm || t.access ? 2.5 : 1.5}
                  />
                  <text
                    x={t.x}
                    y={t.y - 4}
                    textAnchor="middle"
                    fill="#2B1A1C"
                    fontSize="13"
                    fontWeight="700"
                  >
                    {t.id}
                  </text>
                  <text
                    x={t.x}
                    y={t.y + 14}
                    textAnchor="middle"
                    fill="#6B5558"
                    fontSize="10"
                  >
                    {t.tag}
                  </text>
                </g>
              ))}

              {/* Queue lane label on left */}
              <text x="96" y="42" textAnchor="middle" fill="#6B5558" fontSize="11" fontWeight="700">
                GUEST QUEUE
              </text>

              {/* Keep-apart tether line */}
              {stage.showFeudTether && balbirPos && prakashPos && (
                <motion.line
                  x1={balbirPos.x}
                  y1={balbirPos.y}
                  x2={prakashPos.x}
                  y2={prakashPos.y}
                  stroke={stage.id === 'rules' ? '#D3575B' : '#066A70'}
                  strokeWidth="2"
                  strokeDasharray="6 6"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.8 }}
                  transition={{ duration: motionDurationSec.medium }}
                />
              )}

              {/* Late arrival entry path */}
              {stage.showLatePath && (
                <motion.path
                  d="M 520 44 Q 410 38, 294 118"
                  fill="none"
                  stroke="#FF666D"
                  strokeWidth="2.5"
                  strokeDasharray="6 5"
                  initial={{ pathLength: prefersReduced ? 1 : 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: prefersReduced ? 0.01 : 0.7, ease: motionEase.out }}
                />
              )}

              {/* Animated guest nodes smoothly transitioning between positions */}
              {stage.guestPositions.map((g) => {
                const fill =
                  g.tone === 'warm'
                    ? '#FF666D'
                    : g.tone === 'access'
                      ? '#B5F5F4'
                      : g.tone === 'late'
                        ? '#FBBEBF'
                        : '#F3EBDD';
                const stroke =
                  g.tone === 'feud'
                    ? '#A8363B'
                    : g.tone === 'access'
                      ? '#066A70'
                      : '#2B1A1C';
                return (
                  <motion.g
                    key={g.id}
                    initial={false}
                    animate={{ x: g.x, y: g.y }}
                    transition={
                      prefersReduced
                        ? { duration: 0.01 }
                        : { type: 'spring', stiffness: 210, damping: 24 }
                    }
                  >
                    <circle r="18" fill={fill} stroke={stroke} strokeWidth="2" />
                    <text
                      y="4"
                      textAnchor="middle"
                      fill="#2B1A1C"
                      fontSize="11"
                      fontWeight="800"
                    >
                      {g.label}
                    </text>
                  </motion.g>
                );
              })}

              {/* Immutable version stamp */}
              {stage.showVersionStamp && (
                <motion.g
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: motionDurationSec.medium, ease: motionEase.out }}
                >
                  <rect
                    x="18"
                    y="272"
                    width="154"
                    height="46"
                    rx="12"
                    fill="#2B1A1C"
                  />
                  <text x="95" y="292" textAnchor="middle" fill="#FFFDF8" fontSize="11" fontWeight="700">
                    PLAN#v000002
                  </text>
                  <text x="95" y="308" textAnchor="middle" fill="#B5F5F4" fontSize="10">
                    OCC Verified · 0 Violations
                  </text>
                </motion.g>
              )}
            </svg>

            <p className="cine-pipeline__detail">{stage.detail}</p>

            <div className="cine-pipeline__actions">
              <Button
                variant="primary"
                size="sm"
                rightIcon={<ArrowRight size={15} aria-hidden="true" />}
                onClick={onOpenHall}
              >
                Open the Hall
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<UserPlus size={15} aria-hidden="true" />}
                onClick={onOpenDemo}
              >
                Try Demo Mode
              </Button>
            </div>
          </div>
        </div>

        {/* Truthful live AWS architecture strip */}
        <div className="aws-strip" aria-label="AWS services powering ShaadiSim">
          <div className="aws-strip__head">
            <div>
              <h3 className="aws-strip__title">
                Production AWS Architecture (<code>ap-south-1</code>)
              </h3>
              <p className="aws-strip__sub">
                Deployed via AWS SAM &amp; Amplify Hosting with least-privilege IAM,
                on-demand DynamoDB, and zero hardcoded secrets.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Cloud size={15} aria-hidden="true" />}
              onClick={onOpenArchitecture}
            >
              Inspect Full Architecture
            </Button>
          </div>

          <div className="aws-strip__grid">
            {AWS_SERVICES.map((svc) => (
              <div key={svc.name} className="aws-strip__item">
                <div className="aws-strip__item-head">
                  {svc.icon}
                  <strong>{svc.name}</strong>
                </div>
                <span>{svc.role}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

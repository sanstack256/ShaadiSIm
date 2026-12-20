import { useRef } from 'react';
import { Cloud, Cpu, Database, GitBranch, Globe, Server } from 'lucide-react';
import {
  GSAP_EASE,
  MagneticButton,
  MaskedText,
  MOTION_DURATION,
  useReducedMotion,
  useScrollScene,
} from '../../motion';

export interface Act06IntelligenceRevealProps {
  readonly onOpenArchitecture: () => void;
}

const PIPELINE_NODES = [
  { id: 'guests', label: 'GUESTS', detail: '400 profiles, needs & family links' },
  { id: 'rules', label: 'RULES', detail: 'Capacity, warmth, aisle & keep-apart' },
  { id: 'solver', label: 'SOLVER', detail: 'Deterministic 3-seed Step Functions map' },
  { id: 'repair', label: 'REPAIR', detail: '3-strategy minimal-move late RSVP diff' },
  { id: 'plan', label: 'PLAN', detail: 'Immutable DynamoDB version with OCC' },
] as const;

const AWS_SERVICES = [
  { name: 'AWS Amplify', role: 'HTTPS Hosting + GitHub CI/CD', icon: Globe },
  { name: 'Amazon API Gateway', role: '11 Authenticated HTTP v2 Routes', icon: Server },
  { name: 'AWS Lambda', role: '11 arm64 TypeScript Functions', icon: Cpu },
  { name: 'AWS Step Functions', role: 'Auto-Seat & Late RSVP Workflows', icon: GitBranch },
  { name: 'Amazon DynamoDB', role: 'Single-Table + Plan Versioning', icon: Database },
] as const;

/**
 * ACT 06 — THE INTELLIGENCE REVEAL
 * Masked editorial headline ("NOT JUST SEATING. CONSTRAINT INTELLIGENCE.") paired with
 * a 3.6-second sequential animated SVG pipeline (GUESTS → RULES → SOLVER → REPAIR → PLAN)
 * using stroke-dasharray/stroke-dashoffset and a travelling geometric indicator.
 */
export function Act06IntelligenceReveal({
  onOpenArchitecture,
}: Act06IntelligenceRevealProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();

  useScrollScene(
    sectionRef,
    ({ gsap: g, scope }) => {
      if (reducedMotion) return;

      const headLines = scope.querySelectorAll('[data-mask-inner="intel-head"]');
      const segments = scope.querySelectorAll<SVGLineElement>('[data-pipe-seg]');
      const nodes = scope.querySelectorAll('[data-pipe-node]');
      const runner = scope.querySelector<SVGCircleElement>('[data-pipe-runner]');
      const awsRows = scope.querySelectorAll('[data-aws-row]');

      // Prepare SVG line dash offsets
      segments.forEach((seg) => {
        const len = 180;
        g.set(seg, { strokeDasharray: len, strokeDashoffset: len });
      });

      const tl = g.timeline({
        scrollTrigger: {
          trigger: scope,
          start: 'top 72%',
          once: true,
        },
      });

      // Masked headline reveal
      tl.fromTo(
        headLines,
        { yPercent: 112 },
        {
          yPercent: 0,
          duration: MOTION_DURATION.headlineReveal,
          stagger: 0.14,
          ease: GSAP_EASE.oversizedType,
        },
        0,
      );

      // Sequential 3.4s pipeline choreography: GUESTS → RULES → SOLVER → REPAIR → PLAN
      const nodeXs = [70, 270, 470, 670, 870];

      nodes.forEach((node, idx) => {
        const t = 0.45 + idx * 0.62;
        tl.fromTo(
          node,
          { y: 22, opacity: 0.18 },
          { y: 0, opacity: 1, duration: 0.45, ease: GSAP_EASE.strongEntrance },
          t,
        );

        const seg = segments[idx];
        const nextX = nodeXs[idx + 1];
        if (seg && nextX !== undefined) {
          tl.to(
            seg,
            {
              strokeDashoffset: 0,
              duration: 0.48,
              ease: GSAP_EASE.smoothTransition,
            },
            t + 0.14,
          );
          if (runner) {
            tl.to(
              runner,
              {
                attr: { cx: nextX },
                duration: 0.48,
                ease: GSAP_EASE.smoothTransition,
              },
              t + 0.14,
            );
          }
        }
      });

      if (awsRows.length > 0) {
        g.fromTo(
          awsRows,
          { y: 18, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            stagger: 0.07,
            duration: 0.45,
            ease: GSAP_EASE.standardEntrance,
            scrollTrigger: {
              trigger: scope.querySelector('.act-intel__aws-band') ?? scope,
              start: 'top 90%',
              once: true,
            },
          },
        );
      }
    },
    [reducedMotion],
  );

  return (
    <section
      id="act-intelligence"
      ref={sectionRef}
      className="act-intel"
      data-act="06"
      data-act-theme="cream"
      aria-label="Constraint intelligence pipeline and live AWS architecture"
    >
      <div className="container act-intel__inner">
        <div className="act-intel__top">
          <span className="act-eyebrow">
            <span className="act-eyebrow__dot" aria-hidden="true" />
            ACT 06 · DETERMINISTIC ENGINE · AP-SOUTH-1
          </span>

          <h2 className="act-intel__headline">
            <MaskedText dataMask="intel-head">NOT JUST SEATING.</MaskedText>
            <MaskedText dataMask="intel-head">
              <span className="act-intel__accent">CONSTRAINT INTELLIGENCE.</span>
            </MaskedText>
          </h2>
        </div>

        {/* Sequential SVG pipeline: GUESTS → RULES → SOLVER → REPAIR → PLAN */}
        <div
          className="act-intel__pipeline"
          role="region"
          aria-label="Constraint solving pipeline: Guests to Rules to Solver to Repair to Plan"
        >
          <svg
            className="act-intel__svg"
            viewBox="0 0 940 90"
            preserveAspectRatio="xMidYMid meet"
            fill="none"
            aria-hidden="true"
          >
            {/* Base hairline guide */}
            <line
              x1="70"
              y1="45"
              x2="870"
              y2="45"
              stroke="rgba(43, 26, 28, 0.14)"
              strokeWidth="2"
            />
            {/* Animated drawing connection segments */}
            {[70, 270, 470, 670].map((x1, idx) => (
              <line
                key={x1}
                data-pipe-seg={idx}
                x1={x1}
                y1="45"
                x2={x1 + 200}
                y2="45"
                stroke="#FF666D"
                strokeWidth="3"
              />
            ))}
            {/* Stage anchor markers */}
            {[70, 270, 470, 670, 870].map((cx) => (
              <circle
                key={`dot-${cx}`}
                cx={cx}
                cy="45"
                r="8"
                fill="#FBF7EF"
                stroke="#2B1A1C"
                strokeWidth="2.5"
              />
            ))}
            {/* Travelling geometric indicator */}
            <circle
              data-pipe-runner=""
              cx="70"
              cy="45"
              r="12"
              fill="rgba(255, 102, 109, 0.25)"
              stroke="#FF666D"
              strokeWidth="2.5"
            />
          </svg>

          <ol className="act-intel__nodes">
            {PIPELINE_NODES.map((node, idx) => (
              <li
                key={node.id}
                className="act-intel__node"
                data-pipe-node={idx}
                data-cursor-label="VIEW"
              >
                <span className="act-intel__node-step tabular-nums">0{idx + 1}</span>
                <strong className="act-intel__node-label">{node.label}</strong>
                <span className="act-intel__node-detail">{node.detail}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* Truthful AWS service strip (zero fabricated metrics) */}
        <div
          className="act-intel__aws-band"
          aria-label="AWS services powering ShaadiSim"
        >
          <div className="act-intel__aws-head">
            <p className="act-intel__aws-title">
              Shared TypeScript solver in the browser for instant previews — authoritative cloud
              execution on AWS in <code>ap-south-1</code>.
            </p>
            <MagneticButton
              variant="ghost-light"
              size="sm"
              showArrow={false}
              leftIcon={<Cloud size={16} aria-hidden="true" />}
              onClick={onOpenArchitecture}
            >
              Inspect AWS Architecture
            </MagneticButton>
          </div>

          <ul className="act-intel__aws-list">
            {AWS_SERVICES.map(({ name, role, icon: Icon }) => (
              <li key={name} className="act-intel__aws-item" data-aws-row="">
                <Icon size={16} aria-hidden="true" className="act-intel__aws-icon" />
                <span className="act-intel__aws-name">{name}</span>
                <span className="act-intel__aws-role">{role}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

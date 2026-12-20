import { useRef, type ComponentProps, type ReactNode } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { motionEase } from '../../design-system';
import { StatusChip } from '../../components';
import { Reveal, TiltCard, usePrefersReducedMotion } from './motion';

export function StoryChip(props: ComponentProps<typeof StatusChip>) {
  const reduce = usePrefersReducedMotion();
  return <motion.div className="story-chip-flip" key={props.label} initial={reduce ? false : { rotateX: -90 }}
    animate={{ rotateX: 0 }} transition={{ duration: reduce ? 0 : 0.42, ease: motionEase.expo }}><StatusChip {...props} /></motion.div>;
}

export function StoryCopy({ index, children }: { index: number; children: ReactNode[] }) {
  const target = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({ target, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [60, -60]);
  return <div className="story-beat__copy" ref={target}>
    <motion.span className="story-beat__index" style={{ y: reduce ? 0 : y }} aria-hidden="true">{String(index).padStart(2, '0')}</motion.span>
    {children.map((child, i) => <Reveal key={i} amount={0.35} delay={i * 0.11} y={i === 2 ? 24 : 40} duration={i === 2 ? 0.7 : 0.9}>{child}</Reveal>)}
  </div>;
}

export function StoryScene({ className, children, theme }: { className: string; children: ReactNode; theme?: 'night' }) {
  const target = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.95', 'start 0.45'] });
  const clipPath = useTransform(scrollYProgress, [0, 1], ['inset(14% 8% 14% 8% round 32px)', 'inset(0% 0% 0% 0% round 24px)']);
  const scale = useTransform(scrollYProgress, [0, 1], [1.15, 1]);
  return <motion.div ref={target} className="story-scene-mask" style={{ clipPath: reduce ? undefined : clipPath }} data-theme={theme}>
    <TiltCard className={className} cursor="Play">
      <motion.div className="story-scene-content" style={{ scale: reduce ? 1 : scale }}>{children}</motion.div>
    </TiltCard>
  </motion.div>;
}

export function Night({ children }: { children: ReactNode }) {
  const target = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.9', 'start 0.2'] });
  const clipPath = useTransform(scrollYProgress, [0, 1], ['circle(0% at 50% 40%)', 'circle(140% at 50% 40%)'], {
    ease: (t) => t * t * (3 - 2 * t),
  });
  return <div ref={target} className="story-night" data-theme="night">
    <motion.div className="story-night-bg" style={{ clipPath: reduce ? undefined : clipPath }} aria-hidden="true"><div /></motion.div>
    <div className="container">{children}</div>
  </div>;
}

export function StoryParticles({ kind, count, parallax = false }: { kind: 'embers' | 'snow' | 'alerts' | 'marigolds'; count: number; parallax?: boolean }) {
  const target = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({ target, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [-60, 60]);
  return <motion.div ref={target} style={{ y: parallax && !reduce ? y : 0 }} aria-hidden="true" className={`story-particles story-particles--${kind}`}>
    {Array.from({ length: count }, (_, i) => {
      const x = (i * 37.13 + 7) % 100;
      const y = (i * 23.71 + 4) % 100;
      const duration = kind === 'marigolds' ? 8 + x * 0.06 : kind === 'alerts' ? 0.8 + x * 0.012 : 3 + x * 0.02;
      return <i key={i} style={{ '--px': `${x}%`, '--py': `${y}%`, '--pd': `${duration}s`,
        '--delay': `-${duration * y / 100}s`, '--particle': `${kind === 'marigolds' ? 10 + y * 0.26 : 3 + y * 0.03}px` } as React.CSSProperties} />;
    })}
  </motion.div>;
}

export function AwsGrid({ services }: { services: readonly { name: string; role: string }[] }) {
  const target = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.8', 'start 0.3'] });
  return <div className="aws-strip__grid" ref={target}>
    <svg viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true">
      <motion.path className="aws-line-desktop" d="M50 50H250V150H50" initial={false} pathLength={reduce ? 1 : scrollYProgress} />
      <motion.path className="aws-line-tablet" d="M75 33H225V100H75V167H225" initial={false} pathLength={reduce ? 1 : scrollYProgress} />
      <motion.path className="aws-line-mobile" d="M150 16V184" initial={false} pathLength={reduce ? 1 : scrollYProgress} />
    </svg>
    {services.map((service, i) => <AwsItem key={service.name} service={service} index={i} progress={scrollYProgress} reduce={reduce} />)}
  </div>;
}

function AwsItem({ service, index, progress, reduce }: {
  service: { name: string; role: string }; index: number; progress: ReturnType<typeof useScroll>['scrollYProgress']; reduce: boolean;
}) {
  const opacity = useTransform(progress, [index / 6, (index + 1) / 6], [0, 1]);
  return <div className="aws-strip__item">
    <motion.i style={{ opacity: reduce ? 1 : opacity }} aria-hidden="true" />
    <strong>{service.name}</strong><span>{service.role}</span>
  </div>;
}

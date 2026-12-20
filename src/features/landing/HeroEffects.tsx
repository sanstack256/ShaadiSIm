import { useEffect, useRef, useState, type RefObject, type ReactNode } from 'react';
import { motion, useSpring, useTransform, type MotionValue } from 'framer-motion';
import { Accessibility, Flame, ShieldCheck } from 'lucide-react';
import { useIsFinePointer, usePrefersReducedMotion } from './motion';
import { springParallax } from './motion/presets';

export function HeroStage({ hero, figure, speech }: {
  hero: RefObject<HTMLElement | null>; figure: ReactNode; speech: ReactNode;
}) {
  const fine = useIsFinePointer();
  const reduce = usePrefersReducedMotion();
  const x = useSpring(0, springParallax);
  const y = useSpring(0, springParallax);
  const gx = useTransform(x, [-1, 1], [-28, 28]), gy = useTransform(y, [-1, 1], [-28, 28]);
  const rx = useTransform(x, [-1, 1], [-16, 16]), ry = useTransform(y, [-1, 1], [-16, 16]);
  const fx = useTransform(x, [-1, 1], [-10, 10]), fy = useTransform(y, [-1, 1], [-10, 10]);
  const rotateY = useTransform(x, [-1, 1], [-5, 5]), rotateX = useTransform(y, [-1, 1], [3, -3]);
  const sx = useTransform(x, [-1, 1], [-20, 20]), sy = useTransform(y, [-1, 1], [-20, 20]);
  useEffect(() => {
    const node = hero.current;
    if (!node || !fine || reduce) return;
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const rect = node.getBoundingClientRect();
      x.set(2 * (event.clientX - rect.left) / rect.width - 1);
      y.set(2 * (event.clientY - rect.top) / rect.height - 1);
    };
    const reset = () => { x.set(0); y.set(0); };
    node.addEventListener('pointermove', move, { passive: true });
    node.addEventListener('pointerleave', reset);
    return () => { reset(); node.removeEventListener('pointermove', move); node.removeEventListener('pointerleave', reset); };
  }, [hero, fine, reduce, x, y]);
  return <div className="landing-hero__stage" data-cursor="view">
    <motion.div className="landing-hero__glow" style={{ x: gx, y: gy }} aria-hidden="true"><span /></motion.div>
    <motion.div className="landing-hero__ring" style={{ x: rx, y: ry }} aria-hidden="true"><span /></motion.div>
    <div className="landing-orbit" aria-hidden="true">
      {[Flame, Accessibility, ShieldCheck].map((Icon, i) => <span key={i} style={{ '--orbit-angle': `${i * 120}deg` } as React.CSSProperties}><i><Icon size={18} /></i></span>)}
    </div>
    <motion.div className="landing-hero__figure-layer" style={{ x: fx, y: fy, rotateX, rotateY, transformPerspective: 900 }}>{figure}</motion.div>
    <motion.div className="landing-hero__speech-layer" style={{ x: sx, y: sy }}>{speech}</motion.div>
  </div>;
}

export function Typewriter({ text }: { text: string }) {
  const reduce = usePrefersReducedMotion();
  const rendered = useRef('');
  const [shown, setShown] = useState('');
  useEffect(() => {
    if (reduce || typeof IntersectionObserver === 'undefined') return;
    let timeout = 0;
    const tick = () => {
      const before = rendered.current;
      if (before === text) return;
      const typing = text.startsWith(before);
      rendered.current = typing ? text.slice(0, before.length + 1) : before.slice(0, -1);
      setShown(rendered.current);
      timeout = window.setTimeout(tick, typing ? 28 : 12);
    };
    timeout = window.setTimeout(tick, text.startsWith(rendered.current) ? 28 : 12);
    return () => clearTimeout(timeout);
  }, [text, reduce]);
  return reduce || typeof IntersectionObserver === 'undefined' ? <>{text}</> : <>
    <span className="sr-only">{text}</span><span aria-hidden="true">{shown}<span className="landing-caret">|</span></span>
  </>;
}

export function Backdrop({ progress }: { progress: MotionValue<number> }) {
  const reduce = usePrefersReducedMotion();
  const a = useTransform(progress, [0, 1], [0, -200]);
  const b = useTransform(progress, [0, 1], [0, -120]);
  const c = useTransform(progress, [0, 1], [0, -280]);
  return <div className="landing-blobs" aria-hidden="true">
    {[a, b, c].map((y, i) => <motion.div key={i} className={`landing-blob landing-blob--${i}`} style={{ y: reduce ? 0 : y }}><span /></motion.div>)}
  </div>;
}

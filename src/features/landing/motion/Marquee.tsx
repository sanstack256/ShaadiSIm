import { useEffect, useRef } from 'react';
import { motion, useSpring, type MotionValue } from 'framer-motion';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

const phrases = ['Elders stay warm', 'Clear wheelchair aisles', 'Keep feuding uncles apart', 'Minimal-move late RSVPs'];

export function Marquee({ scrollY }: { scrollY: MotionValue<number> }) {
  const reduce = usePrefersReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const skewX = useSpring(0, { stiffness: 150, damping: 20 });

  useEffect(() => {
    const element = root.current;
    if (!element || reduce || typeof IntersectionObserver === 'undefined') return;
    let offset = 0;
    let width = 0;
    let direction = 1;
    let speed = 60;
    let previous = 0;
    let hoverAt = 0;
    let hovered = false;
    let visible = false;
    let frame = 0;
    const checkSize = () => { width = group.current?.offsetWidth ?? 0; };
    const tick = (now: number) => {
      const dt = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
      previous = now;
      const velocity = scrollY.getVelocity();
      if (Math.abs(velocity) > 1) direction = Math.sign(velocity);
      const blend = Math.min(1, (now - hoverAt) / 400);
      const multiplier = hovered ? 1 - blend : blend;
      speed = 60 * (1 + Math.min(Math.abs(velocity) / 400, 4)) * multiplier;
      skewX.set(Math.max(-8, Math.min(8, velocity / 220)));
      if (width) offset = ((offset + speed * direction * dt) % width + width) % width;
      if (track.current) track.current.style.transform = `translate3d(${-offset}px,0,0)`;
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      previous = 0;
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const enter = () => { hovered = true; hoverAt = performance.now(); };
    const leave = () => { hovered = false; hoverAt = performance.now(); };
    const observer = new IntersectionObserver(([entry]) => { visible = entry?.isIntersecting ?? false; sync(); });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(checkSize);
    observer.observe(element);
    if (group.current) resize?.observe(group.current);
    checkSize();
    element.addEventListener('pointerenter', enter);
    element.addEventListener('pointerleave', leave);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect(); resize?.disconnect(); cancelAnimationFrame(frame);
      element.removeEventListener('pointerenter', enter); element.removeEventListener('pointerleave', leave);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [reduce, scrollY, skewX]);

  return <div ref={root} className="landing-marquee">
    <span className="sr-only">{phrases.join('. ')}.</span>
    <motion.div aria-hidden="true" style={{ skewX }}>
      <div className="landing-marquee-track" ref={track}>
        {Array.from({ length: reduce ? 1 : 2 }, (_, i) => <div key={i} ref={i === 0 ? group : undefined} className="landing-marquee-group">
          {phrases.map((phrase) => <span key={phrase}>{phrase}<b>✷</b></span>)}
        </div>)}
      </div>
    </motion.div>
  </div>;
}

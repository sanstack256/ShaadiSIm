import { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import { easeOutExpo } from './presets';

export function CountUp({ value }: { value: number }) {
  const reduce = usePrefersReducedMotion();
  const counter = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = counter.current;
    if (!node || reduce || typeof IntersectionObserver === 'undefined') return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (time: number) => {
        const progress = Math.min(1, (time - start) / 1600);
        node.textContent = String(Math.round(value * easeOutExpo(progress)));
        if (progress < 1) frame = requestAnimationFrame(tick);
        else if (!value) node.classList.add('landing-count-shake');
      };
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    observer.observe(node);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [reduce, value]);
  return <><span className="sr-only">{value}</span><span aria-hidden="true" ref={counter}>{value}</span></>;
}

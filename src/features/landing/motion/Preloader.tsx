import { useEffect, useRef, useState } from 'react';
import { easeOutExpo } from './presets';
import { INTRO_KEY } from './useShowIntro';

export function Preloader({ show }: { show: boolean }) {
  const [done, setDone] = useState(false);
  const counter = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!show || done) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 1100);
      if (counter.current) counter.current.textContent = String(Math.round(400 * easeOutExpo(progress)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const timer = window.setTimeout(() => {
      try { sessionStorage.setItem(INTRO_KEY, '1'); } catch { /* Storage is optional. */ }
      setDone(true);
    }, 1600);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [show, done]);
  if (!show || done) return null;
  return <div className="landing-intro" aria-hidden="true">
    <span ref={counter}>0</span>
    <small>Guests seated</small>
    <svg viewBox="0 0 1000 80" preserveAspectRatio="none"><ellipse cx="500" cy="0" rx="620" ry="80" /></svg>
  </div>;
}

import { useEffect, useRef, type RefObject } from 'react';
import type { MotionValue } from 'framer-motion';
import { createBurst, drawBurst, type Burst } from './Confetti';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

export function Snowfall({ scrollY, celebration, coach }: {
  scrollY: MotionValue<number>; celebration: boolean; coach: RefObject<HTMLDivElement | null>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const launch = useRef<() => void>(() => undefined);
  const reduce = usePrefersReducedMotion();
  useEffect(() => {
    const node = canvas.current;
    const hero = node?.parentElement;
    if (!node || !hero || reduce || typeof IntersectionObserver === 'undefined'
      || typeof ResizeObserver === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return;
    const context = node.getContext('2d');
    if (!context) return;
    let width = 0;
    let height = 0;
    let frame = 0;
    let timer = 0;
    let last = 0;
    let visible = false;
    let mx = -1000;
    let my = -1000;
    let elapsed = 0;
    let burst: Burst | null = null;
    let burstTime = 0;
    let flakes: { x: number; y: number; phase: number; size: number }[] = [];
    const resize = () => {
      width = burst ? window.innerWidth : hero.clientWidth;
      height = burst ? window.innerHeight : hero.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      node.width = width * dpr;
      node.height = height * dpr;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!burst) flakes = Array.from({ length: width >= 1024 ? 90 : width >= 768 ? 56 : 36 }, () => ({
        x: Math.random() * width, y: Math.random() * height, phase: Math.random() * 6.28, size: Math.random(),
      }));
    };
    const tick = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      elapsed += dt;
      context.clearRect(0, 0, width, height);
      if (burst) {
        burstTime += dt;
        if (burstTime >= 2.2) {
          burst = null;
          node.classList.remove('landing-snow--burst');
          resize();
          if (!visible) return;
        } else drawBurst(context, burst, burstTime);
      } else {
        const wind = 6 + (mx < 0 ? 0 : (mx - width / 2) / width * 40);
        const speed = 1 + Math.min(Math.abs(scrollY.getVelocity()) / 1500, 2.5);
        flakes.forEach((flake, index) => {
          const sway = Math.sin(elapsed * 0.8 + flake.phase) * 14;
          const dx = flake.x + sway - mx;
          const dy = flake.y - my;
          const distance = Math.hypot(dx, dy);
          const repel = distance > 0 && distance < 90 ? (1 - distance / 90) * 60 / distance : 0;
          flake.x = (flake.x + (wind + dx * repel) * dt + width) % width;
          flake.y += ((18 + flake.size * 42) * speed + dy * repel) * dt;
          if (flake.y > height + 4) flake.y = -4;
          context.fillStyle = index % 6 ? `rgba(181,245,244,${0.45 + flake.size * 0.5})` : 'rgba(251,190,191,0.8)';
          context.beginPath();
          context.arc(flake.x + sway, flake.y, 1 + flake.size * 2.5, 0, Math.PI * 2);
          context.fill();
        });
      }
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (!document.hidden && (visible || burst)) frame = requestAnimationFrame(tick);
    };
    launch.current = () => {
      const origin = coach.current?.querySelector('.meera-coach__avatar-btn')?.getBoundingClientRect();
      burst = createBurst(origin ? origin.left + origin.width / 2 : window.innerWidth / 2, origin ? origin.top : window.innerHeight * 0.85);
      burstTime = 0;
      node.classList.add('landing-snow--burst');
      resize();
      sync();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const rect = hero.getBoundingClientRect();
      mx = event.clientX - rect.left; my = event.clientY - rect.top;
    };
    const leave = () => { mx = -1000; my = -1000; };
    const observer = new IntersectionObserver(([entry]) => { visible = entry?.isIntersecting ?? false; sync(); });
    const resizer = new ResizeObserver(() => { clearTimeout(timer); timer = window.setTimeout(resize, 150); });
    observer.observe(hero);
    resizer.observe(hero);
    resize();
    hero.addEventListener('pointermove', move);
    hero.addEventListener('pointerleave', leave);
    document.addEventListener('visibilitychange', sync);
    return () => {
      launch.current = () => undefined;
      observer.disconnect(); resizer.disconnect(); cancelAnimationFrame(frame); clearTimeout(timer);
      hero.removeEventListener('pointermove', move);
      hero.removeEventListener('pointerleave', leave);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [reduce, scrollY, coach]);
  const previous = useRef(false);
  useEffect(() => {
    if (celebration && !previous.current && !reduce) launch.current();
    previous.current = celebration;
  }, [celebration, reduce]);
  return reduce ? null : <canvas ref={canvas} className="landing-snow" aria-hidden="true" />;
}

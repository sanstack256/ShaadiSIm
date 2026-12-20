import { useEffect, type RefObject } from 'react';
import { useIsFinePointer, usePrefersReducedMotion } from './motion';

export function useHeadlineProximity(hero: RefObject<HTMLElement | null>) {
  const fine = useIsFinePointer();
  const reduce = usePrefersReducedMotion();
  useEffect(() => {
    const node = hero.current;
    if (!node || !fine || reduce) return;
    const letters = Array.from(node.querySelectorAll<HTMLElement>('.landing-letter'));
    let centers: { x: number; y: number }[] = [];
    const measure = () => {
      const rect = node.getBoundingClientRect();
      centers = letters.map((letter) => {
        const box = letter.getBoundingClientRect();
        return { x: box.left + box.width / 2 - rect.left, y: box.top + box.height / 2 - rect.top };
      });
    };
    let frame = 0;
    let active = true;
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = node.getBoundingClientRect();
        letters.forEach((letter, index) => {
          const center = centers[index];
          if (!center) return;
          const delta = Math.max(0, 1 - Math.hypot(event.clientX - rect.left - center.x, event.clientY - rect.top - center.y) / 160);
          letter.style.setProperty('--letter-lift', `${-6 * delta}px`);
          letter.style.setProperty('--letter-weight', String(700 + 100 * delta));
        });
      });
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      letters.forEach((letter) => {
        letter.style.removeProperty('--letter-lift');
        letter.style.removeProperty('--letter-weight');
      });
    };
    measure();
    void document.fonts?.ready.then(() => { if (active) measure(); });
    node.addEventListener('pointerenter', measure);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerleave', reset);
    window.addEventListener('resize', measure);
    return () => {
      active = false;
      reset();
      node.removeEventListener('pointerenter', measure);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerleave', reset);
      window.removeEventListener('resize', measure);
    };
  }, [hero, fine, reduce]);
}


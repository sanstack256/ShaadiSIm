import { useEffect, useRef } from 'react';
import { motion, useMotionValue, useSpring, type MotionValue } from 'framer-motion';
import { springCursorDot, springCursorRing } from './presets';
import { useIsFinePointer } from './useIsFinePointer';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

export function CustomCursor({ scrollY }: { scrollY: MotionValue<number> }) {
  const fine = useIsFinePointer();
  const reduce = usePrefersReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const pointerX = useMotionValue(-100);
  const pointerY = useMotionValue(-100);
  const dotX = useSpring(pointerX, springCursorDot);
  const dotY = useSpring(pointerY, springCursorDot);
  const ringX = useSpring(pointerX, springCursorRing);
  const ringY = useSpring(pointerY, springCursorRing);

  useEffect(() => {
    const node = root.current;
    if (!node || !fine || reduce) return;
    const hide = () => { node.dataset.visible = 'false'; };
    const updateTarget = (target: Element | null) => {
      if (!target?.closest('.landing') || target.closest('.modal-backdrop')) return hide();
      const view = target.closest<HTMLElement>('[data-cursor="view"]');
      node.dataset.mode = target.closest('input, textarea, [contenteditable=true]') ? 'input'
        : view ? 'view' : target.closest('button, a, [role=button]') ? 'action' : 'default';
      node.dataset.light = String(Boolean(target.closest('[data-theme="night"], [data-cursor-tone="light"]')));
      if (label.current) label.current.textContent = view?.dataset.cursorLabel ?? 'Hover';
      node.dataset.visible = 'true';
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !(event.target instanceof Element)) return hide();
      pointerX.set(event.clientX);
      pointerY.set(event.clientY);
      updateTarget(event.target);
    };
    const unsubscribeScroll = scrollY.on('change', () => {
      if (node.dataset.visible === 'true') {
        updateTarget(document.elementFromPoint?.(pointerX.get(), pointerY.get()) ?? null);
      }
    });
    const down = () => { node.dataset.down = 'true'; };
    const up = () => { node.dataset.down = 'false'; };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', hide);
    document.documentElement.addEventListener('pointerleave', hide);
    return () => {
      unsubscribeScroll();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', hide);
      document.documentElement.removeEventListener('pointerleave', hide);
    };
  }, [fine, reduce, pointerX, pointerY, scrollY]);

  if (!fine || reduce) return null;
  return <div ref={root} className="landing-cursor" data-testid="custom-cursor" aria-hidden="true">
    <motion.div style={{ x: dotX, y: dotY }}><span className="landing-cursor-dot" /></motion.div>
    <motion.div style={{ x: ringX, y: ringY }}><span className="landing-cursor-ring"><span ref={label} /></span></motion.div>
  </div>;
}

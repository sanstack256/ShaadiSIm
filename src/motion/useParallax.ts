import type { RefObject } from 'react';
import { GSAP_EASE } from './easing';
import { getResponsiveDistances } from './motionConfig';
import { useIsDesktopMotion, useReducedMotion } from './useReducedMotion';
import { useScrollScene } from './useScrollScene';

export interface UseParallaxOptions {
  /** 'background' caps at 35px desktop; 'foreground' caps at 90px desktop */
  readonly layer?: 'background' | 'foreground';
  /** Optional custom displacement override (clamped to spec max) */
  readonly distance?: number;
  /** Direction multiplier: 1 moves down on scroll, -1 moves up */
  readonly direction?: 1 | -1;
}

/**
 * Scroll-linked vertical parallax using GSAP ScrollTrigger.
 * Disabled automatically under `prefers-reduced-motion`.
 */
export function useParallax(
  triggerRef: RefObject<HTMLElement | null>,
  targetRef: RefObject<HTMLElement | null>,
  options: UseParallaxOptions = {},
): void {
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktopMotion();
  const layer = options.layer ?? 'background';
  const direction = options.direction ?? -1;

  useScrollScene(
    triggerRef,
    ({ gsap, scope }) => {
      const target = targetRef.current;
      if (!target || reducedMotion) {
        if (target) {
          gsap.set(target, { y: 0 });
        }
        return;
      }

      const distances = getResponsiveDistances(isDesktop);
      const cap =
        layer === 'background'
          ? distances.parallaxBgMax
          : distances.parallaxFgMax;
      const amount = Math.min(cap, Math.abs(options.distance ?? cap));

      gsap.fromTo(
        target,
        { y: -amount * 0.5 * direction },
        {
          y: amount * 0.5 * direction,
          ease: GSAP_EASE.linear,
          scrollTrigger: {
            trigger: scope,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 0.6,
          },
        },
      );
    },
    [reducedMotion, isDesktop, layer, direction, options.distance],
  );
}

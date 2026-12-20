/**
 * Centralised GSAP & CSS easing definitions for ShaadiSim's kinetic homepage.
 * Never scatter raw easing strings across individual components.
 */

export const GSAP_EASE = {
  /** Standard smooth entrance for copy, labels, and supporting geometry */
  standardEntrance: 'power3.out',
  /** Strong high-contrast entrance for primary editorial lines */
  strongEntrance: 'power4.out',
  /** Crisp departure for outgoing titles and panels */
  exit: 'power2.in',
  /** Symmetrical wipe and scroll-linked transition */
  smoothTransition: 'power2.inOut',
  /** Oversized dramatic display headlines */
  oversizedType: 'expo.out',
  /** Restrained elastic settling (CTAs and tactile snap-back only) */
  controlledElastic: 'back.out(1.15)',
  /** Hero CTA slight overshoot */
  ctaSettle: 'back.out(1.1)',
  /** Navigation scroll bar state transition */
  navTransition: 'power2.out',
  /** Scrubbed linear progression */
  linear: 'none',
} as const;

export const CSS_EASE = {
  standard: 'cubic-bezier(0.22, 1, 0.36, 1)',
  strong: 'cubic-bezier(0.16, 1, 0.3, 1)',
  nav: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
  hover: 'cubic-bezier(0.22, 1, 0.36, 1)',
} as const;

export type GsapEaseKey = keyof typeof GSAP_EASE;

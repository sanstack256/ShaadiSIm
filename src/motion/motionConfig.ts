/**
 * Centralised motion constants (durations, distances, scales, and responsive presets).
 * All durations in seconds (GSAP native unit), with millisecond equivalents documented.
 */

export const MOTION_BREAKPOINTS = {
  /** Desktop pinned / horizontal ScrollTrigger choreography threshold */
  desktopPx: 1024,
  /** Compact mobile viewport threshold */
  mobilePx: 768,
} as const;

export const MOTION_DURATION = {
  /** 100–140ms button press */
  buttonPress: 0.11,
  /** 120–180ms micro hover */
  microHover: 0.18,
  /** 180–240ms cursor & icon transition */
  cursorHover: 0.21,
  iconTransition: 0.22,
  /** 280ms navigation scroll state */
  navScroll: 0.28,
  /** 450–650ms small text reveal */
  smallReveal: 0.55,
  /** 500–750ms character reveal & exit */
  charReveal: 0.62,
  textExit: 0.6,
  /** 650–900ms character-free typography reveal */
  typeReveal: 0.85,
  /** 900–1200ms large headline reveal */
  headlineReveal: 0.95,
  dramaticHeadline: 1.1,
  /** 900–1400ms section & background transitions */
  sectionTransition: 0.95,
  backgroundTransition: 1.05,
  /** 1200–1700ms dramatic transition */
  dramaticTransition: 1.35,
  /** Reduced-motion short opacity fade */
  reducedFade: 0.18,
} as const;

export const MOTION_STAGGER = {
  /** 15–30ms selective character stagger */
  char: 0.022,
  /** 45–75ms word stagger */
  wordHeroLine1: 0.055,
  wordHeroLine2: 0.065,
  wordDefault: 0.055,
  /** 90ms supporting copy line stagger */
  copyLine: 0.09,
  /** 160ms dramatic collision line stagger */
  collisionLine: 0.16,
} as const;

export const MOTION_DISTANCE = {
  desktop: {
    icon: 5,
    smallText: 24,
    paragraph: 30,
    heading: 90,
    dramaticHeadline: 140,
    heroLine1Y: 110,
    heroLine2X: 120,
    heroLine3Y: 150,
    heroExitY: -120,
    heroCopyExitY: 35,
    heroPointerMax: 8,
    collisionX: 180,
    collisionY: 120,
    chaosX: 250,
    chaosY: 180,
    finalCtaY: 120,
    ruleExitX: -100,
    ruleSupportX: 35,
    parallaxBgMax: 35,
    parallaxFgMax: 90,
    magneticX: 12,
    magneticY: 8,
    railLabelX: 8,
  },
  mobile: {
    icon: 4,
    smallText: 14,
    paragraph: 18,
    heading: 55,
    dramaticHeadline: 78,
    heroLine1Y: 56,
    heroLine2X: 55,
    heroLine3Y: 72,
    heroExitY: -55,
    heroCopyExitY: 18,
    heroPointerMax: 0,
    collisionX: 72,
    collisionY: 55,
    chaosX: 85,
    chaosY: 70,
    finalCtaY: 55,
    ruleExitX: -48,
    ruleSupportX: 18,
    parallaxBgMax: 16,
    parallaxFgMax: 25,
    magneticX: 0,
    magneticY: 0,
    railLabelX: 0,
  },
} as const;

export const MOTION_SCALE = {
  smallHover: 1.03,
  buttonHover: 1.035,
  buttonPress: 0.97,
  geometricHover: 1.08,
  headlineStart: 1.08,
  heroLine3Start: 1.18,
  heroExitEnd: 0.88,
  dramaticStart: 1.25,
  numberStart: 0.65,
  numberExpand: 1.4,
  ruleFamilyStart: 1.2,
  bgPanelStart: 1.1,
} as const;

export const MOTION_CURSOR = {
  defaultSize: 10,
  textLinkSize: 28,
  interactiveSize: 48,
  magneticSize: 60,
  /** Lerp factor per frame at 60fps for smooth immediate trailing */
  followLerp: 0.24,
} as const;

export function getResponsiveDistances(isDesktop: boolean) {
  return isDesktop ? MOTION_DISTANCE.desktop : MOTION_DISTANCE.mobile;
}

export function getResponsiveDurationScale(isDesktop: boolean): number {
  return isDesktop ? 1 : 0.68;
}

export const springCursorDot = { stiffness: 700, damping: 45, mass: 0.35 };
export const springCursorRing = { stiffness: 160, damping: 18, mass: 0.6 };
export const springMagnet = { stiffness: 220, damping: 18, mass: 0.6 };
export const springParallax = { stiffness: 120, damping: 20, mass: 0.8 };
export const springScroll = { stiffness: 140, damping: 28, restDelta: 0.001 };
export const easeOutExpo = (t: number) => t === 1 ? 1 : 1 - 2 ** (-10 * t);

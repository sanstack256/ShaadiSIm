export const colorTokens = {
  coral: '#FF666D',
  coralHover: '#FF8086',
  frost: '#1CFFFF',
  blush: '#FBBEBF',
  ice: '#B5F5F4',
  coralDeep: '#D3575B',
  cream: '#FBF7EF',
  paper: '#FFFDF8',
  cream2: '#F3EBDD',
  ink: '#2B1A1C',
  inkSoft: '#6B5558',
  coral700: '#A8363B',
  frost700: '#066A70',
  night: '#12171C',
  night2: '#1B222A',
} as const;

export const spacingTokens = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  12: 48,
  16: 64,
  24: 96,
  32: 128,
} as const;

export const motionDurationMs = {
  micro: 120,
  small: 200,
  medium: 320,
  large: 560,
  scene: 900,
} as const;

export const motionDurationSec = {
  micro: motionDurationMs.micro / 1000,
  small: motionDurationMs.small / 1000,
  medium: motionDurationMs.medium / 1000,
  large: motionDurationMs.large / 1000,
  scene: motionDurationMs.scene / 1000,
} as const;

export const motionEase = {
  expo: [0.16, 1, 0.3, 1] as const,
  quart: [0.76, 0, 0.24, 1] as const,
  out: [0.22, 1, 0.36, 1] as const,
  in: [0.64, 0, 0.78, 0] as const,
  inOut: [0.65, 0, 0.35, 1] as const,
};

export const motionSpring = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 22,
  mass: 1,
};

export const breakpointsPx = {
  xs: 480,
  sm: 768,
  md: 1100,
  lg: 1440,
} as const;

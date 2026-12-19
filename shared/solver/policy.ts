import type {
  Guest,
  ScoringWeights,
  SearchBudget,
  WarmthPolicy,
} from '../domain/types';

export const DRAUGHT_THRESHOLD = 35;
export const WARM_TABLE_THRESHOLD = 25;

export const DEFAULT_WARMTH_POLICY: WarmthPolicy = {
  eldersAvoidDraught: true,
  warmNeedAvoidsDraught: false,
  draughtThreshold: DRAUGHT_THRESHOLD,
  warmTableThreshold: WARM_TABLE_THRESHOLD,
};

/**
 * Default normalized scoring weights (sum = 1.00):
 * - warmth: 0.28 (thermal comfort for warmth-seeking & elder guests)
 * - harmony: 0.24 (keep-close co-location & keep-apart separation)
 * - accessibility: 0.16 (wheelchair placement at accessible tables)
 * - togetherness: 0.22 (keeping multi-member families at minimal tables)
 * - warmFairness: 0.10 (Jain's fairness index across families sharing warm tables)
 */
export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  warmth: 0.28,
  harmony: 0.24,
  accessibility: 0.16,
  togetherness: 0.22,
  warmFairness: 0.1,
};

export const DEFAULT_SEARCH_BUDGET: SearchBudget = {
  maxRestarts: 4,
  maxLocalSearchIterations: 2000,
};

export function resolveWarmthPolicy(
  partial?: Partial<WarmthPolicy>,
): WarmthPolicy {
  return {
    eldersAvoidDraught:
      partial?.eldersAvoidDraught ?? DEFAULT_WARMTH_POLICY.eldersAvoidDraught,
    warmNeedAvoidsDraught:
      partial?.warmNeedAvoidsDraught ??
      DEFAULT_WARMTH_POLICY.warmNeedAvoidsDraught,
    draughtThreshold:
      partial?.draughtThreshold ?? DEFAULT_WARMTH_POLICY.draughtThreshold,
    warmTableThreshold:
      partial?.warmTableThreshold ?? DEFAULT_WARMTH_POLICY.warmTableThreshold,
  };
}

export function resolveScoringWeights(
  partial?: Partial<ScoringWeights>,
): ScoringWeights {
  const raw = {
    warmth: Math.max(0, partial?.warmth ?? DEFAULT_SCORING_WEIGHTS.warmth),
    harmony: Math.max(0, partial?.harmony ?? DEFAULT_SCORING_WEIGHTS.harmony),
    accessibility: Math.max(
      0,
      partial?.accessibility ?? DEFAULT_SCORING_WEIGHTS.accessibility,
    ),
    togetherness: Math.max(
      0,
      partial?.togetherness ?? DEFAULT_SCORING_WEIGHTS.togetherness,
    ),
    warmFairness: Math.max(
      0,
      partial?.warmFairness ?? DEFAULT_SCORING_WEIGHTS.warmFairness,
    ),
  };
  const sum =
    raw.warmth +
    raw.harmony +
    raw.accessibility +
    raw.togetherness +
    raw.warmFairness;
  if (sum <= 0) {
    return DEFAULT_SCORING_WEIGHTS;
  }
  return {
    warmth: raw.warmth / sum,
    harmony: raw.harmony / sum,
    accessibility: raw.accessibility / sum,
    togetherness: raw.togetherness / sum,
    warmFairness: raw.warmFairness / sum,
  };
}

export function resolveSearchBudget(
  guestCount: number,
  partial?: Partial<SearchBudget>,
): SearchBudget {
  const defaultIters = Math.min(2000, Math.max(250, guestCount * 5));
  return {
    maxRestarts: Math.max(
      1,
      Math.trunc(partial?.maxRestarts ?? DEFAULT_SEARCH_BUDGET.maxRestarts),
    ),
    maxLocalSearchIterations: Math.max(
      0,
      Math.trunc(partial?.maxLocalSearchIterations ?? defaultIters),
    ),
  };
}

export function isElder(guest: Guest): boolean {
  return guest.needs.includes('elder');
}

export function needsWheelchair(guest: Guest): boolean {
  return guest.needs.includes('wheelchair');
}

/**
 * Determines whether a guest has a HARD constraint against draught-exposed tables
 * under the active `WarmthPolicy`.
 */
export function requiresDraughtFreeSeat(
  guest: Guest,
  policy: WarmthPolicy = DEFAULT_WARMTH_POLICY,
): boolean {
  if (policy.eldersAvoidDraught && isElder(guest)) {
    return true;
  }
  if (policy.warmNeedAvoidsDraught && guest.needs.includes('warm')) {
    return true;
  }
  return false;
}

/**
 * Determines whether a guest contributes to the soft warmth comfort preference.
 */
export function wantsWarmth(guest: Guest): boolean {
  return guest.needs.includes('elder') || guest.needs.includes('warm');
}

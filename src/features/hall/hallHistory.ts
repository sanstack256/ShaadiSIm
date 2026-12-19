import type { SeatingPlan } from '../../domain/types';

export const DEFAULT_HISTORY_LIMIT = 50;

export interface PlanHistoryState {
  readonly past: readonly SeatingPlan[];
  readonly present: SeatingPlan;
  readonly future: readonly SeatingPlan[];
  readonly limit: number;
}

export type PlanHistoryAction =
  | { readonly type: 'COMMIT'; readonly nextPlan: SeatingPlan }
  | { readonly type: 'UNDO' }
  | { readonly type: 'REDO' }
  | { readonly type: 'RESET'; readonly plan: SeatingPlan };

export function createPlanHistory(
  initialPlan: SeatingPlan,
  limit: number = DEFAULT_HISTORY_LIMIT,
): PlanHistoryState {
  return {
    past: [],
    present: initialPlan,
    future: [],
    limit: Math.max(1, limit),
  };
}

export function planHistoryReducer(
  state: PlanHistoryState,
  action: PlanHistoryAction,
): PlanHistoryState {
  switch (action.type) {
    case 'COMMIT': {
      const nextPast = [...state.past, state.present];
      const boundedPast =
        nextPast.length > state.limit
          ? nextPast.slice(nextPast.length - state.limit)
          : nextPast;
      return {
        ...state,
        past: boundedPast,
        present: action.nextPlan,
        future: [],
      };
    }
    case 'UNDO': {
      if (state.past.length === 0) {
        return state;
      }
      const previous = state.past[state.past.length - 1];
      if (!previous) {
        return state;
      }
      return {
        ...state,
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }
    case 'REDO': {
      if (state.future.length === 0) {
        return state;
      }
      const next = state.future[0];
      if (!next) {
        return state;
      }
      return {
        ...state,
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
      };
    }
    case 'RESET': {
      return {
        ...state,
        past: [],
        present: action.plan,
        future: [],
      };
    }
  }
}

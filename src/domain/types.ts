export type {
  ConstraintCode,
  ConstraintViolation,
  EvaluationResult,
  EvaluationSubscores,
  FeasibilityResult,
  Guest,
  GuestId,
  GuestNeed,
  GuestRsvpStatus,
  HallZone,
  LateRsvpDelta,
  MoveRecord,
  PersistedPlanRecord,
  Point2D,
  RepairOption,
  RepairResult,
  SeatAssignment,
  SeatingPlan,
  SeatingTable,
  SolveResult,
  TableThermalProfile,
  WarmthMap,
  WeddingRecord,
  WorkflowExecutionRecord,
  WorkflowFailureCategory,
  WorkflowStatus,
  WorkflowType,
  ZoneScheduleSlot,
} from '../../shared/domain/types';

export type CharacterId =
  | 'meera'
  | 'kamla-dadi'
  | 'balbir-uncle'
  | 'prakash-uncle'
  | 'late-sharmas'
  | 'farah'
  | 'chintu'
  | 'gupta-ji';

export type CharacterExpression = 'neutral' | 'worried' | 'happy';

export type AppFeedbackState = 'idle' | 'warning' | 'success';

export type JourneyStageId =
  | 'story'
  | 'hall'
  | 'auto-seat'
  | 'late-rsvp'
  | 'simulator';

export function expressionFromAppState(
  state: AppFeedbackState,
): CharacterExpression {
  switch (state) {
    case 'warning':
      return 'worried';
    case 'success':
      return 'happy';
    case 'idle':
      return 'neutral';
  }
}

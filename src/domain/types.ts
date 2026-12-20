export type {
  CandidatePlanResult,
  CapacityShortage,
  ConflictGraph,
  ConflictGraphEdge,
  ConstraintCategory,
  ConstraintCode,
  ConstraintViolation,
  EnvironmentDataCompleteness,
  EvaluationResult,
  EvaluationSubscores,
  FairnessDetail,
  FeasibilityResult,
  FeasibilityStatus,
  Guest,
  GuestId,
  GuestNeed,
  GuestRsvpStatus,
  GuestSeatingPreferences,
  HallZone,
  InputValidationIssue,
  InputValidationResult,
  LateRsvpCommitMode,
  LateRsvpDelta,
  MoveRecord,
  MultiSeedSolveResult,
  OptimalityGuarantee,
  PersistedPlanRecord,
  Point2D,
  RepairOption,
  RepairResult,
  RepairStrategyAuditEntry,
  RepairStrategyKind,
  ScoringWeights,
  SearchBudget,
  SearchStats,
  SeatAssignment,
  SeatingPlan,
  SeatingTable,
  SoftPreferenceResult,
  SolveResult,
  SolverOptions,
  StructuredExplanation,
  TableId,
  TableThermalProfile,
  ThermalSuitability,
  UnresolvedCondition,
  WarmthMap,
  WarmthPolicy,
  WeddingRecord,
  WorkflowExecutionRecord,
  WorkflowFailureCategory,
  WorkflowStatus,
  WorkflowType,
  ZoneContribution,
  ZoneId,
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

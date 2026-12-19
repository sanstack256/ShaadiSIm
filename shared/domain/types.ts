export type GuestNeed = 'wheelchair' | 'elder' | 'warm';

export type GuestRsvpStatus = 'confirmed' | 'late';

export type GuestId = string;

export interface Guest {
  readonly id: GuestId;
  readonly name: string;
  readonly familyId: string;
  readonly age?: number;
  readonly needs: readonly GuestNeed[];
  readonly rsvp: GuestRsvpStatus;
  readonly keepApart: readonly GuestId[];
  readonly keepClose: readonly GuestId[];
}

export interface SeatingTable {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly capacity: number;
  readonly accessible: boolean;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface ZoneScheduleSlot {
  readonly fromHour: number;
  readonly toHour: number;
  readonly strength: number;
}

export interface HallZone {
  readonly id: string;
  readonly kind: 'heater' | 'draught' | 'aisle';
  readonly point?: Point2D;
  readonly polygon?: readonly Point2D[];
  readonly radius?: number;
  readonly strength: number;
  readonly schedule?: readonly ZoneScheduleSlot[];
}

export interface SeatAssignment {
  readonly tableId: string;
  readonly seat: number;
}

export interface SeatingPlan {
  readonly seats: Readonly<Record<GuestId, SeatAssignment>>;
  readonly version: number;
  readonly seed?: number;
  readonly atHour?: number;
}

export interface TableThermalProfile {
  readonly tableId: string;
  readonly warmthScore: number;
  readonly draughtScore: number;
  readonly netWarmth: number;
  readonly isInDraught: boolean;
  readonly isWarm: boolean;
  readonly nearestHeaterDist: number | null;
}

export interface WarmthMap {
  readonly atHour: number;
  readonly tables: Readonly<Record<string, TableThermalProfile>>;
  readonly warmTableIds: readonly string[];
  readonly draughtTableIds: readonly string[];
}

export type ConstraintCode =
  | 'TABLE_CAPACITY'
  | 'WHEELCHAIR_ACCESS'
  | 'KEEP_APART'
  | 'ELDER_DRAUGHT'
  | 'UNSEATED_GUEST'
  | 'INVALID_TABLE'
  | 'DUPLICATE_SEAT';

export interface ConstraintViolation {
  readonly code: ConstraintCode;
  readonly severity: 'hard';
  readonly message: string;
  readonly tableId?: string;
  readonly guestIds: readonly GuestId[];
}

export interface EvaluationSubscores {
  readonly warmth: number;
  readonly harmony: number;
  readonly accessibility: number;
  readonly togetherness: number;
  readonly warmFairness: number;
}

export interface EvaluationResult {
  readonly valid: boolean;
  readonly hardViolationCount: number;
  readonly score: number;
  readonly subscores: EvaluationSubscores;
  readonly violations: readonly ConstraintViolation[];
  readonly explanations: readonly string[];
  readonly guestExplanations: Readonly<Record<GuestId, string>>;
  readonly warmthMap: WarmthMap;
}

export interface FeasibilityResult {
  readonly feasible: boolean;
  readonly diagnostics: readonly string[];
  readonly requiredCapacity: number;
  readonly totalCapacity: number;
  readonly elderCount: number;
  readonly nonDraughtCapacity: number;
  readonly wheelchairCount: number;
  readonly accessibleCapacity: number;
  readonly elderWheelchairCount: number;
  readonly accessibleNonDraughtCapacity: number;
}

export interface SolveResult {
  readonly feasible: boolean;
  readonly plan: SeatingPlan | null;
  readonly evaluation: EvaluationResult | null;
  readonly feasibility: FeasibilityResult;
  readonly iterations: number;
  readonly seed: number;
}

export interface MoveRecord {
  readonly guestId: GuestId;
  readonly guestName: string;
  readonly fromTableId: string | null;
  readonly toTableId: string;
  readonly fromSeat: number | null;
  readonly toSeat: number;
  readonly reason: string;
}

export interface LateRsvpDelta {
  readonly addGuests: readonly Guest[];
  readonly removeGuestIds?: readonly GuestId[];
}

export interface RepairOption {
  readonly optionId: string;
  readonly label: string;
  readonly summary: string;
  readonly plan: SeatingPlan;
  readonly evaluation: EvaluationResult;
  readonly movedGuests: readonly MoveRecord[];
  readonly existingMovedCount: number;
  readonly scoreDelta: number;
  readonly rulesRestored: number;
}

export interface RepairResult {
  readonly feasible: boolean;
  readonly feasibility: FeasibilityResult;
  readonly bestOption: RepairOption | null;
  readonly options: readonly RepairOption[];
  readonly seed: number;
}

export type WorkflowType = 'AUTO_SEAT' | 'LATE_RSVP';

export type WorkflowStatus =
  | 'STARTING'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CONFLICT';

export type WorkflowFailureCategory =
  | 'INFEASIBLE'
  | 'STALE_BASE_VERSION'
  | 'DISPATCH_ERROR'
  | 'DISPATCH_TIMEOUT'
  | 'ORCHESTRATION_TERMINATED'
  | 'SYSTEM_ERROR';

export interface WeddingRecord {
  readonly weddingId: string;
  readonly name: string;
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly guests: readonly Guest[];
  readonly activePlanVersion: number;
  readonly weddingRevision: number;
  readonly updatedAt: string;
}

export interface WorkflowExecutionRecord {
  readonly executionId: string;
  readonly weddingId: string;
  readonly workflowType: WorkflowType;
  readonly executionArn?: string;
  readonly status: WorkflowStatus;
  readonly failureCategory?: WorkflowFailureCategory;
  readonly currentStep: string;
  readonly expectedBaseVersion: number;
  readonly expectedWeddingRevision: number;
  readonly resultPlanVersion?: number;
  readonly violations?: readonly ConstraintViolation[];
  readonly diagnostics?: readonly string[];
  readonly error?: string;
  readonly startedAt: string;
  readonly completedAt?: string;
}

export interface PersistedPlanRecord {
  readonly weddingId: string;
  readonly plan: SeatingPlan;
  readonly parentVersion: number;
  readonly executionId: string;
  readonly evaluation: EvaluationResult;
  readonly diff?: readonly MoveRecord[];
  readonly existingMovedCount?: number;
  readonly options?: readonly RepairOption[];
  readonly createdAt: string;
}

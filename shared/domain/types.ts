export type GuestNeed = 'wheelchair' | 'elder' | 'warm';

export type GuestRsvpStatus = 'confirmed' | 'late';

export type GuestId = string;
export type TableId = string;
export type ZoneId = string;

export interface GuestSeatingPreferences {
  readonly preferQuiet?: boolean;
  readonly preferNearStage?: boolean;
  readonly customTags?: readonly string[];
}

export interface Guest {
  readonly id: GuestId;
  readonly name: string;
  readonly familyId: string;
  readonly age?: number;
  readonly needs: readonly GuestNeed[];
  readonly rsvp: GuestRsvpStatus;
  readonly keepApart: readonly GuestId[];
  readonly keepClose: readonly GuestId[];
  readonly preferences?: GuestSeatingPreferences;
}

export interface SeatingTable {
  readonly id: TableId;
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
  readonly id: ZoneId;
  readonly kind: 'heater' | 'draught' | 'aisle';
  readonly label?: string;
  readonly point?: Point2D;
  readonly polygon?: readonly Point2D[];
  readonly radius?: number;
  readonly strength: number;
  readonly schedule?: readonly ZoneScheduleSlot[];
}

export interface SeatAssignment {
  readonly tableId: TableId;
  readonly seat: number;
}

export interface SeatingPlan {
  readonly seats: Readonly<Record<GuestId, SeatAssignment>>;
  readonly version: number;
  readonly seed?: number;
  readonly atHour?: number;
}

/**
 * Policy defining which guests have a hard constraint against draught zones.
 * Defaults preserve existing ShaadiSim semantics (`eldersAvoidDraught: true`).
 */
export interface WarmthPolicy {
  /** When true, guests with `elder` need cannot be seated in draught zones. */
  readonly eldersAvoidDraught: boolean;
  /** When true, guests with `warm` need cannot be seated in draught zones. */
  readonly warmNeedAvoidsDraught: boolean;
  /** Draught exposure index (0-100) at or above which a table is classified as draught-exposed. */
  readonly draughtThreshold: number;
  /** Warmth index (0-100) at or above which a non-draught table is classified as warm. */
  readonly warmTableThreshold: number;
}

export interface ScoringWeights {
  readonly warmth: number;
  readonly harmony: number;
  readonly accessibility: number;
  readonly togetherness: number;
  readonly warmFairness: number;
}

export interface SearchBudget {
  readonly maxRestarts: number;
  readonly maxLocalSearchIterations: number;
}

export interface SolverOptions {
  readonly warmthPolicy?: Partial<WarmthPolicy>;
  readonly scoringWeights?: Partial<ScoringWeights>;
  readonly searchBudget?: Partial<SearchBudget>;
}

export interface ZoneContribution {
  readonly zoneId: ZoneId;
  readonly kind: 'heater' | 'draught';
  readonly activeStrength: number;
  readonly contribution: number;
  readonly distanceUnits: number;
  readonly basis: 'configured_assumption';
}

export type ThermalSuitability = 'warm' | 'sheltered' | 'draught' | 'unknown';

export type EnvironmentDataCompleteness =
  | 'complete'
  | 'partial'
  | 'no_environment';

export interface TableThermalProfile {
  readonly tableId: TableId;
  readonly warmthScore: number;
  readonly draughtScore: number;
  readonly netWarmth: number;
  readonly isInDraught: boolean;
  readonly isWarm: boolean;
  readonly nearestHeaterDist: number | null;
  readonly suitability: ThermalSuitability;
  readonly dataCompleteness: EnvironmentDataCompleteness;
  readonly heaterContributions: readonly ZoneContribution[];
  readonly draughtContributions: readonly ZoneContribution[];
  readonly modelNote: string;
}

export interface WarmthMap {
  readonly atHour: number;
  readonly tables: Readonly<Record<TableId, TableThermalProfile>>;
  readonly warmTableIds: readonly TableId[];
  readonly draughtTableIds: readonly TableId[];
  readonly dataCompleteness: EnvironmentDataCompleteness;
  readonly policy: WarmthPolicy;
  readonly modelDisclaimer: string;
}

export type ConstraintCode =
  | 'TABLE_CAPACITY'
  | 'WHEELCHAIR_ACCESS'
  | 'KEEP_APART'
  | 'ELDER_DRAUGHT'
  | 'MANDATORY_WARMTH'
  | 'AISLE_OBSTRUCTION'
  | 'UNSEATED_GUEST'
  | 'INVALID_TABLE'
  | 'DUPLICATE_SEAT'
  | 'INVALID_INPUT';

export type ConstraintCategory = 'hard' | 'soft';

export interface ConstraintViolation {
  readonly id?: string;
  readonly code: ConstraintCode;
  readonly severity: 'hard';
  readonly message: string;
  readonly tableId?: TableId;
  readonly guestIds: readonly GuestId[];
  readonly evidence?: readonly string[];
  readonly remediation?: string;
}

export interface UnresolvedCondition {
  readonly code:
    | 'DANGLING_REFERENCE'
    | 'CONTRADICTORY_RELATIONSHIP'
    | 'MISSING_ENVIRONMENT'
    | 'UNASSIGNED_GUEST'
    | 'NO_ACCESSIBLE_TABLES';
  readonly severity: 'warning' | 'info';
  readonly message: string;
  readonly guestIds: readonly GuestId[];
  readonly tableIds: readonly TableId[];
}

export interface InputValidationIssue {
  readonly code:
    | 'DUPLICATE_GUEST_ID'
    | 'DUPLICATE_TABLE_ID'
    | 'INVALID_CAPACITY'
    | 'INVALID_COORDINATE'
    | 'INVALID_ZONE'
    | 'EMPTY_GUEST_ID'
    | 'EMPTY_TABLE_ID'
    | 'DANGLING_GUEST_REF'
    | 'SELF_REFERENCE'
    | 'CONTRADICTORY_RELATIONSHIP'
    | 'INVALID_HOUR';
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly entityId?: string;
}

export interface InputValidationResult {
  readonly valid: boolean;
  readonly errors: readonly InputValidationIssue[];
  readonly warnings: readonly InputValidationIssue[];
}

export interface ConflictGraphEdge {
  readonly a: GuestId;
  readonly b: GuestId;
  readonly kind: 'keepApart' | 'keepClose';
}

export interface ConflictGraph {
  readonly guestIds: readonly GuestId[];
  readonly keepApart: ReadonlyMap<GuestId, ReadonlySet<GuestId>>;
  readonly keepClose: ReadonlyMap<GuestId, ReadonlySet<GuestId>>;
  readonly families: ReadonlyMap<string, readonly GuestId[]>;
  readonly keepApartEdges: readonly ConflictGraphEdge[];
  readonly keepCloseEdges: readonly ConflictGraphEdge[];
  readonly wheelchairGuestIds: readonly GuestId[];
  readonly mandatoryWarmthGuestIds: readonly GuestId[];
  readonly contradictions: readonly { readonly a: GuestId; readonly b: GuestId }[];
  readonly danglingReferences: readonly {
    readonly sourceGuestId: GuestId;
    readonly targetGuestId: GuestId;
    readonly kind: 'keepApart' | 'keepClose';
  }[];
  readonly keepApartComponents: readonly (readonly GuestId[])[];
  readonly maxKeepApartCliqueLowerBound: number;
  readonly maxKeepApartCliqueGuests: readonly GuestId[];
  readonly constrainedScoreByGuest: Readonly<Record<GuestId, number>>;
}

export type FeasibilityStatus =
  | 'feasible'
  | 'proven_infeasible'
  | 'structural_conflict'
  | 'search_budget_exhausted'
  | 'incomplete_information';

export interface CapacityShortage {
  readonly constraint:
    | 'TOTAL_CAPACITY'
    | 'ACCESSIBLE_CAPACITY'
    | 'DRAUGHT_FREE_CAPACITY'
    | 'ACCESSIBLE_DRAUGHT_FREE_CAPACITY'
    | 'KEEP_APART_TABLES'
    | 'AISLE_CLEARANCE';
  readonly required: number;
  readonly available: number;
  readonly shortage: number;
  readonly affectedGuestIds: readonly GuestId[];
  readonly relevantTableIds: readonly TableId[];
  readonly remedies: readonly string[];
}

export interface FairnessDetail {
  readonly jainIndex: number;
  readonly score: number;
  readonly familyCount: number;
  readonly warmSeatsDistributed: number;
  readonly totalWarmCapacity: number;
  readonly interpretation: string;
}

export interface SoftPreferenceResult {
  readonly key:
    | 'warmth'
    | 'harmony'
    | 'accessibility'
    | 'togetherness'
    | 'warmFairness';
  readonly weight: number;
  readonly score: number;
  readonly summary: string;
}

export interface StructuredExplanation {
  readonly subject: string;
  readonly summary: string;
  readonly evidence: readonly string[];
  readonly assumptions: readonly string[];
  readonly unavailable: readonly string[];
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
  readonly status: 'valid' | 'invalid';
  readonly hardViolationCount: number;
  readonly score: number;
  readonly rawSoftScore: number;
  readonly weights: ScoringWeights;
  readonly subscores: EvaluationSubscores;
  readonly softResults: readonly SoftPreferenceResult[];
  readonly fairnessDetail: FairnessDetail;
  readonly violations: readonly ConstraintViolation[];
  readonly unresolvedConditions: readonly UnresolvedCondition[];
  readonly explanations: readonly string[];
  readonly guestExplanations: Readonly<Record<GuestId, string>>;
  readonly warmthMap: WarmthMap;
}

export interface FeasibilityResult {
  readonly feasible: boolean;
  readonly status: FeasibilityStatus;
  readonly diagnostics: readonly string[];
  readonly shortages: readonly CapacityShortage[];
  readonly validationErrors: readonly InputValidationIssue[];
  readonly validationWarnings: readonly InputValidationIssue[];
  readonly requiredCapacity: number;
  readonly totalCapacity: number;
  readonly elderCount: number;
  readonly mandatoryWarmCount: number;
  readonly nonDraughtCapacity: number;
  readonly wheelchairCount: number;
  readonly accessibleCapacity: number;
  readonly elderWheelchairCount: number;
  readonly accessibleNonDraughtCapacity: number;
}

export interface SearchStats {
  readonly restartsUsed: number;
  readonly maxRestarts: number;
  readonly iterationsEvaluated: number;
  readonly maxIterations: number;
  readonly movesAccepted: number;
  readonly budgetExhausted: boolean;
  readonly runtimeMs: number;
}

export interface SolveResult {
  readonly feasible: boolean;
  readonly status: FeasibilityStatus;
  readonly plan: SeatingPlan | null;
  readonly evaluation: EvaluationResult | null;
  readonly feasibility: FeasibilityResult;
  readonly iterations: number;
  readonly searchStats: SearchStats;
  readonly seed: number;
}

export interface CandidatePlanResult {
  readonly seed: number;
  readonly feasible: boolean;
  readonly status: FeasibilityStatus;
  readonly plan: SeatingPlan | null;
  readonly evaluation: EvaluationResult | null;
  readonly hardViolationCount: number;
  readonly score: number;
  readonly subscores: EvaluationSubscores | null;
  readonly searchStats: SearchStats;
  readonly feasibility: FeasibilityResult;
}

export interface MultiSeedSolveResult {
  readonly feasible: boolean;
  readonly bestCandidate: CandidatePlanResult | null;
  readonly candidates: readonly CandidatePlanResult[];
  readonly rankingRule: string;
}

export interface MoveRecord {
  readonly guestId: GuestId;
  readonly guestName: string;
  readonly fromTableId: TableId | null;
  readonly toTableId: TableId;
  readonly fromSeat: number | null;
  readonly toSeat: number;
  readonly reason: string;
}

export interface LateRsvpDelta {
  readonly addGuests: readonly Guest[];
  readonly removeGuestIds?: readonly GuestId[];
}

export type RepairStrategyKind =
  | 'direct_insertion'
  | 'minimal_swap'
  | 'local_reshuffle'
  | 'bounded_rebalance';

export type OptimalityGuarantee =
  | 'proven_zero_move_minimum'
  | 'bounded_search_best';

export interface RepairOption {
  readonly optionId: string;
  readonly strategy: RepairStrategyKind;
  readonly label: string;
  readonly summary: string;
  readonly plan: SeatingPlan;
  readonly originalVersion: number;
  readonly newVersion: number;
  readonly evaluation: EvaluationResult;
  readonly movedGuests: readonly MoveRecord[];
  readonly newGuestAssignments: readonly MoveRecord[];
  readonly existingGuestsMoved: readonly MoveRecord[];
  readonly existingMovedCount: number;
  readonly scoreDelta: number;
  readonly warmthImpact: number;
  readonly rulesRestored: number;
  readonly optimalityGuarantee: OptimalityGuarantee;
  readonly explanation: StructuredExplanation;
}

export interface RepairStrategyAuditEntry {
  readonly strategy: RepairStrategyKind;
  readonly status: 'produced' | 'deduplicated_equivalent' | 'infeasible';
  readonly optionId?: string;
  readonly equivalentToOptionId?: string;
  readonly note: string;
}

export interface RepairResult {
  readonly feasible: boolean;
  readonly status: FeasibilityStatus;
  readonly originalVersion: number;
  readonly feasibility: FeasibilityResult;
  readonly bestOption: RepairOption | null;
  readonly options: readonly RepairOption[];
  readonly strategyAudit?: readonly RepairStrategyAuditEntry[];
  readonly seed: number;
  readonly explanation: StructuredExplanation;
}

export type WorkflowType = 'AUTO_SEAT' | 'LATE_RSVP';

export type WorkflowStatus =
  | 'STARTING'
  | 'RUNNING'
  | 'AWAITING_SELECTION'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CONFLICT';

export type LateRsvpCommitMode = 'auto' | 'preview';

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
  readonly commitMode?: LateRsvpCommitMode;
  readonly selectedOptionId?: string;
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
  readonly restoredFromVersion?: number;
  readonly executionId: string;
  readonly evaluation: EvaluationResult;
  readonly diff?: readonly MoveRecord[];
  readonly existingMovedCount?: number;
  readonly options?: readonly RepairOption[];
  readonly createdAt: string;
}

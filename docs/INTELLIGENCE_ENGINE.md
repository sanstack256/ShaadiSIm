# ShaadiSim Intelligence Engine — Technical Specification (Stage 3)

The ShaadiSim intelligence engine lives in `shared/domain/` and `shared/solver/`. It is a **pure, zero-dependency, deterministic TypeScript module** imported identically by the browser frontend (Stage 2 Interactive Hall) and the AWS Lambda workflow functions (`backend/src/handlers/wf-*.ts`).

---

## 1. Module Architecture

| Module | Responsibility |
|---|---|
| `shared/domain/types.ts` | Canonical TypeScript domain types (`Guest`, `SeatingTable`, `HallZone`, `SeatingPlan`, `WarmthPolicy`, `ScoringWeights`, `SearchBudget`, `ConflictGraph`, `FeasibilityResult`, `EvaluationResult`, `SolveResult`, `CandidatePlanResult`, `RepairResult`, `StructuredExplanation`). |
| `shared/solver/prng.ts` | Deterministic Mulberry32 PRNG (`createPrng(seed)`) ensuring identical sequences across browser and Node.js Lambda runtimes. |
| `shared/solver/policy.ts` | Configurable `WarmthPolicy`, normalized `ScoringWeights`, `SearchBudget`, and requirement predicates (`isElder`, `needsWheelchair`, `requiresDraughtFreeSeat`, `wantsWarmth`). |
| `shared/solver/validate.ts` | Boundary input validator (`validateSolverInputs`) rejecting duplicate IDs, non-positive capacities, non-finite coordinates/hours, malformed polygons, and flagging dangling references or keep-apart/keep-close contradictions. |
| `shared/solver/conflictGraph.ts` | Data-driven symmetric conflict & relationship graph (`buildConflictGraph`) computing deduplicated `keepApart`/`keepClose` edges, family groupings, connected components, deterministic constrainedness scores, and a greedy maximal keep-apart clique lower bound. |
| `shared/solver/warmth.ts` | Geometry- & schedule-driven environmental engine (`computeWarmthMap`, `getZoneStrengthAtHour`, `findAisleObstructingTables`) computing dimensionless `0–100` warmth/draught indices, per-zone contributions, data completeness, and strict interior aisle-obstruction checks. |
| `shared/solver/feasibility.ts` | Pre-solve feasibility engine (`checkFeasibility`) producing structured `CapacityShortage` diagnostics and explicitly separating `feasible`, `proven_infeasible`, `structural_conflict`, and `incomplete_information`. |
| `shared/solver/evaluate.ts` | Independent plan validator & scorer (`validateConstraints`, `evaluatePlan`, `computeJainFairness`) never trusting solver internals. |
| `shared/solver/explain.ts` | Evidence-backed explainability engine (`explainGuestPlacement`, `explainTableSuitability`, `explainRejection`, `explainFamilySplit`, `explainRepairResult`). |
| `shared/solver/solve.ts` | Constraint-aware greedy + 1-hop rescue + bounded local search solver (`solveSeating`) plus multi-seed candidate generation & deterministic ranking (`generateCandidatePlan`, `rankCandidates`, `solveMultiSeed`). |
| `shared/solver/repair.ts` | Late RSVP minimal-move repair engine (`repairLateRsvp`) implementing three genuinely distinct strategies (`direct_insertion`, `minimal_swap`, `local_reshuffle`) plus a clearly labeled `bounded_rebalance` fallback. |

---

## 2. Hard vs. Soft Constraints

### Hard Constraints (must all hold for `evaluation.valid === true`)

1. **Input integrity (`INVALID_INPUT`):** Valid guest/table IDs, positive integer table capacities, finite coordinates, finite hour `[0, 24]`.
2. **Capacity & bijection (`TABLE_CAPACITY`, `DUPLICATE_SEAT`, `UNSEATED_GUEST`, `INVALID_TABLE`):** Every required guest is assigned to one valid configured table and seat in `1..capacity`; no seat holds two guests; no table exceeds capacity.
3. **Keep-apart (`KEEP_APART`):** No pair connected by a symmetric `keepApart` edge shares a table. Hard `keepApart` always overrides a contradictory soft `keepClose` edge.
4. **Accessibility & aisle clearance (`WHEELCHAIR_ACCESS`, `AISLE_OBSTRUCTION`):** Guests with `needs: ['wheelchair']` must sit at `table.accessible === true`; no table center may lie strictly inside an `aisle` polygon (tables bordering an aisle boundary remain permitted).
5. **Mandatory warmth policy (`ELDER_DRAUGHT`, `MANDATORY_WARMTH`):** Controlled explicitly by `WarmthPolicy` (default: `eldersAvoidDraught: true`, `warmNeedAvoidsDraught: false`, `draughtThreshold: 35`). Guests required to avoid draughts cannot be seated at any table with `draughtScore >= draughtThreshold`.

### Soft Preferences (optimised only while preserving all hard constraints)

Default normalized weights (`DEFAULT_SCORING_WEIGHTS`, sum = `1.00`, configurable via `SolverOptions.scoringWeights`):

| Subscore | Weight | Mathematical Definition |
|---|---|---|
| `warmth` | `0.28` | Mean over guests with `elder` or `warm` need of `0` (if unseated or in draught) else `min(100, 35 + 0.65 * warmthScore)`. `100` if no warmth-seeking guests exist. |
| `harmony` | `0.24` | `round(keepApartRate * keepCloseRate * 100)` where `keepCloseRate` is evaluated over non-contradictory `keepClose` edges (no double-counting when valid, since `keepApartRate = 1`). |
| `accessibility` | `0.16` | Percentage of wheelchair users seated at `accessible === true` tables (`100` if 0 wheelchair users). |
| `togetherness` | `0.22` | Mean over multi-member families of `min(1, ceil(familySize / avgTableCapacity) / distinctTablesUsed) * 100`. |
| `warmFairness` | `0.10` | Jain's fairness index `J = (Σ r_i)² / (n · Σ r_i²)` where `r_i = warmMembers_i / familySize_i`, scaled to `0–100`. Edge cases: `n ≤ 1 → 100`; `Σ r_i² = 0` with `0` warm seats available → `100`; `Σ r_i² = 0` with warm seats available → `0`. Measures equal warm-seat share per family (not Mandap proximity). |

**Hard violation visibility:** When `hardViolationCount > 0`, `evaluation.valid` is `false`, `evaluation.status` is `'invalid'`, `rawSoftScore` is preserved separately, and `evaluation.score = min(49, max(0, rawSoftScore - 20 * hardViolationCount))` so an invalid plan can never display a misleading high score.

---

## 3. Environmental Intelligence Model

For each table center `p` at hour `h`:

- **Heater contribution:** For each heater zone `z` with `point`, `radius` (default `260`), and scheduled strength `s(h)`:
  $$\text{contrib}_{\text{heater}}(p, z, h) = \begin{cases} 100 \cdot s(h) \cdot \left(1 - \frac{\|p - z\|}{r}\right)^{1.15} & \|p - z\| < r \\ 0 & \text{otherwise} \end{cases}$$
- **Draught contribution:** For each draught polygon `P` with scheduled strength `s(h)`: `100 * s(h)` if `p ∈ P`, linear falloff `60 * s(h) * (1 - dist(p, P)/65)` within `65` virtual units of the polygon edge, else `0`.
- **Indices:** `warmthScore = round(clamp(Σ heater, 0, 100))`, `draughtScore = round(clamp(Σ draught, 0, 100))`, `netWarmth = clamp(warmthScore - draughtScore, -100, 100)`.
- **Explicit uncertainty & model boundary:** Every `WarmthMap` and `TableThermalProfile` tags `dataCompleteness` (`'complete' | 'partial' | 'no_environment'`) and explicitly states that outputs are deterministic geometric indices derived from configured assumptions — **not** physical room temperatures (°C) or measured airflow velocities.

---

## 4. Feasibility & Solver Algorithm

1. `checkFeasibility` validates inputs, detects aisle obstructions (`structural_conflict`), checks total, accessible, draught-free, and accessible-draught-free capacities, and computes a maximal keep-apart clique lower bound (`proven_infeasible`). If no environmental zones are configured while mandatory warmth exists, it flags `incomplete_information`.
2. `solveSeating` orders guests by conflict-graph constrainedness (`wheelchair` > `mandatoryWarmth` > keep-apart degree > family priority & size), performs constraint-aware greedy placement with 1-hop relocating rescue across up to `maxRestarts` deterministic seeds (`seed + restart * 7919`), and improves soft objectives via bounded local search (`maxLocalSearchIterations`, default `min(2000, max(250, 5 * N))`) across single relocations (35%), family-consolidation swaps (15%), and pairwise swaps (50%). Only hard-constraint-preserving improving moves are accepted.
3. If restarts fail without a proven structural or capacity impossibility, `solveSeating` honestly reports `status: 'search_budget_exhausted'` rather than claiming mathematical infeasibility.
4. `generateCandidatePlan` and `solveMultiSeed` execute independent seeds and rank them via `rankCandidates` (`feasible & valid → fewest hard violations → highest score → highest warmth → highest togetherness → lowest seed`).

---

## 5. Late RSVP Repair Strategies (`repairLateRsvp`)

`repairLateRsvp` never mutates `currentPlan` or any input array. It runs three genuinely distinct strategies, validates every candidate independently with `evaluatePlan`, deduplicates identical seatings, and ranks by fewest existing guests moved → highest score → highest warmth impact → strategy order:

1. **`direct_insertion`:** Strictly `0` existing guests moved (`optimalityGuarantee: 'proven_zero_move_minimum'`). Fails cleanly (`null`) if any arrival needs an occupied seat vacated.
2. **`minimal_swap`:** Places direct arrivals where possible and resolves blocked arrivals via minimal 1-hop relocations or bounded 2-hop chains (`A → B → C`), minimising move cost while leaving unrelated tables untouched (`optimalityGuarantee: 'bounded_search_best'`).
3. **`local_reshuffle`:** Selects the best anchor table for the arriving group, evacuates the smallest compatible set of existing occupants to nearby open tables, seats the arriving group together, and performs bounded local warmth refinement restricted exclusively to the affected neighbourhood tables.
4. **`bounded_rebalance` (fallback only):** Invoked only if all three local strategies fail (e.g., an already-infeasible base plan or tightly saturated simultaneous constraints).

---

## 6. Usage Examples (Actual Function Signatures)

```ts
import {
  buildConflictGraph,
  checkFeasibility,
  evaluatePlan,
  explainGuestPlacement,
  repairLateRsvp,
  solveMultiSeed,
  solveSeating,
} from './shared/solver';

// 1. Pre-solve feasibility check
const feas = checkFeasibility(guests, tables, zones, 20);

// 2. Deterministic single-seed solve
const solved = solveSeating(guests, tables, zones, 2026, 20, 1, {
  warmthPolicy: { eldersAvoidDraught: true, warmNeedAvoidsDraught: false },
  searchBudget: { maxRestarts: 4, maxLocalSearchIterations: 2000 },
});

// 3. Independent evaluation & structured explanation
if (solved.plan) {
  const evalResult = evaluatePlan(solved.plan, guests, tables, zones, 20);
  const whyDadi = explainGuestPlacement('kamla-dadi', solved.plan, evalResult, guests, tables);

  // 4. Minimal-move Late RSVP repair
  const repair = repairLateRsvp(
    solved.plan,
    { addGuests: lateSharmas },
    guests,
    tables,
    zones,
    2026,
    20,
  );
}

// 5. Multi-seed candidate ranking (prepared for Stage 4 Step Functions Map)
const multi = solveMultiSeed(guests, tables, zones, [101, 202, 303, 404, 505], 20);
```

---

## 7. Known Limitations (Honest)

- **Heuristic optimality:** Local search and multi-hop repair are bounded heuristic algorithms; outside the 0-move direct-insertion case (`proven_zero_move_minimum`), the engine does not prove global mathematical optimality across all possible seatings.
- **Clique lower bound:** Keep-apart infeasibility detection uses a deterministic greedy maximal clique lower bound rather than an exponential exact graph-colouring solver, so subtle non-clique chromatic conflicts may report `search_budget_exhausted` instead of `proven_infeasible`.
- **Geometric thermal model:** Warmth and draught scores are configured `0–100` geometric indices and do not model physical HVAC thermodynamics, actual °C air temperatures, or real-time wind measurements.
- **Scale ceiling:** Benchmarked and verified up to 400 guests / 40 tables (sub-20 ms solve and <6 ms repair on Node.js); workloads far exceeding 400 guests have not been profiled for Lambda/DynamoDB payload ceilings.

## 10. Stage 5 Late RSVP Preview, Explicit Option Selection & AWS Persistence

### Why a Minimal Backend Extension Was Necessary
In Stage 4, `POST /weddings/{weddingId}/late-rsvp` always auto-committed `bestOption` at the end of `ShaadiSim-prod-LateRsvp`. To let planners compare genuine alternatives, preview non-destructively on the Hall SVG canvas, and explicitly confirm which option to commit — without adding any new Lambda functions or breaking existing `auto` callers — Stage 5 extended the existing architecture with the smallest safe delta:

1. **Optional `commitMode: 'auto' | 'preview'` (default `'auto'`)** on `POST /weddings/{weddingId}/late-rsvp`.
2. **Step Functions `late-rsvp.asl.json` Choice (`IsCommitModePreview`):**
   - In `'auto'` mode (default), behaves identically to Stage 4 (`PersistRepairedVersion` → `LateRsvpSucceeded`).
   - In `'preview'` mode, routes to `StageRepairOptions` (`WfPersistResultFunction`, `action: 'STAGE_OPTIONS'`) → `LateRsvpAwaitingSelection` (`Succeed`), setting DynamoDB `EXEC#` status to `AWAITING_SELECTION` while keeping the active plan version untouched and staging all ranked `options[]` and `strategyAudit[]`.
3. **Explicit Commit Route (`POST /weddings/{weddingId}/executions/{executionId}/commit`)** on existing `ApiPlansFunction` (still 11 Lambda functions total):
   - Verifies JWT authorizer `plannerId === wedding.ownerId`, required `Idempotency-Key`, execution belongs to the wedding and is in `AWAITING_SELECTION`, and `optionId` exists in the staged execution options (rejects unknown options with `400`).
   - Re-validates the selected option independently with `evaluatePlan` (0 hard violations required).
   - Enforces optimistic concurrency control (`expectedBaseVersion` + `expectedWeddingRevision`; stale requests return `409`) and commits atomically via `TransactWriteItems` creating an immutable `PLAN#v{N+1}` while leaving `PLAN#v{N}` untouched.
   - Replays duplicate commit `Idempotency-Key` requests safely (`200`, `idempotentReplay: true`) without creating duplicate plan versions.

### Strategy Distinction & Transparency (`strategyAudit`)
- **Strategy A (`direct_insertion`):** Zero existing guest moves; optimal when compatible open seats satisfy all hard constraints (`optimalityGuarantee: 'proven_zero_move_minimum'`).
- **Strategy B (`minimal_swap`):** Displaces the minimal 1-hop (or bounded 2-hop) existing guest(s) when hard constraints block direct insertion, or performs at most one improving 1-guest family/warmth swap when an open seat splits a household or leaves a warm-preferring arrival cold.
- **Strategy C (`local_reshuffle`):** Consolidates arriving household members within the affected 2–4 table local neighbourhood while freezing untouched tables.
- Every strategy's outcome is recorded in `strategyAudit[]` (`produced`, `deduplicated_equivalent`, or `infeasible`) so the UI never fabricates duplicate cards and transparently explains why fewer than 3 options appear when strategies converge.

### Measured Stage 5 400-Guest Repair Benchmarks
Measured on Node.js via `src/test/late-rsvp.test.tsx` (396 seated + 4 late arrivals = 400 guests across 40 tables, 5 seeded runs):
- **p50:** `3.19 ms`
- **p95 / max:** `4.52 ms`
- **Live AWS Lambda (`WfRepairRsvpFunction`, `arm64`, 12+3=15 guests, 3 distinct strategies produced):** `103 ms` duration (`exec_85f0c865f9d93345a715a737e86e2902`), `WfPersistResultFunction` `STAGE_OPTIONS`: `81 ms`, `ApiPlansFunction` atomic commit: `108 ms`.

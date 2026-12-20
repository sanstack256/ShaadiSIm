# Architectural Decisions Log

## Stage 1 (2026-12-19)

1. **Pure CSS custom properties (`tokens.css`) + typed TS mirror (`tokens.ts`) instead of adding Tailwind CSS:**
   - Avoids unnecessary dependencies and prevents token duplication between config files and stylesheets.
   - Guarantees exact palette contrast rules (`--ink` on `--coral`, `--frost-700` on `--cream`, dark `[data-theme="night"]` scope for `/hall/sim`) and `prefers-reduced-motion` support from a single source of truth.
2. **Vite `import.meta.glob` character discovery (`src/characters/manifest.ts`):**
   - Automatically discovers single-expression `.webp` (preferred) or `.png` illustrations dropped into `src/assets/characters/<characterId>/<expression>.(webp|png)` without changing application code.
   - Prevents 404 console errors and broken images when illustrations have not yet been supplied, while cleanly rejecting multi-expression composite sheets.
3. **Zero fake backend endpoints or synthetic seating solver in Stage 1:**
   - `src/config/env.ts` treats empty `VITE_API_BASE_URL` as `null` (`isApiConfigured: false`) and validates URLs strictly when provided.
   - `src/api/client.ts` throws typed `ApiClientError('API_NOT_CONFIGURED', ...)` rather than returning fabricated data.
4. **Classic AWS Amplify Hosting (`amplify.yml`) with separated AWS backend stages:**
   - No Amplify Gen 2 backend resources (`@aws-amplify/backend`, `ampx`) are introduced.
   - Backend API Gateway, Lambda, Step Functions, and DynamoDB remain cleanly separated for Stages 4–5.

## AWS Backend & Shared Solver Implementation (2026-12-19)

5. **Single `shared/solver/` source bundled via SAM `BuildMethod: makefile` + `esbuild`:**
   - SAM's built-in `NodejsNpmEsbuildBuilder` copies `CodeUri` into a scratch folder before bundling, breaking imports to `../shared/solver`. Anchoring `esbuild` in `backend/Makefile` via `$(abspath $(ARTIFACTS_DIR)/../../..)` bundles the exact single `shared/solver` TypeScript source into all 11 Lambda artifacts (`911 B`–`636 KB`) with zero code duplication.
6. **11 Lambda functions with Option A2 Signed Anonymous Planner Sessions:**
   - `POST /sessions` (`ApiSessionFunction`, throttled 5 RPS / 10 burst) generates a 128-bit CSPRNG `plannerId` server-side and signs a 2-hour HS256 JWT using an SSM Parameter Store `SecureString` key.
   - `ApiAuthorizerFunction` verifies signature via `crypto.timingSafeEqual` (supporting zero-downtime key rotation via optional `-previous` key), and downstream API Lambdas enforce per-wedding `ownerId` isolation exclusively from authorizer context.
7. **Two-phase `STARTING` → `RUNNING` dispatch + DynamoDB OCC `TransactWriteItems`:**
   - Prevents duplicate Step Functions executions (deterministic `executionId` + `Idempotency-Key` + `requestHash`), rolls back failed `StartExecution` dispatches cleanly, reconciles stale `STARTING`/`RUNNING` records on poll via `DescribeExecution`, and uses `ClientRequestToken` + `activePlanVersion`/`weddingRevision` conditions for retry-safe, conflict-safe commits.

## Stage 2: The Interactive Wedding Hall (2026-12-19)

8. **Zero new runtime dependencies for drag-and-drop and SVG rendering:**
   - Native HTML5 Drag & Drop (`draggable`, `onDragOver`, `onDrop` on memoised SVG `<g>` table nodes) combined with the keyboard-accessible `MoveGuestModal` (`M` shortcut) and HTML `HallListView` keeps the bundle lean (`HallPage` chunk `24.75 kB` gzip) and avoids adding external DnD libraries.
9. **Strict single-source constraint evaluation via `shared/solver/evaluate.ts`:**
   - `src/features/hall/hallLogic.ts` delegates every drag-compatibility preview, manual move proposal, and Rules/Score/Why? calculation directly to `validateConstraints` and `evaluatePlan` in `shared/solver/`. No duplicate constraint rules or scoring formulas exist in React components.
10. **Honest schedule-driven thermal indices instead of fabricated physical temperatures:**
    - `WarmthTimeline.tsx` and the `Why?` panel display the exact configured `0–100` warmth/draught indices and hourly zone strength percentages from `HallZone.schedule` rather than inventing °C readings or physical distances not present in the venue model.
11. **Explicit Stage 3 boundary on Auto-seat & Late RSVP dock controls:**
    - Auto-seat and Late RSVP Repair buttons in the bottom action dock remain visibly disabled with explanatory tooltips pending Stage 3 AWS Step Functions integration—no fake backend responses are simulated.

## Stage 3: Intelligence Engine, Constraint Optimisation & Repair (2026-12-19)

12. **Backward-compatible modular expansion of `shared/solver/`:**
    - Kept `shared/solver/` as the sole canonical computation engine imported by both React (`src/`) and AWS Lambdas (`backend/`). Added `policy.ts`, `validate.ts`, `conflictGraph.ts`, `feasibility.ts`, and `explain.ts` while preserving every existing positional function signature (`solveSeating`, `evaluatePlan`, `repairLateRsvp`, `checkFeasibility`, `computeWarmthMap`) via optional trailing `SolverOptions` / `WarmthPolicy` arguments.
13. **Explicit separation of `proven_infeasible`, `structural_conflict`, `incomplete_information`, and `search_budget_exhausted`:**
    - Prevents the solver from labeling an unproven heuristic budget timeout as mathematical impossibility, while reporting exact capacity and keep-apart clique lower-bound shortages when infeasibility IS proven.
14. **Three genuinely distinct Late RSVP repair strategies (`direct_insertion`, `minimal_swap`, `local_reshuffle`):**
    - Replaced duplicate seeded minimal-move passes with distinct algorithms: zero-move direct open-seat insertion (proven minimum when feasible), 1-hop/2-hop minimal swap, and family-consolidating local neighbourhood reshuffle (freezing untouched tables), plus a clearly labeled `bounded_rebalance` fallback.
15. **Non-double-counted `harmony` subscore & hard-violation score cap:**
    - `harmony` evaluates soft `keepClose` co-location on non-contradictory pairs (multiplied by `keepApartRate`), and any plan with `hardViolationCount > 0` is marked `status: 'invalid'` with `score <= 49` so hard violations are never masked by soft preference scores.

## Stage 4: Parallel Step Functions Map & Real AWS Integration Prep (2026-12-20)

16. **Parallel multi-seed `Map` state in `auto-seat.asl.json` without adding extra Lambdas:**
    - Upgraded `ShaadiSim-${Stage}-AutoSeat` to fan out 3 deterministic candidate seeds (`[seed, seed + 101, seed + 202]`) in parallel via an inline Step Functions `Map` state (`SolveCandidatesInParallel`, `MaxConcurrency: 3`).
    - Each branch writes its candidate plan to an isolated seed-scoped staging item (`CANDIDATE#<executionId>#<seed>`) in DynamoDB to stay well below the 256 KiB Step Functions payload cap; `WfEvaluatePlanFunction` deterministically ranks all parallel candidates using the Stage 3 tie-breaking rule, independently validates the winner, and promotes it for atomic `TransactWriteItems` commit.
17. **Real AWS Auto-seat UI states in `HallPage.tsx` (zero mocked responses):**
    - Connected the bottom dock Auto-seat action directly to `apiClient` (`ensureSession` → `saveWedding` → `startAutoSeat` with `Idempotency-Key` → live polling `getExecution` → reload persisted plan via `getLatestPlan`), displaying real `submitting` / `running` / `succeeded` / `failed` states and preventing duplicate submissions while in-flight. Remains honestly disabled when `VITE_API_BASE_URL` is unset.

## Stage 5: Late RSVP Preview, Explicit Option Selection & Immutable Plan Versioning (2026-12-20)

18. **Preview-then-Commit contract (`commitMode: 'preview'` + `POST .../executions/{executionId}/commit`) with zero extra Lambda functions:**
    - Added `IsCommitModePreview` Choice state to `late-rsvp.asl.json` so Late RSVP preview executions stage ranked `options[]` + `strategyAudit[]` and transition to `AWAITING_SELECTION` without mutating the active plan version in DynamoDB.
    - Mounted `POST /weddings/{weddingId}/executions/{executionId}/commit` on existing `ApiPlansFunction` (keeping total Lambda inventory at 11), enforcing JWT owner isolation, `Idempotency-Key` replay safety, independent `evaluatePlan` re-check, OCC (`expectedBaseVersion` + `expectedWeddingRevision`), and atomic immutable `PLAN#v{N+1}` creation.
19. **Non-destructive canvas preview overlay in `HallPage.tsx`:**
    - Previewing a repair alternative overlays `previewRepairOption.plan` onto `displayPlan`/`displayGuests` with a clear `Preview Only · Unsaved` banner and highlighted changed tables while leaving `history.present` and persisted DynamoDB `PLAN#v{N}` completely untouched until the planner explicitly clicks `Confirm & Commit`.
20. **Strict strategy separation & transparent `strategyAudit`:**
    - Capped Strategy B (`minimal_swap`) optional improving swaps at 1 so multi-guest family consolidation cleanly remains Strategy C (`local_reshuffle`), and exposed `strategyAudit[]` (`produced | deduplicated_equivalent | infeasible`) across solver, Lambda, API, and UI so equivalent strategies are transparently explained instead of fabricated.

## Stage 6: Chaos Simulator, Forward Plan Restore & Production Polish (2026-12-20)

21. **Immutable Forward Plan Restore (`POST /weddings/{weddingId}/plans/{version}/restore`) on existing `ApiPlansFunction`:**
    - Restoring a historical version (e.g. `v1` while active is `v2`) never mutates or deletes `v1` or `v2`; instead it validates hard constraints independently via `evaluatePlan`, enforces OCC (`expectedBaseVersion`, `expectedWeddingRevision`) and `Idempotency-Key`, and atomically writes a brand-new `PLAN#v{N+1}` with `restoredFromVersion` metadata.
22. **Deterministic Chaos Simulator (`shared/solver/simulate.ts`) reusing canonical `shared/solver/` with strict isolation:**
    - All 8 built-in scenarios execute against deep-cloned snapshots of the real domain model (`Guest`, `SeatingTable`, `HallZone`, `SeatingPlan`) and route disrupted/violated guests directly through canonical `evaluatePlan`, `checkFeasibility`, and `repairLateRsvp` — zero solver duplication and zero mutation of saved Hall or DynamoDB state.
23. **Preserving accessible character fallbacks for unsupplied artwork (`prakash-uncle`, `chintu`):**
    - Verified all files in `assets/` and `src/assets/characters/`; 6/8 characters (18 transparent PNGs) are wired and rendered, while `prakash-uncle` and `chintu` honestly use the accessible fallback system rather than fabricated or misassigned illustrations.

## Landing motion rebuild (2026-12-20)

- The motion brief refers to the five-beat character page in `dcdde92`. Used that page as the content baseline and retired the intervening eight-act GSAP experiments and tests specific to their pins and character-free layout. Kept the Hall and Simulator route implementations and the landing CTA destinations.
- The intro specifies a 1,600 ms hard cap and a 1,800 ms removal. The hard cap takes priority. The count ends at 1,100 ms and the curved wipe takes the remaining 500 ms. The overlay has no pointer capture.
- Encode WebP only at quality 82. Start at 960 px width and reduce width when needed to meet the 120 KB ceiling. Keep the PNG sources and the existing fallbacks for the two characters without artwork.
- Share one canvas between snowfall and celebration. The story repair and chaos scenes illustrate the rules using the page's existing sample states.
- Production checks on the local build recorded a mobile Lighthouse performance score of 94 and CLS below 0.05. Headless Chrome and WebKit passed the 1440 px and 390 px interaction smoke checks. Firefox exited before navigation with a profile initialization error.

## Guided inner pages (2026-12-20)

- Kept the existing Hall and Simulator data, reducers, solver calls and AWS handlers. The Hall guide reads current rule summaries and workflow status. The brief’s four desktop landmarks and short viewport fit take priority over a fixed map minimum at 720 px. Dense desktop toolbar groups display icons with their original accessible names. On smaller screens, the toolbar scrolls within the map.
- The guest accordion collapse came from flex items shrinking inside the overflow list. Rows now keep their height. Unseated guests appear once in the pinned group and retain the original Move action.
- The Hall guide owns the centre column’s primary action whenever it has one. The duplicate seating and repair calls in the dock stay directly reachable. The Move dialog defaults to the best compatible table and applies the existing handler when the planner confirms.
- The score uses hard rules marked as failed by the rule summary to choose red. Waiting guests still appear as a capacity warning. Score values and evaluation logic are unchanged.
- Capped Vitest at two workers after parallel full-fixture UI tests timed out under default concurrency. The suite allows 10 seconds per test for full-roster interactions, including switching the 40-table List view and completing mocked Late RSVP.
- Chrome verified both desktop Hall layouts and the mobile panel switch. Reduced-motion landing screenshots from before and after the redesign matched pixel for pixel at 1440 px and 390 px. AWS workflow verification used the existing mocked integration tests.

- Print uses the committed Hall roster and plan version, including during a Late RSVP preview. Screen and print share layout geometry. The blueprint extends the screen crop to the actual door and open-side position, and the print portal freezes the selected options and plan for each job.
- Print uses browser page counters to report the physical sheet total in the blueprint’s page margin and page totals in the footer. The title block identifies the blueprint as Sheet 1. The diagram falls back to table numbers if family labels cannot fit even at 8 units.

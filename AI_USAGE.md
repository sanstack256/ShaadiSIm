# AI Usage Log

This file records AI tools used during the development of ShaadiSim, per Winter Hacks 2026 rules.

## 2026-12-19 — Stage 1 Foundation

- **Tool:** Google Antigravity (Gemini)
- **Used for:**
  - Repository audit and AWS Agent Toolkit / CLI environment configuration (`ap-south-1`).
  - Scaffolding the Vite + React + strict TypeScript project configuration, ESLint, Vitest, and `amplify.yml`.
  - Implementing the centralised design-token system (`src/design-system/`), shared UI components (`src/components/`), character asset architecture (`src/characters/`), route shells (`src/routes/`), typed environment configuration (`src/config/env.ts`), and API client boundary (`src/api/client.ts`).
  - Writing foundational unit and component tests (`src/test/`) and initial project documentation (`README.md`, `THIRD_PARTY.md`, `DECISIONS.md`).
- **Verification:** All generated code was verified locally via `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build`.

## 2026-12-19 — Shared Deterministic Solver, Character Illustration Integration & AWS SAM Backend

- **Tool:** Google Antigravity (Gemini)
- **Used for:**
  - Mapping team-supplied transparent PNG illustrations (`Meera`, `Balbir Uncle`, `Gupta ji`, `The Late Sharmas`) into `src/assets/characters/` and adjusting avatar crop framing in `CharacterFigure.css`.
  - Implementing the pure deterministic shared solver (`shared/domain/types.ts`, `shared/solver/{prng,warmth,evaluate,solve,repair,index}.ts`) plus unit and 50/160/400-guest benchmark tests.
  - Implementing the complete AWS SAM backend (`backend/template.yaml`, `backend/Makefile`, `backend/samconfig.toml`, 11 Lambda functions, 2 Step Functions Standard ASL workflows, HS256 signed session auth with SSM signing key retrieval, single-table DynamoDB OCC/idempotency layer, and unit tests).
  - Extending `src/api/client.ts` and adding `src/api/executionService.ts` for dual local-preview and authoritative AWS API execution.
- **Verification:** Verified locally with frontend `typecheck`, `lint`, `test` (unit + benchmarks + execution service), Vite `build`, backend `typecheck`, backend `test`, `sam validate --lint`, and `sam build --parallel`.

## 2026-12-19 — Stage 2: The Interactive Wedding Hall

- **Tool:** Google Antigravity (Gemini)
- **Used for:**
  - Implementing the deterministic 40-table / 400-seat synthetic sample wedding fixture (`src/fixtures/demoWedding.ts`, seed `2026`).
  - Building the interactive SVG wedding floor plan (`HallFloorPlan.tsx`, memoised 10-seat `HallTableNode.tsx`, accessible `HallListView.tsx`), Guest Management panel (`GuestPanel.tsx`, drag-and-drop + keyboard `MoveGuestModal.tsx`), Right Insights panel (`InsightsPanel.tsx` with Rules, Score, Why?, and Meera Coach), Warmth Timeline (`WarmthTimeline.tsx`), bounded immutable Undo/Redo history (`hallHistory.ts`), solver integration adapter (`hallLogic.ts`), Hall Settings modal (`HallSettingsModal.tsx`), and full `HallPage.tsx` layout.
  - Writing Stage 2 unit, integration, accessibility, and latency tests (`src/test/hall.test.tsx`).
- **Verification:** Verified locally with `npm run typecheck`, `npm run lint`, `npm run test` (10 files, 55/55 passing), `npm run build`, and `backend` tests, followed by live verification on `https://shaadisim.amplify.app`.

## 2026-12-19 — Stage 3: Intelligence Engine, Constraint Optimisation & Repair

- **Tool:** Google Antigravity (Gemini)
- **Used for:**
  - Strengthening the shared TypeScript domain model (`shared/domain/types.ts`) and adding configurable policies (`shared/solver/policy.ts`), strict boundary input validation (`shared/solver/validate.ts`), data-driven conflict graph & keep-apart clique lower-bound detection (`shared/solver/conflictGraph.ts`), structured feasibility analysis (`shared/solver/feasibility.ts`), and evidence-backed explainability (`shared/solver/explain.ts`).
  - Upgrading `shared/solver/warmth.ts`, `shared/solver/evaluate.ts`, `shared/solver/solve.ts` (conflict-graph ordering, family-consolidation local search, multi-seed candidate ranking), and `shared/solver/repair.ts` (three genuinely distinct strategies: `direct_insertion`, `minimal_swap`, `local_reshuffle`).
  - Connecting structured engine explanations into Stage 2 Hall `InsightsPanel.tsx` and `hallLogic.ts`.
  - Writing 16 adversarial & property-based invariant tests (`src/test/solver-adversarial.test.ts`), full-pipeline 400-guest benchmarks (`src/test/solver-benchmark.test.ts`), and technical documentation (`docs/INTELLIGENCE_ENGINE.md`).
- **Verification:** Verified locally with `npm run typecheck`, `npm run lint`, `npm run test` (11 files, 72/72 passing), `npm run build`, and `backend` TypeScript + unit tests.

## 2026-12-20 — Stage 4: AWS Backend Deployment & Real Workflow Integration

- **Tool:** Google Antigravity (Gemini)
- **Used for:**
  - Upgrading `backend/statemachines/auto-seat.asl.json` and workflow Lambdas (`wf-validate-input.ts`, `wf-solve-seating.ts`, `wf-evaluate-plan.ts`, `wf-persist-result.ts`, `dynamodb.ts`) for real parallel multi-seed Step Functions `Map` execution and structured CloudWatch JSON logs.
  - Fixing two live AWS deployment bugs discovered via real CloudWatch/IAM testing: adding scoped `ApiAuthorizerInvokePermission` to `backend/template.yaml` and aliasing DynamoDB reserved keyword `#diagnostics` in `backend/src/lib/dynamodb.ts`.
  - Wiring real AWS Auto-seat workflow execution (session auth, wedding persistence, Step Functions dispatch/polling, DynamoDB plan reload) in `src/routes/HallPage.tsx`.
  - Writing and executing live AWS end-to-end acceptance tests (`backend/scripts/e2e-live-aws.mjs`) against the deployed `shaadisim-backend-prod` stack in `ap-south-1` and configuring `VITE_API_BASE_URL` on AWS Amplify Hosting (`https://shaadisim.amplify.app`).
- **Verification:** Verified live in `ap-south-1` across all 11 deployed Lambdas, both Step Functions Standard workflows (confirming 3 parallel `MapIterationStarted` branches in Step Functions execution history), DynamoDB persistence/OCC, CloudWatch structured logs, API Gateway CORS/401/403/409, and live Amplify frontend bundle verification.

## 2026-12-20 — Stage 5: Late RSVP Repair Complete Implementation & AWS Integration

- **Tool:** Google Antigravity (Gemini)
- **Used for:**
  - Extending `shared/solver/repair.ts` and `shared/domain/types.ts` with transparent `strategyAudit[]` reporting and capping Strategy B (`minimal_swap`) optional improving swaps at 1 so `direct_insertion`, `minimal_swap`, and `local_reshuffle` remain strictly distinct strategies.
  - Extending the deployed AWS backend (`late-rsvp.asl.json`, `wf-repair-rsvp.ts`, `wf-persist-result.ts`, `api-workflows.ts`, `api-plans.ts`, `dynamodb.ts`, `validation.ts`, `template.yaml`) with `commitMode: 'preview'` (`AWAITING_SELECTION`) and `POST /weddings/{weddingId}/executions/{executionId}/commit` with OCC, `Idempotency-Key`, and independent `evaluatePlan` re-validation (0 new Lambdas added).
  - Building the complete Stage 5 frontend Late RSVP workflow (`LateRsvpModal.tsx`, `LateRsvpModal.css`, `PlanVersionModal.tsx`, `HallPage.tsx` non-destructive preview banner & dock integration, and `src/api/client.ts` commit method).
  - Writing unit, integration, component, 400-guest repair benchmark (`src/test/late-rsvp.test.tsx`), backend handler tests (`backend/test/handlers.test.ts`), and the 12-point live AWS E2E verification suite (`backend/scripts/e2e-stage5-live-aws.mjs`).
- **Verification:** Verified locally with `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test` (12 test files, 81/81 tests passing), backend `typecheck` & `test` (7/7 passing), and verified live in AWS `ap-south-1` (`shaadisim-backend-prod`, `ShaadiSim-prod-LateRsvp` execution history, CloudWatch structured JSON logs, immutable Plan v1/v2 verification, and Amplify production deployment).

## 2026-12-20 — Stage 6: Final Experience, Chaos Simulator, Forward Plan Restore & Production Acceptance

- **Tool:** Google Antigravity (Gemini)
- **Used for:**
  - Implementing immutable forward plan restore (`POST /weddings/{weddingId}/plans/{version}/restore` on `ApiPlansFunction` with OCC, `Idempotency-Key`, independent `evaluatePlan` validation, and two-step confirmation in `PlanVersionModal.tsx` + `HallPage.tsx`).
  - Building the deterministic, extensible Chintu Chaos Simulator engine (`shared/solver/simulate.ts`, 8 wedding-domain scenarios reusing canonical `shared/solver/` with zero solver duplication) and the complete dark Control Room `/hall/sim` interface (`SimulatorPage.tsx`, `SimulatorPage.css`).
  - Upgrading the `/` landing page (`LandingPage.tsx`, `LandingPage.css`) into the complete 5-beat character-led interactive story sequence with scroll progress rail, AWS architecture strip, and full 8-character gallery; adding optional `dialogue` support to `CharacterFigure.tsx` and keyboard Tab focus trapping to `Modal.tsx`; updating `ArchitectureModal.tsx`.
  - Writing Stage 6 simulator, story, and restore tests (`src/test/stage6-simulator-story.test.tsx`), extending live AWS E2E verification (`backend/scripts/e2e-stage5-live-aws.mjs`), and creating final deliverables (`docs/SIMULATOR.md`, `WRITEUP.md`, `DEMO_SCRIPT.md`, plus updated `README.md` and `DECISIONS.md`).
- **Verification:** Verified locally with `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test` (13 test files, 90/90 tests passing), backend `typecheck` & `test` (7/7 passing), live AWS deployment (`shaadisim-backend-prod` `UPDATE_COMPLETE`), live AWS E2E suites (including live `POST .../plans/1/restore` → `v3` & CloudWatch JSON logs), and live Amplify production deployment verification (`https://shaadisim.amplify.app`).

## 2026-12-20 — Experimental Kinetic Typography Homepage Redesign (GSAP + ScrollTrigger)

- **Tool:** Google Antigravity (Gemini)
- **Used for:**
  - Installing `gsap` (`3.15.1`) and creating a centralised, reusable motion architecture in `src/motion/` (`easing.ts`, `motionConfig.ts`, `useReducedMotion.ts`, `useSplitText.ts`, `useScrollScene.ts`, `useMagnetic.ts`, `useParallax.ts`, `SplitText.tsx`, `MaskedText.tsx`, `MagneticButton.tsx`, `HorizontalScene.tsx`, `SectionTransition.tsx`, `ScrollProgress.tsx`, `CustomCursor.tsx`).
  - Upgrading `AppNav.tsx` / `AppNav.css` with zero-layout-shift fixed scroll transitions (`64px → 56px`, `#FBF7EF` at `0.96` opacity, `280ms`, centre-out hover underlines, dark-hero contrast mode).
  - Replacing the `/` homepage with a strictly character-free 8-Act experimental kinetic typography experience (`Act01Hero.tsx` through `Act08FinalCta.tsx`, `LandingPage.tsx`, `LandingPage.css`) while keeping `/hall`, `/hall/sim`, `src/characters/`, `shared/solver/`, and `backend/` completely intact.
  - Updating landing route/motion tests (`src/test/landing-motion.test.tsx`, `src/test/routes.test.tsx`, `src/test/stage6-simulator-story.test.tsx`, `src/test/setup.ts`) and performing headless Chrome visual inspection across `1440×900`, `1920×1080`, `1024×768`, and `390×844` viewports with zero console errors and zero horizontal overflow.
- **Verification:** Verified locally with `npm run typecheck`, `npm run lint` (0 errors, 0 warnings), `npm run build`, `npm run test` (14 test files, 93/93 passing), `npm --prefix backend run test` (7/7 passing), and headless Chrome screenshot inspection of all 8 Acts.

## Landing motion rebuild (2026-12-20)

- **OpenAI Codex** rebuilt the five interactive story beats and their landing-only motion, optimized the existing portraits with Sharp, added Lenis scrolling, and updated the route and accessibility checks. Existing character illustrations were reused.
- **OpenAI Codex** adjusted cursor contrast and resized Meera’s closing illustration after a visual review.

## Guided inner pages (2026-12-20)

- **OpenAI Codex** redesigned the Hall, Demo, Simulator, inner-page dialogs, and fallback states. It added scoped styling, revised the UI tests for the new controls, and checked screenshots and interactions in Chrome.

- **OpenAI Codex** implemented the local Hall print options, blueprint and seating lists, added committed-plan and privacy regression coverage, and checked the rendered print output in Chrome.

# ShaadiSim

> **"400 guests. One draught. Two uncles who will not share a table."**

ShaadiSim is an interactive Indian winter wedding seating planner built for Winter Hacks 2026. It helps wedding planners and families seat ~400 guests while respecting heater warmth, draught zones, wheelchair accessibility, keep-apart family constraints, and minimal-move late-RSVP repairs.

## Current Status: Production Ready — All 6 Stages Complete & Live on AWS (`ap-south-1`)

Live application: **https://shaadisim.amplify.app** (Demo mode: `https://shaadisim.amplify.app/hall?demo=1`, Chaos Simulator: `https://shaadisim.amplify.app/hall/sim`)

This repository delivers the complete ShaadiSim product:

- **Story-Driven Landing Page (`/`):** Hero composition (*"400 guests. One draught. Two uncles who will not share a table."*), fixed scroll progress rail, five interactive character-led story beats (Kamla Dadi, Balbir & Prakash Uncle, Farah, The Late Sharmas, Chintu), transparent AWS architecture strip, and full 8-character interactive cast gallery.
- **Shared Deterministic Intelligence Engine (`shared/domain/`, `shared/solver/` — see [docs/INTELLIGENCE_ENGINE.md](docs/INTELLIGENCE_ENGINE.md) & [docs/SIMULATOR.md](docs/SIMULATOR.md)):** Pure, zero-dependency TypeScript engine used identically by the browser Hall UI, Chaos Simulator, and AWS Lambda workflow functions:
  - Boundary input validation (`validateSolverInputs`) and configurable `WarmthPolicy` / `ScoringWeights` / `SearchBudget`
  - Data-driven `ConflictGraph` with keep-apart/keep-close deduplication, contradiction/dangling-reference detection, and keep-apart clique lower-bound proof
  - Dedicated feasibility analysis (`checkFeasibility`) separating `feasible`, `proven_infeasible`, `structural_conflict`, `incomplete_information`, and `search_budget_exhausted`
  - Configuration-driven environmental engine (`computeWarmthMap`) with per-zone contributions, data completeness, and interior aisle-obstruction checks
  - Independent evaluation (`evaluatePlan`) with audited Jain fairness, non-double-counted harmony, hard-violation score ceiling, and structured evidence-backed explainability (`explain.ts`)
  - Constraint-aware solver (`solveSeating`) with multi-seed candidate generation & deterministic ranking (`generateCandidatePlan`, `rankCandidates`, `solveMultiSeed`)
  - Three genuinely distinct Late RSVP repair strategies (`direct_insertion`, `minimal_swap`, `local_reshuffle`) + `bounded_rebalance` fallback
- **Frontend (`src/`):** React 19 + TypeScript (strict) + Vite (`dist/`), centralised design tokens (`src/design-system/`), shared accessible UI components (`src/components/`), character architecture (`src/characters/`), and wired transparent illustrations for Meera, Kamla Dadi, Balbir Uncle, Farah, Gupta ji, and The Late Sharmas (with accessible fallbacks for characters awaiting illustrations: Prakash Uncle and Chintu).
- **Stage 2 Interactive Wedding Hall (`/hall`, `/hall?demo=1`):**
  - Data-driven `1600×1000` SVG floor plan with Mandap, 40 memoised 10-seat circular tables (400 uniquely identified seats `T1-S1`..`T40-S10`), 6 aisle-adjacent wheelchair-accessible tables, central accessibility aisle, 4 scheduled heaters, entrance door, open side, hover context cards, zoom/fit controls, and an accessible HTML List View alternative.
  - Four interactive environmental overlays (**Warmth**, **Draught**, **Accessibility**, **Feuds**; Warmth & Draught active by default).
  - Guest Management panel with search, family dropdown, attribute filter chips (Elders, Wheelchair, Late RSVP, Unseated), collapsible family accordions with `seated/total` counts, HTML5 drag-and-drop placement, and keyboard-accessible Move modal (`M` shortcut).
  - Real-time manual seating validation via `shared/solver/evaluate.ts` (never silently violating hard constraints), Right Insights panel (**Rules**, **Score**, **Why?**, and docked **Meera Coach**), horizontal **Warmth Timeline** (7 PM–11 PM) driving Kamla Dadi's state, bounded immutable **Undo/Redo** (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`), and Hall Settings modal.
  - **Stage 5 & 6 Late RSVP Repair, Version History & Forward Restore:** Planners can add a late RSVP guest, review with advisory feasibility pre-check, invoke the deployed AWS Step Functions `ShaadiSim-prod-LateRsvp` workflow in `preview` mode, compare up to three genuine repair strategies (`Direct Insertion`, `Minimal Swap`, `Local Table Reshuffle`) with transparent `strategyAudit`, preview any alternative non-destructively on the SVG Hall canvas, explicitly commit the chosen option atomically (`Plan vN+1`), inspect immutable historical versions (`History (vN)`), and safely restore any historical version as a new immutable forward version (`POST /weddings/{weddingId}/plans/{version}/restore`, e.g. restoring `v1` while active is `v2` creates `v3` without mutating `v1` or `v2`).
- **Stage 6 Chintu Chaos Rehearsal Simulator (`/hall/sim` — see [docs/SIMULATOR.md](docs/SIMULATOR.md)):** Dark Control Room (`data-theme="night"`) sandbox executing 8 deterministic winter wedding disruption scenarios (`door-propped-open`, `heater-trips`, `late-family-rush`, `wheelchair-accessibility-arrival`, `feuding-uncles-clash`, `table-unavailable`, `compound-chaos`, `infeasible-crowd-surge`) on an isolated snapshot copy with Original / Disrupted / Repaired comparison, visual SVG floor map, ranked recovery candidates, and honest infeasibility detection.
- **AWS SAM Backend (`backend/`):** Deployed and verified live in `ap-south-1` (`shaadisim-backend-prod`, `backend/template.yaml`, `backend/Makefile`, `backend/samconfig.toml`):
  - **11 AWS Lambda functions** (`nodejs22.x`, `arm64`, `esbuild` minified bundles)
  - **API Gateway HTTP API v2** with 11 routes (including `POST /weddings/{weddingId}/executions/{executionId}/commit` and `POST /weddings/{weddingId}/plans/{version}/restore`), strict CORS, route throttling (`POST /sessions` at 5 RPS / 10 burst), and HS256 signed anonymous planner session JWTs (`POST /sessions` → `ApiSessionFunction` + `ApiAuthorizerFunction` backed by SSM Parameter Store `SecureString`)
  - **2 Step Functions Standard workflows** (`auto-seat.asl.json` with 3-way parallel `Map` state, and `late-rsvp.asl.json` with `preview`/`auto` branching) with 2-phase `STARTING`→`RUNNING` dispatch recovery and poll-time reconciliation
  - **Single-table Amazon DynamoDB (`PAY_PER_REQUEST`)** with optimistic concurrency control (`activePlanVersion`, `weddingRevision`), `ClientRequestToken` transaction safety, immutable `PLAN#v{N}` history, and TTL on staging/idempotency items

## Where AWS Fits

AWS responsibilities are cleanly separated (no Amplify Gen 2 backend resources):

- **AWS Amplify Hosting:** Frontend static hosting, HTTPS, SPA rewrite (`200` to `/index.html`), and GitHub continuous deployment from `main`
- **Amazon API Gateway (HTTP API v2):** Authenticated HTTP entry point exposed via `VITE_API_BASE_URL`
- **AWS Lambda (11 functions, `nodejs22.x` `arm64`):** Session auth/authorizer, wedding CRUD, workflow dispatch/reconciliation, and authoritative deterministic solver/repair tasks
- **AWS Step Functions (Standard):** Auditable multi-step Auto-seat and Late RSVP orchestration
- **Amazon DynamoDB (`PAY_PER_REQUEST`):** Single-table persistence for wedding layouts, guest rosters, immutable plan versions, idempotency claims, and workflow execution records
- **AWS SSM Parameter Store (`SecureString`, Standard tier):** Out-of-band storage for the HS256 session signing key

```mermaid
flowchart LR
  User["Planner Browser"] --> Amplify["AWS Amplify Hosting\n(React + Vite SPA)"]
  Amplify -- "VITE_API_BASE_URL" --> APIGW["API Gateway HTTP API v2\n+ Lambda Authorizer"]
  APIGW --> Session["ApiSessionFunction\n+ SSM SecureString"]
  APIGW --> Workflows["ApiWorkflowsFunction"]
  Workflows --> SFN["Step Functions Standard\n(Auto-Seat & Late RSVP)"]
  SFN --> WfLambdas["5 Workflow Task Lambdas\n(shared/solver)"]
  WfLambdas --> DDB["DynamoDB (PAY_PER_REQUEST)\nShaadiSimTable"]
  APIGW --> Plans["ApiWedding / ApiPlans"]
  Plans --> DDB
```

## Local Development

Prerequisites: Node.js 22+ (tested on Node `v24.22.1`), `npm`, and AWS SAM CLI `1.166+` for backend validation/build.

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`.

### Verification Commands

```bash
# Frontend + shared solver
npm run typecheck
npm run lint
npm run test
npm run build

# Backend (11 Lambdas + SAM template)
npm --prefix backend ci
npm --prefix backend run typecheck
npm --prefix backend run test
cd backend && sam validate --lint --template-file template.yaml --region ap-south-1
# Live AWS E2E acceptance suites (against deployed ap-south-1 API Gateway)
API_BASE_URL=https://mj6lxgzrth.execute-api.ap-south-1.amazonaws.com/prod \
  ORIGIN=https://shaadisim.amplify.app \
  node backend/scripts/e2e-live-aws.mjs

API_BASE_URL=https://mj6lxgzrth.execute-api.ap-south-1.amazonaws.com/prod \
  ORIGIN=https://shaadisim.amplify.app \
  node backend/scripts/e2e-stage5-live-aws.mjs
```

## AWS Backend Deployment (SAM in `ap-south-1`)

1. Provision the HS256 signing key out-of-band in SSM Parameter Store (`ap-south-1`) — never commit secrets:
   ```bash
   aws ssm put-parameter \
     --region ap-south-1 \
     --name /shaadisim/prod/session-signing-key \
     --type SecureString \
     --value "$(openssl rand -base64 32)"
   ```
2. Build and deploy the SAM stack (supplying your live Amplify HTTPS origin for `AllowedOrigins`):
   ```bash
   cd backend
   sam build --template-file template.yaml --parallel
   sam deploy --region ap-south-1 \
     --parameter-overrides "Stage=prod AllowedOrigins=https://<your-amplify-domain>,http://127.0.0.1:5173"
   ```
3. Copy the `HttpApiBaseUrl` stack output into AWS Amplify Hosting environment variable `VITE_API_BASE_URL` and redeploy the frontend.

## Execution Modes: Local Preview vs. Simulation vs. Authoritative AWS

- **Local Hall Previews:** Manual moves, drag-and-drop, warmth timeline scrubbing, and Rules/Score/Why? run synchronously in-browser using `shared/solver/evaluate.ts` with zero network latency.
- **Chaos Rehearsal Simulations (`/hall/sim`):** Run deterministically on an isolated deep-cloned snapshot in-browser (`shared/solver/simulate.ts`). Simulations are explicitly badged `SIMULATION ONLY` and never modify DynamoDB or active Hall state.
- **Authoritative AWS Workflows & Persisted Plans:** **Auto-seat (AWS)**, **Late RSVP Repair**, **Option Commit**, and **Forward Plan Restore** execute on AWS API Gateway + Lambda + Step Functions (`ShaadiSim-prod-AutoSeat`, `ShaadiSim-prod-LateRsvp`) and commit immutable `PLAN#v{N}` versions to DynamoDB (`ShaadiSim-prod`) with OCC and idempotency keys.

## Known Limitations (Honest)

- Prakash Uncle and Chintu single-expression illustrations have not been supplied in `src/assets/characters/` and render using the accessible monogram/expression fallback system until artwork is dropped into `src/assets/characters/{prakash-uncle,chintu}/{neutral,worried,happy}.(webp|png)`.
- Automated headless Chrome click-through on this macOS build host is restricted by local macOS Privacy & Security permissions (`DevToolsActivePort` `EPERM`); interactive UI journeys are verified via 90 automated Vitest + React Testing Library tests, live AWS execution is verified via `e2e-live-aws.mjs` & `e2e-stage5-live-aws.mjs`, and live Amplify HTTPS routes/bundles are verified via `curl` (see `DEMO_SCRIPT.md` for manual desktop browser walkthrough steps).
- Billing alarm/budget creation in AWS Billing & Cost Management should be confirmed by the project owner in AWS Settings.

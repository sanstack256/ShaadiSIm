# ShaadiSim

> **"400 guests. One draught. Two uncles who will not share a table."**

ShaadiSim is an interactive Indian winter wedding seating planner built for Winter Hacks 2026. It helps wedding planners and families seat ~400 guests while respecting heater warmth, draught zones, wheelchair accessibility, keep-apart family constraints, and minimal-move late-RSVP repairs.

## Current Status: Shared Solver, Character Illustrations & AWS SAM Backend Ready

This repository now includes:

- **Frontend (`src/`):** React 19 + TypeScript (strict) + Vite (`dist/`), centralised design tokens (`src/design-system/`), shared accessible UI components (`src/components/`), route shells (`/`, `/hall`, `/hall?demo=1`, `/hall/sim`, `*` 404), and wired transparent character illustrations for Meera, Balbir Uncle, Gupta ji, and The Late Sharmas (with graceful fallbacks for characters awaiting illustrations such as Kamla Dadi).
- **Shared Deterministic Solver (`shared/`):** Pure, framework-free TypeScript solver (`shared/domain/types.ts`, `shared/solver/{prng,warmth,evaluate,solve,repair,index}.ts`) used identically by local frontend previews and AWS Lambda functions:
  - Warmth & draught field computation with evening schedule support
  - Hard-constraint validation (capacity, wheelchair access, keep-apart pairs, elders away from draught)
  - Soft optimization (family cohesion, elder warmth, keep-close, Jain warm-table fairness)
  - Minimal-move Late RSVP repair returning up to 3 ranked options and plain-language move diffs
- **AWS SAM Backend (`backend/`):** Ready for `ap-south-1` deployment (`backend/template.yaml`, `backend/Makefile`, `backend/samconfig.toml`):
  - **11 AWS Lambda functions** (`nodejs22.x`, `arm64`, `esbuild` minified bundles)
  - **API Gateway HTTP API v2** with 9 routes, strict CORS, route throttling (`POST /sessions` at 5 RPS / 10 burst), and HS256 signed anonymous planner session JWTs (`POST /sessions` → `ApiSessionFunction` + `ApiAuthorizerFunction` backed by SSM Parameter Store `SecureString`)
  - **2 Step Functions Standard workflows** (`auto-seat.asl.json` and `late-rsvp.asl.json`, 13 states each) with 2-phase `STARTING`→`RUNNING` dispatch recovery and poll-time reconciliation
  - **Single-table Amazon DynamoDB (`PAY_PER_REQUEST`)** with optimistic concurrency control (`activePlanVersion`, `weddingRevision`), `ClientRequestToken` transaction safety, and TTL on staging/idempotency items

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
cd backend && sam build --template-file template.yaml --parallel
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

## Known Limitations (Honest)

- Kamla Dadi, Prakash Uncle, Farah, and Chintu character illustrations are not yet supplied in `src/assets/characters/` and currently display accessible fallback slots until added.
- Interactive Hall seating canvas UI controls (drag-and-drop tables, Auto-seat choreography, Late RSVP modal) and Stage 6 Simulator UI remain to be wired on top of the implemented `shared/solver` and `SeatingExecutionService` boundary.
- Live AWS SAM stack deployment awaits active AWS project service activation and confirmation of the live Amplify HTTPS origin for CORS.

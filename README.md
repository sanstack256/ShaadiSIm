# ShaadiSim

> **"400 guests. One draught. Two uncles who will not share a table."**

ShaadiSim is an interactive Indian winter wedding seating planner built for Winter Hacks 2026. It helps wedding planners and families seat ~400 guests while respecting heater warmth, draught zones, wheelchair accessibility, keep-apart family constraints, and minimal-move late-RSVP repairs.

## Current Status: Stage 1 (Project Foundation, Design System & Amplify Hosting Setup)

This repository follows a six-stage implementation plan. **Stage 1** delivers:

- React 19 + TypeScript (strict) + Vite frontend architecture (`dist/` output)
- Centralised design-token system (`src/design-system/tokens.css` & `tokens.ts`): core warm/cold palette (`--coral`, `--frost`, `--blush`, `--ice`, `--coral-deep`), structural neutrals, dark simulator theme (`--night`, `--night-2`), fluid `clamp()` typography (`Fraunces`, `Inter`, `Kalam`), 4 px spacing scale, warm shadows, and reduced-motion-safe motion tokens
- Reusable character asset architecture (`src/characters/`) supporting all eight wedding characters (`Meera`, `Kamla Dadi`, `Balbir Uncle`, `Prakash Uncle`, `The Late Sharmas`, `Farah`, `Chintu`, `Gupta ji`) across `neutral`, `worried`, and `happy` expressions with Vite auto-discovery for transparent `.webp`/`.png` drop-ins and graceful missing-asset fallbacks
- Foundational shared components (`AppNav`, `Button`, `StatusChip`, `Card`, `Panel`, `Modal`, `Tooltip`, `ToastProvider`, `ProgressBar`, `ProgressRing`, `LoadingState`, `ErrorState`, `AppErrorBoundary`, `MeeraCoach`)
- Route shells for `/`, `/hall`, `/hall?demo=1`, `/hall/sim`, and `*` (404)
- Typed environment config (`VITE_API_BASE_URL`) and clean API client boundary (`src/api/client.ts`) with no hardcoded endpoints or fake responses
- AWS Amplify Hosting build specification (`amplify.yml`)

## Where AWS Fits

AWS responsibilities are intentionally separated across the six stages (no Amplify Gen 2 backend resources):

- **AWS Amplify Hosting** *(Stage 1)*: Frontend static hosting, HTTPS, SPA rewrite (`200` to `/index.html`), and GitHub continuous deployment from `main`
- **Amazon API Gateway** *(upcoming Stage 4)*: Backend HTTP entry point connected via `VITE_API_BASE_URL`
- **AWS Lambda** *(upcoming Stage 4)*: Authoritative deterministic seating solver and minimal-move repair compute
- **AWS Step Functions** *(upcoming Stage 5)*: Solve / validate / late-RSVP re-solve workflow orchestration
- **Amazon DynamoDB** *(upcoming Stage 4)*: On-demand persistence for guests, constraints, and plan versions

```mermaid
flowchart LR
  User["Planner Browser"] --> Amplify["AWS Amplify Hosting\n(Stage 1: React + Vite SPA)"]
  Amplify -. "VITE_API_BASE_URL\n(Stage 4)" .-> APIGW["Amazon API Gateway"]
  APIGW -.-> SFN["AWS Step Functions\n(Stage 5)"]
  SFN -.-> Lambda["AWS Lambda Solver\n(Stage 4)"]
  Lambda -.-> DDB["Amazon DynamoDB\n(Stage 4)"]
```

## Local Development

Prerequisites: Node.js 22+ (tested on Node `v24.22.1`) and `npm`.

```bash
npm ci
npm run dev
```

Open `http://localhost:5173`.

### Verification Commands

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## AWS Amplify Deployment

1. Build configuration lives in `amplify.yml` (`npm ci` with `.npm` and `node_modules` caching, `npm run build`, output directory `dist`).
2. Connect GitHub repository `https://github.com/sanstack256/ShaadiSIm` (branch `main`) to AWS Amplify Hosting in Region `ap-south-1`.
3. Configure the SPA rewrite rule in Amplify Hosting (`Rewrites and redirects`):
   - Source address: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`
   - Target address: `/index.html`
   - Type: `200 (Rewrite)`
4. Do not set `VITE_API_BASE_URL` until API Gateway is deployed in Stage 4.

## Known Limitations (Honest — Stage 1)

- Seating solver, 400-guest synthetic dataset, drag-and-drop table assignments, late-RSVP repair, backend AWS services (API Gateway, Lambda, Step Functions, DynamoDB), and Chaos Simulator logic belong to Stages 2–6 and are intentionally not fabricated in Stage 1.
- Individual transparent `.webp`/`.png` character illustrations have not yet been supplied in `src/assets/characters/`; the character component currently renders accessible fallback cards and will automatically display illustrations once dropped in.

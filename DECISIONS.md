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

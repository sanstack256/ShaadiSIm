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

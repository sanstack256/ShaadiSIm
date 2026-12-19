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

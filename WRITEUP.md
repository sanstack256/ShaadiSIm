# ShaadiSim — Winter Hacks 2026 Submission Writeup

> **"400 guests. One draught. Two uncles who will not share a table."**

## The Problem

Indian winter weddings routinely seat 350–400 guests across banquet halls heated by a handful of angeethi heaters while entrance doors swing open for the baraat and open banquet sides pull in cold winter air. Families and wedding planners juggle contradictory hard rules:
- **Elders (like Kamla Dadi)** cannot sit in cold draught zones.
- **Wheelchair users (like Farah)** require accessible tables along an unobstructed central aisle.
- **Keep-apart pairs (like Balbir Uncle and Prakash Uncle)** must never share a table.
- **Late RSVPs (like The Late Sharmas)** arrive right before dinner — and re-solving from scratch breaks carefully planned family tables.

Spreadsheets cannot evaluate thermal draughts, keep-apart graphs, wheelchair accessibility, and minimal-move late-RSVP repairs simultaneously.

## What We Built

**ShaadiSim** is a complete, production-deployed interactive winter wedding seating planner combining three cohesive experiences:

1. **Interactive Story Landing (`/`):** Introduces the wedding cast and five core seating constraints through character-led interactive scenes (`Kamla Dadi`, `Balbir & Prakash Uncle`, `Farah`, `The Late Sharmas`, and `Chintu`) with a scroll progress rail and transparent AWS architecture strip.
2. **The Interactive Wedding Hall (`/hall` and `/hall?demo=1`):**
   - Data-driven `1600×1000` SVG floor plan of 40 round 10-seat tables (**400 uniquely identified seats**), 6 aisle-adjacent wheelchair-accessible tables, central aisle, 4 scheduled heaters, entrance door, and open side — plus an accessible HTML List View alternative.
   - Four interactive overlays (**Warmth**, **Draught**, **Accessibility**, **Feuds**), a 7 PM–11 PM **Warmth Timeline** scrubber, drag-and-drop + keyboard-accessible seating (`M` shortcut), bounded immutable **Undo/Redo**, and a **Rules / Score / Why?** panel powered by real solver outputs.
   - **Authoritative AWS Auto-seat** and **Late RSVP Preview-then-Commit Repair** comparing up to three genuinely distinct strategies (**Direct Insertion**, **Minimal Swap**, **Local Table Reshuffle**) with transparent `strategyAudit`, non-destructive canvas preview, and immutable plan version history + safe forward restore (`v1 → new v3`).
3. **Chintu's Chaos Rehearsal Simulator (`/hall/sim`):** A dark Control Room sandbox running 8 deterministic winter wedding disruption scenarios (propped-open door, tripped heater, late family rush, wheelchair arrival, feuding uncles clash, table outage, compound chaos, and adversarial capacity overflow) side-by-side (`Original` vs. `Disrupted` vs. `Repaired`) without ever mutating saved wedding plans.

## Where AWS Fits

Every AWS component is live, load-bearing, and deployed via Infrastructure-as-Code (`backend/template.yaml` + `amplify.yml`) in `ap-south-1`:

- **AWS Amplify Hosting:** Serves the React 19 + TypeScript + Vite frontend over HTTPS with SPA 200 rewrites and continuous GitHub deployment (`https://shaadisim.amplify.app`).
- **Amazon API Gateway (HTTP API v2):** Exposes 11 authenticated routes with strict CORS, route throttling, and a Lambda `REQUEST` Authorizer (`ApiAuthorizerFunction`).
- **AWS Lambda (11 `nodejs22.x` `arm64` functions):** Runs server-side CSPRNG session signing (`ApiSessionFunction`), wedding CRUD (`ApiWeddingFunction`), workflow dispatch (`ApiWorkflowsFunction`), plan history / atomic commit / forward restore (`ApiPlansFunction`), and the 5 Step Functions solver/repair task handlers bundling the exact canonical `shared/solver/` TypeScript engine.
- **AWS Step Functions (Standard):** Orchestrates two real workflows — `ShaadiSim-prod-AutoSeat` (3-way parallel `Map` multi-seed solver fan-out + deterministic ranking + atomic commit) and `ShaadiSim-prod-LateRsvp` (feasibility check → 3-strategy repair → independent evaluation → `preview` staging or `auto` commit).
- **Amazon DynamoDB (`PAY_PER_REQUEST`):** Single-table persistence (`ShaadiSim-prod`) storing wedding layouts, guest rosters, execution records, 24h TTL staging/idempotency items, and immutable plan versions (`PLAN#v000001`, `PLAN#v000002`, …) protected by optimistic concurrency control and `TransactWriteItems`.
- **AWS SSM Parameter Store & CloudWatch:** Stores the HS256 session signing key out-of-band as a `SecureString` and captures structured JSON execution logs across all workflow stages.

## AI Tools Used

- **Google Antigravity (Gemini):** Used for architecture design, TypeScript/React/AWS SAM implementation, deterministic solver & chaos simulator algorithms, test suites, live AWS verification scripts, and documentation (see [AI_USAGE.md](AI_USAGE.md) for the full chronological log).
- All code, tests (90/90 passing across 13 suites), builds, SAM deployments, Step Functions histories, CloudWatch logs, and Amplify production routes were verified live.

# ShaadiSim — Demo Video Script (Target: ~2:40)

Use `https://shaadisim.amplify.app` (and `https://shaadisim.amplify.app/hall?demo=1` for the core seating workflow). Record on a 1440×900 desktop screen; keep AWS Management Console tabs signed in (hide account IDs if desired, never show credentials or SSM parameter values).

## Pre-Recording Reset Checklist

1. Open `https://shaadisim.amplify.app` in a clean browser window.
2. Open AWS Management Console (`ap-south-1`) tabs pre-loaded to:
   - AWS Amplify (`shaadisim` production app)
   - AWS Step Functions (`ShaadiSim-prod-AutoSeat` & `ShaadiSim-prod-LateRsvp`)
   - Amazon DynamoDB (`ShaadiSim-prod` table items)
3. Verify `GET https://mj6lxgzrth.execute-api.ap-south-1.amazonaws.com/prod/health` returns `{"status":"ok","region":"ap-south-1"}`.

---

## Shot List (2:40 Total)

### 1. The Problem & Story Hook (0:00 – 0:20)
- **Screen:** `https://shaadisim.amplify.app/`
- **Action:** Show the hero headline (*"400 guests. One draught. Two uncles who will not share a table."*) with Meera reacting on hover. Scroll quickly through Beat 1 (click **Move Dadi Near Heater**) and Beat 2 (click **Separate Across the Hall**), then click **Launch Demo Mode**.
- **Voiceover:** "Winter weddings in India mean 400 guests, one cold doorway draught, wheelchair aisles, and two uncles who cannot sit together. ShaadiSim solves the seating chart—and repairs it when families RSVP late."

### 2. The Interactive Hall & Live AWS Auto-seat (0:20 – 1:05)
- **Screen:** `https://shaadisim.amplify.app/hall?demo=1`
- **Action:**
  - Briefly scrub the **Warmth Timeline** (7 PM → 11 PM) to show Kamla Dadi's warmth status and draught overlay updating live.
  - Drag a guest onto an incompatible table to show hard-constraint rejection (toast + Meera worried), then click **Auto-seat (AWS)** in the bottom dock.
  - Show the live AWS execution status strip (`Submitting` → `Running` → `Succeeded (v1)`) and inspect the **Rules / Score / Why?** tabs (0 hard violations).
- **Voiceover:** "All 40 tables and 400 seats are live and constraint-checked. Clicking Auto-seat calls API Gateway and AWS Step Functions, running three seeded solver candidates in parallel in Lambda and saving immutable Plan v1 in DynamoDB."

### 3. Late RSVP Minimal-Move Repair & Version History (1:05 – 1:50)
- **Screen:** Still on `/hall?demo=1` (now showing `Plan v1`)
- **Action:**
  - Click **Late RSVP Repair** in the bottom dock.
  - Enter a late Sharma elder (e.g. *Mausaji Harish Sharma*, toggle `Elder` + `Prefer warm table`, mark keep-apart from Balbir Uncle), click **Review Late Guest** → **Calculate Repair Options (AWS)**.
  - Show the returned ranked strategies (**Direct Insertion**, **Minimal Swap**, **Local Table Reshuffle**) and the **Strategy transparency log**.
  - Click **Preview on Hall Canvas** to show the `Preview Only · Unsaved` banner and highlighted moved tables, then click **Confirm & Commit** → `Plan v2` appears.
  - Briefly open **History (v2)** to show immutable `Plan v1` and `Plan v2` with safe forward **Restore as v3**.
- **Voiceover:** "When a family RSVPs late, ShaadiSim doesn't scramble 400 guests. Our Late RSVP Step Functions workflow compares three distinct minimal-move strategies, previews changes non-destructively on the floor plan, and commits Plan v2 atomically while keeping v1 immutable."

### 4. Chintu's Chaos Simulator (1:50 – 2:10)
- **Screen:** Click **Simulator** → `https://shaadisim.amplify.app/hall/sim`
- **Action:** Select **Chintu Compound Chaos** (Heater + Draught + Late Guests) and click **Run Chaos Simulation**. Toggle between **Disrupted** and **Repaired** tabs to show violations cleared to 0 inside the isolated sandbox.
- **Voiceover:** "Before dinner starts, planners can rehearse worst-case chaos—tripped heaters, propped-open doors, and table spills—in Chintu's isolated Control Room without touching their saved plan."

### 5. Real AWS Architecture on Screen (2:10 – 2:32)
- **Screen:** Switch briefly to AWS Console (`ap-south-1`):
  - Step Functions `ShaadiSim-prod-AutoSeat` visual graph showing the 3-way parallel `Map` state succeeded.
  - Step Functions `ShaadiSim-prod-LateRsvp` graph showing `IsCommitModePreview` → `StageRepairOptions` → `LateRsvpAwaitingSelection`.
  - DynamoDB `ShaadiSim-prod` showing `META`, `GUESTS`, `PLAN#v000001`, `PLAN#v000002`.
  - Amplify Hosting live URL `https://shaadisim.amplify.app`.
- **Voiceover:** "Everything runs live in `ap-south-1` on AWS Amplify, API Gateway HTTP API v2, 11 arm64 Lambda functions, two Step Functions Standard workflows, DynamoDB on-demand with optimistic concurrency, and CloudWatch."

### 6. Wrap-Up (2:32 – 2:40)
- **Screen:** Return to `/hall?demo=1` showing a valid, warm, happy seating plan.
- **Voiceover:** "ShaadiSim—built for families and wedding planners so Dadi stays warm, the uncles stay apart, and late RSVPs never ruin dinner."

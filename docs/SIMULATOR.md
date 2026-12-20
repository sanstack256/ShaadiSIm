# ShaadiSim Chaos Rehearsal Simulator (`shared/solver/simulate.ts` & `/hall/sim`)

The Chaos Rehearsal Simulator lets wedding planners stress-test a valid 40-table / 400-seat plan against unexpected winter wedding disruptions inside a completely isolated dark Control Room sandbox (`data-theme="night"`).

## Isolation & Safety Guarantees

- **Strict Immutability:** `runChaosSimulation` deep-clones `basePlan`, `guests`, `tables`, and `zones` before applying any disruption. The original baseline plan is never mutated.
- **No Side Effects on Saved Plans:** Running simulations never calls DynamoDB, never increments persisted plan versions, and never alters manual seating state in `/hall`.
- **Honest Infeasibility:** Every candidate repair is independently checked via `evaluatePlan`. If `hardViolationCount > 0`, the simulator refuses to declare recovery (`recovered: false`, `bestRepair: null`) and surfaces exact `checkFeasibility` shortage diagnostics.
- **Canonical Engine Reuse:** Reuses `computeWarmthMap`, `checkFeasibility`, `evaluatePlan`, `repairLateRsvp`, and bounded `solveSeating` directly from `shared/solver/` — zero duplicated constraint or solver logic.

## Built-in Deterministic Scenarios (`BUILTIN_SIMULATOR_SCENARIOS`)

| # | Scenario ID | Category | Focus Character | Domain Mutation |
|---|---|---|---|---|
| 1 | `door-propped-open` | `environment` | Kamla Dadi | Expands entrance draught polygon inward (`x ≤ 640, y ≥ 340`) at `strength: 1.0`. |
| 2 | `heater-trips` | `environment` | Kamla Dadi | Sets primary heater `h1` strength to `0%`, degrading nearby table warmth. |
| 3 | `late-family-rush` | `late_arrival` | The Late Sharmas | Adds 4 unseated late-RSVP relatives (including 1 elder needing warmth + 1 keep-apart pair). |
| 4 | `wheelchair-accessibility-arrival` | `accessibility` | Farah | Adds a wheelchair-requiring late arrival needing an accessible aisle table. |
| 5 | `feuding-uncles-clash` | `conflict` | Balbir Uncle | Moves one keep-apart rival onto the other's table, triggering a real `KEEP_APART` hard violation. |
| 6 | `table-unavailable` | `capacity` | Gupta ji | Removes an occupied non-accessible table from `tables` and unseats its occupants. |
| 7 | `compound-chaos` | `compound` | Chintu | Simultaneously trips heater `h1`, intensifies entrance draught, and adds 3 late guests. |
| 8 | `infeasible-crowd-surge` | `capacity` | Gupta ji | Adds unannounced guests exceeding total 400-seat capacity to verify honest infeasibility reporting. |

## Adding Custom Scenarios

New scenarios plug into `runChaosSimulation` without editing engine internals by implementing `SimulatorScenarioDefinition` from `shared/solver/simulate.ts`:

```ts
import { runChaosSimulation, type SimulatorScenarioDefinition } from './shared/solver';

const myScenario: SimulatorScenarioDefinition = {
  id: 'custom-scenario',
  title: 'Custom Disruption',
  shortLabel: 'Custom',
  category: 'environment',
  characterId: 'chintu',
  summary: 'Describe the domain disruption.',
  triggerDescription: 'Exact mutation applied to isolated copy.',
  expectedBehavior: 'Expected violation and repair behavior.',
  successCriteria: '0 hard violations.',
  apply: ({ basePlan, guests, tables, zones }) => {
    // Return isolated mutated copies only
    return {
      nextGuests: guests,
      nextTables: tables,
      nextZones: zones,
      disruptedPlan: basePlan,
      addedGuests: [],
      removedGuestIds: [],
      affectedGuestIds: [],
      affectedTableIds: [],
      mutationSummary: 'Mutation applied.',
    };
  },
};
```

## Measured Performance (40 Tables / 400-Seat Venue, Node.js)

Measured in `src/test/stage6-simulator-story.test.tsx`:
- `door-propped-open`: `15.05 ms` (recovered)
- `heater-trips`: `23.34 ms` (recovered)
- `late-family-rush`: `15.77 ms` (recovered)
- `wheelchair-accessibility-arrival`: `13.64 ms` (recovered)
- `feuding-uncles-clash`: `9.88 ms` (recovered)
- `table-unavailable`: `9.10 ms` (recovered)
- `compound-chaos`: `9.13 ms` (recovered)
- `infeasible-crowd-surge`: `5.14 ms` (honestly reported infeasible)

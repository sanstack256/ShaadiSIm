# ShaadiSim: Complete Experience & Design Plan

> "400 guests. One draught. Two uncles who will not share a table."

This is the build spec for the **experience layer** (landing story, the Hall, the solve/repair flows). Phase 2, "the clever simulator", plugs into the hooks defined in section 14. Items are tagged **[P0]** must ship, **[P1]** makes it win, **[P2]** polish. Follow the cut rules in `AGENTS.md`: nothing in P1/P2 may endanger a working, deployed P0.

---

## 1. Concept and core promise

**You are Meera's assistant planner. It is the evening of the Sharma-Verma winter wedding. 400 guests arrive in a few hours. Seat everyone without a single family war, a single shivering grandmother, or a single blocked wheelchair.**

ShaadiSim is three things in one:

| Layer | What the user feels | What it really is |
|---|---|---|
| **Story** (scroll landing) | "Ha, I know these people." | Teaches each constraint through a character, by doing |
| **Hall** (interactive planner) | "I'm in control, and it's helping me." | Seating canvas + constraint solver + live score |
| **Simulator** (phase 2) | "It saw that coming." | Chaos rehearsal that predicts failures and recommends the best fix |

### The anti-boredom / anti-confusion contract (applies to every screen)

1. **One primary action per screen**, always visually dominant (coral, largest, centred in its zone).
2. **3 / 30 / 180 rule:** the user understands the product in **3 seconds** (hero), touches something in **30 seconds** (first beat), and gets a "wow" in **3 minutes** (auto-seat + late RSVP repair).
3. **Meera is always there** (corner of every screen) and speaks only when useful.
4. **A "Next:" chip** is always visible telling the user the single best next step.
5. **Nothing is a dead end:** every state (empty, loading, error, impossible) has a character, a plain-language reason and an action button.
6. **Everything is undoable** (Ctrl/Cmd+Z) and the tutorial is always skippable.
7. **Reward every success** in under 400 ms (a glow, a tick, a Dadi smile). Never let an action pass silently.
8. **Idle ladder** (resets on any input):

| Idle time | Response |
|---|---|
| 5 s | The primary control does a soft pulse ring (coral, 1.2 s, 2 repeats) |
| 10 s | Meera shows a one-line hint bubble |
| 20 s | A ghost cursor demonstrates the action once |
| 40 s | Meera offers "Want me to do this one for you?" button |

---

## 2. Character-to-feature map

All eight characters have a job. No decorative cameos.

| Character | Job in the product | Where they appear |
|---|---|---|
| **Meera** | Guide / narrator / coach | Fixed corner on every screen; coach marks; hints; results summaries |
| **Kamla Dadi** | **Warmth** and draught rule; the "warmth timeline" | Story beat 1; draught overlay; evening warmth timeline; her seat is the hero demo of "elders never in the draught" |
| **Balbir Uncle** | Keep-apart rule (half) | Story beat 2; feud tether; conflict highlights |
| **Prakash Uncle** | Keep-apart rule (other half) | Same as Balbir. Always shown as a pair |
| **The Late Sharmas** | Late-RSVP repair | Story beat 4; "Late RSVP" button flow; doorway animation |
| **Farah** | Accessibility and aisle plan | Story beat 3; "Aisle view" overlay; wheelchair clearance checks |
| **Chintu** | Chaos rehearsal (phase 2) | Teaser at end of story; simulator events; the "Chaos" button |
| **Gupta ji** | Loading screens and errors | Solver progress, route transitions, error states, empty states |

**Expression system.** Each character has 3 states, matching your illustrations: `neutral`, `worried`, `happy`. Expression is **driven by app state**, not by time:

| App state | Meera | Others |
|---|---|---|
| Idle, nothing wrong | neutral | neutral |
| Constraint violated / infeasible / error | worried | worried (the affected character) |
| Success, all rules OK, score up | happy | happy |

Swap expressions with a 120 ms cross-fade plus a 4 px "pop" (scale 1 to 1.04 to 1).

---

## 3. Information architecture

| Route | Purpose |
|---|---|
| `/` | Scroll story landing (Acts 0 to 1) |
| `/hall` | The planner app (Acts 2 to 4) |
| `/hall?demo=1` | Demo mode: loads the seed wedding, skips tutorial, shows reset button. **Used for the video.** |
| `/hall/sim` | Phase 2 simulator ("Control Room" theme) |
| "How it works" drawer | Architecture + AWS services (overlay, not a route) |

**Journey:** Landing hero, then the 5 story beats, then Gupta ji loading transition, then the Hall (Meera's 3 coach marks), then **Auto-seat**, then **Late RSVP**, then (phase 2) **Chaos Rehearsal**.

A **progress stepper** (top bar, centre) shows: `Meet the guests · Plan the hall · Auto-seat · Late RSVP · Rehearse` so the user always knows where they are.

---

## 4. Design tokens

### 4.1 Colour

Your palette, sampled exactly from the screenshot, plus neutrals and text shades derived for readability. The illustration backgrounds are `#FBF7EF`, so the page cream matches them and the characters sit on it seamlessly.

**Core palette (yours):**

| Token | Hex | Role |
|---|---|---|
| `--coral` | `#FF666D` | **Warmth.** Primary buttons, warm tables, heaters, success glow |
| `--frost` | `#1CFFFF` | **Cold air / draught.** Wind streaks, cold zones, glow on dark UI |
| `--blush` | `#FBBEBF` | Soft warm fills, hover backgrounds, family badges |
| `--ice` | `#B5F5F4` | Soft cold fills, draught zone shading, info chips |
| `--coral-deep` | `#D3575B` | Violations, pressed states, borders on warm elements |

**Derived (needed for accessibility and structure):**

| Token | Hex | Role |
|---|---|---|
| `--cream` | `#FBF7EF` | Page background (matches illustrations) |
| `--paper` | `#FFFDF8` | Cards, panels |
| `--cream-2` | `#F3EBDD` | Subtle sections, input backgrounds, dividers |
| `--ink` | `#2B1A1C` | Primary text, **text on coral** (5.8:1) |
| `--ink-soft` | `#6B5558` | Secondary text |
| `--coral-700` | `#A8363B` | Coral text/links on cream (6:1) |
| `--frost-700` | `#066A70` | Cyan text/icons/focus ring on cream (5.9:1) |
| `--night` | `#12171C` | Dark "Control Room" background (phase 2, lights-dim) |
| `--night-2` | `#1B222A` | Dark panels |

**The colour language (the key idea, and it is the product's logic):**

> **Coral = warm = good. Cyan = cold = draught.** The map literally shows warmth against cold. Users learn the whole problem from colour alone.

Rules:
- **Never white text on palette colours.** Use `--ink` (white on coral is only 2.9:1).
- **Never cyan text on cream.** Use `--frost-700`. Bright `--frost` is for glows, strokes and fills, or text on `--night`.
- **Status is never colour-only.** Valid = coral-pale fill + check icon. Violation = `--coral-deep` + cross icon + diagonal hatch pattern + shake. Cold risk = cyan + snowflake icon.
- Max 2 accent colours visible per component.

### 4.2 Typography

| Role | Font | Notes |
|---|---|---|
| Display | **Fraunces** (variable, soft + wonk axes on) | Warm, wedding-invitation feel. Weight 600 to 800 |
| UI / body | **Inter** | Tabular numbers on for scores |
| Annotations (Meera's notes, tags) | **Kalam** | Handwritten; supports Devanagari for Hindi flavour |

Fluid scale (`clamp`), ratio about 1.25:

| Token | Size | Line-height | Use |
|---|---|---|---|
| `--t-hero` | `clamp(2.75rem, 1.5rem + 5vw, 6rem)` | 1.02 | Hero headline |
| `--t-h1` | `clamp(2.25rem, 1.5rem + 3vw, 4rem)` | 1.08 | Section titles |
| `--t-h2` | `clamp(1.5rem, 1.2rem + 1.2vw, 2.25rem)` | 1.15 | Panel titles |
| `--t-h3` | 1.25rem | 1.3 | Card titles |
| `--t-body` | 1rem (16px) | 1.55 | Body |
| `--t-small` | 0.875rem | 1.45 | Labels, chips |
| `--t-micro` | 0.75rem | 1.3 | Seat initials, axis labels |
| `--t-note` | 1.125rem (Kalam) | 1.3 | Meera notes |

Headline max-width `14ch` per line cluster; body max-width `62ch`.

### 4.3 Spacing, radius, elevation

- **Base unit 4 px.** Scale: `4, 8, 12, 16, 24, 32, 48, 64, 96, 128`.
- Section vertical padding: `128px` desktop / `64px` mobile.
- Card padding: `24px` (compact `16px`). Gap between cards: `24px`.
- Radii: chip `8`, button `14`, card `20`, panel `24`, pill `999`.
- Shadows (warm, never grey):
  - `--sh-1: 0 1px 2px rgba(43,26,28,.08)`
  - `--sh-2: 0 6px 20px rgba(43,26,28,.10)` (cards)
  - `--sh-3: 0 16px 48px rgba(43,26,28,.16)` (modals, dock)
  - `--glow-warm: 0 0 32px rgba(255,102,109,.45)`
  - `--glow-cold: 0 0 32px rgba(28,255,255,.5)` (dark theme)
- Borders: `1px solid rgba(43,26,28,.10)`.
- Texture: SVG paper-grain overlay on `--cream`, **4% opacity**, no repeat cost (single inline filter).

### 4.4 Layout grid

- Container max **1200 px**, gutters **24 px** (16 px mobile).
- 12-column grid desktop, 8 tablet, 4 mobile.
- Breakpoints: `480 / 768 / 1100 / 1440`.
- **Desktop-first** (the demo is a desktop screen recording). The Hall is usable on tablet; on phones it falls back to a **list view** plus a pannable canvas.

### 4.5 Motion tokens

| Token | Value |
|---|---|
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` (default for entrances) |
| `--ease-in` | `cubic-bezier(0.64, 0, 0.78, 0)` (exits) |
| `--ease-inout` | `cubic-bezier(0.65, 0, 0.35, 1)` (moves, morphs) |
| `--spring` | stiffness 260, damping 22, mass 1 (characters, popovers) |
| `--d-micro` | 120 ms (hover, press, expression swap) |
| `--d-small` | 200 ms (chips, tooltips) |
| `--d-med` | 320 ms (panels, cards) |
| `--d-large` | 560 ms (scene elements) |
| `--d-scene` | 900 ms (route and act transitions) |

**Rules:** animate only `transform` and `opacity`. Exits are about 60% of the entrance duration. Stagger 40 ms for cards, 12 ms for guests (capped at 600 ms total). **`prefers-reduced-motion`:** replace all movement with a 120 ms fade, remove parallax, particles and petals, keep colour feedback.

---

## 5. Global components

### 5.1 Meera, the persistent coach **[P0]**

- **Position:** fixed, **bottom-right**, `24px` from edges. Avatar `112px` tall (desktop), `88px` (mobile), cropped at the waist, with the lanyard tag visible. In the Hall she docks to the bottom of the right panel (so she never covers the canvas).
- **Speech bubble:** `paper` background, `--sh-2`, radius 20, padding `12px 16px`, Kalam 18px, **max-width 280px**, tail pointing at her, opens to the left/up. One or two sentences only. Optional single action button (`Show me`, `Do it for me`).
- **Entrance:** slides up 24 px + fades (320 ms, spring). **Exit:** fades and drops 8 px (200 ms). Auto-dismiss after `4 s + 0.06 s per character`, pausing on hover.
- **Idle life:** gentle float `translateY(±3px)`, 3.2 s loop. Expression follows app state (section 2).
- **Click her** to open the "Help" menu: Replay tutorial, What do I do next?, Mute hints, Skip story.
- **Accessibility:** bubble is an `aria-live="polite"` region.
- **Message queue:** max one bubble at a time; newer high-priority messages (errors) replace lower ones (hints).

### 5.2 Buttons

| Type | Spec |
|---|---|
| **Primary** | `--coral` bg, `--ink` text, height `48px`, padding `0 24px`, radius 14, Inter 600 16px, `--sh-2` |
| Secondary | `--paper` bg, 1px ink border (10%), `--ink` text |
| Ghost | transparent, `--coral-700` text, underline on hover |
| Danger | `--coral-deep` bg, `--ink` text, always with an icon |

States: **hover** lift `translateY(-2px)` + brighter coral (`#FF8086`) + `--sh-3` in 120 ms; **active** `translateY(0) scale(.98)`; **focus-visible** `3px solid --frost-700`, offset 2px; **disabled** 45% opacity with a tooltip explaining *why* it's disabled; **loading** label swaps to a spinner, width locked so the layout doesn't jump. Min touch target 44 px.

### 5.3 Chips, tooltips, modals

- **Chips:** height 28, padding `0 12px`, radius 8, Inter 600 13px. Types: Elder (blush + shawl icon), Wheelchair (ice + icon), Feud (coral-deep outline), Late (coral fill), Cold (ice + snowflake).
- **Tooltips:** `--ink` bg, cream text, radius 10, padding `8px 12px`, appear after 400 ms, fade 120 ms.
- **Modals:** centred, max-width 560, padding 32, radius 24, `--sh-3`, backdrop `rgba(43,26,28,.45)` + 6 px blur. **In:** scale .96 to 1 + fade (320 ms, spring). **Out:** scale 1 to .98 + fade (200 ms). Focus trapped, Esc closes.

### 5.4 Toasts

Bottom-centre, above the dock, `paper` card with a character mini-icon (32 px). Slide up 16 px + fade in 200 ms, stay 3.5 s, fade out 160 ms. Max 2 stacked.

### 5.5 Page transition: "the pallu wipe" **[P1]**

Between `/` and `/hall`: a **coral shawl-edge shape** (scalloped bottom edge, SVG mask) sweeps up the viewport in 560 ms (`--ease-inout`), covers the screen, **Gupta ji** pops into the middle ("Gupta ji is counting plates...") for a minimum of 900 ms (or until data is ready), then the wipe continues upward to reveal the Hall (560 ms). Reduced motion: simple 200 ms cross-fade, Gupta ji static.

---

## 6. Act 0 and 1: The Landing Story (`/`)

### 6.1 Global scroll behaviour **[P1]**

- Native scroll (no hijacking). Use **Framer Motion** `useScroll` + CSS `position: sticky` for pinned sequences, which means fewer dependencies and less risk than a scroll-jacking library.
- **Scroll progress rail:** fixed left edge, 3 px line (ice), filled portion coral, with 5 dots (8 px, active 12 px, coral). Dots are clickable.
- **"Skip story, open the Hall"** ghost link fixed top-right at all times.
- Sticky top nav (height 64) is transparent at the top and gains `paper` bg + `--sh-1` after 40 px of scroll (200 ms).

### 6.2 Hero (100vh) **[P0]**

```
┌────────────────────────────────────────────────────────────────┐
│ ShaadiSim ❄                                      Skip story →  │ 64px nav
│                                                                │
│  [chip: Winter Hacks 2026]                                     │
│  400 guests.                          ┌───────────────┐        │
│  One draught.                         │   MEERA       │        │
│  Two uncles who                       │  (neutral,    │        │
│  will not share                       │   clipboard,  │        │
│  a table.                             │   ~560px tall)│        │
│                                       └───────────────┘        │
│  Seat the wedding before the baraat arrives.                   │
│  [ Start the wedding → ]   See how it works ↓                  │
│  ─────────────── cold wind streaks drifting across ─────────── │
└────────────────────────────────────────────────────────────────┘
```

- **Layout:** text in columns 1 to 7, Meera in columns 8 to 12, vertically centred, headline top about 22vh. Left padding `max(24px, 6vw)`.
- **Background layers (parallax on scroll):**
  1. Far: faint floor-plan line-art of the hall, ink at 6% opacity, moves `-0.1 × scroll`.
  2. Mid: 4 to 5 **cyan wind streaks** (SVG curved paths, stroke `--ice`, 3 px, round caps) that loop left-to-right in 8 to 12 s, each with its own offset. Streaks **bend around Meera's silhouette**.
  3. Near: Meera, `-0.03 × scroll`.
  4. A soft **coral radial glow** (`--blush` at 50%, 600 px) behind Meera.
- **Entrance (total about 1.4 s, on load):**

| Time | Element | Effect |
|---|---|---|
| 0 ms | Background | Fade in 300 ms |
| 150 ms | Headline | Word-by-word rise `y 24 to 0` + fade, 60 ms stagger |
| 500 ms | Meera | Slides in `x 60 to 0` + fade, spring |
| 700 ms | Wind streaks | Draw-on via `stroke-dashoffset`, 600 ms |
| 900 ms | CTA | Pop `scale .96 to 1`, fade |
| 1200 ms | Sub-link and chips | Fade |

- **Interactions:** hovering the CTA switches Meera to **happy** (clipboard hug). If the user does nothing for 20 s she switches to **worried** and says "The guests are arriving..." (a gentle nudge). The scroll hint chevron appears after 4 s and bobs `±6px`.
- Headline: Fraunces 800, `--ink`; the words "One draught" in `--frost-700`, "two uncles" underlined with a hand-drawn coral squiggle that draws on (400 ms).

### 6.3 Cast beats (pinned, 5 beats) **[P0 for beats 1 and 2; P1 for the rest]**

**Structure:** a section `height: 500vh` containing a `position: sticky; top: 0; height: 100vh` stage. Each beat owns `100vh` of scroll.

```
┌────────────────────────────────────────────────────────────────┐
│ ● ○ ○ ○ ○   (progress dots, left)                              │
│   BEAT TITLE (Fraunces h1)           ┌──────────────────────┐  │
│   1–2 lines of copy                  │  MINI INTERACTIVE    │  │
│   [chips: rule it teaches]           │  SCENE (520×420)     │  │
│                                      │  character + props   │  │
│   "Try it →" prompt                  └──────────────────────┘  │
└────────────────────────────────────────────────────────────────┘
```

- Left column (cols 1 to 5): copy. Right column (cols 6 to 12): a `paper` card, `520×420` max, radius 24, `--sh-2`, containing the mini scene.
- **Beat transitions (about 320 ms):** copy cross-fades while sliding `x ∓40`; the scene card content swaps with the character entering on a spring from `x +48`, the outgoing character exits `x -32` and fades. The card itself never moves, which gives a stable anchor.
- **Teach-by-doing rule:** every beat has a **15-second** interaction that auto-completes if ignored (ghost cursor demonstrates after 5 s; Meera hints at 8 s). Completion triggers a happy expression + the "rule learned" chip lights up. Scrolling on is always allowed.

| # | Character | Title | Interaction | Success feedback |
|---|---|---|---|---|
| 1 | **Kamla Dadi** | "Dadi can feel a draught from three rooms away." | A tiny hall with a cyan wind stream from a door. Drag Dadi's chair. In the wind: she's **worried** (shivering lines), the wind streaks curve toward her. Near the heater: she turns **happy**, a coral glow blooms, the hot-water bottle gleams | Chip "Elders stay warm" lights up. Warm halo pulses once (600 ms) |
| 2 | **Balbir and Prakash Uncle** | "Some seating charts are really peace treaties." | Two uncles joined by a thin tether. Drag both to the same table: the tether turns coral-deep, vibrates, a spark pops, Balbir's moustache twitches (worried), Prakash drops the samosa. Separate them: tether relaxes into a dashed line | Chip "Keep apart" lights up. Prakash: happy belly laugh |
| 3 | **Farah** | "A seating plan is also a route." | A table row with a ghost aisle strip. Place a chair in the aisle: the clearance strip turns hatched coral-deep and Farah gives a pointed look. Clear it: a dotted **path** draws from the door to her seat; she grins | Chip "Clear aisles" lights up |
| 4 | **The Late Sharmas** | "Then the RSVP arrives at 7:58 PM." | The hall is full. The Sharmas appear frozen in the doorway (worried). Press **Add them**: ripple of **3 guests** gently sliding to make room, the Sharmas wave happily | Chip "Late RSVP repair" lights up. Counter "3 moved, 0 broken" |
| 5 | **Chintu** *(teaser)* | "And then there's Chintu." | Chintu tugs a balloon; the balloon floats into a heater / knocks a chair out of the aisle. A "Rehearse the chaos" teaser | Chip "Chaos rehearsal (coming up)". Leads into the CTA |

### 6.4 "Under the hood" strip **[P1]**

Short band (padding 96): three icon cards, `Rules → Solver → Repair`, each with a 6-second looping SVG micro-animation (guests as dots find seats). Below, an AWS row: Amplify, API Gateway, Lambda, Step Functions, DynamoDB, with one line each on what it does. **This gives judges the AWS story without needing to hunt for it.**

### 6.5 Final CTA **[P0]**

Full-width band on `--blush`, centred Meera (happy), headline "Ready? The baraat is 2 hours away.", big primary button **Open the Hall**. On enter: button pulses once; Meera does a happy pop.

---

## 7. Act 2: The Hall (`/hall`)

### 7.1 Layout (desktop 1440×900)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ ShaadiSim ❄    ● Plan ─ ○ Auto-seat ─ ○ Late RSVP ─ ○ Rehearse   ◔ 82  ⚙  │ top bar 64px
├────────────┬────────────────────────────────────────────┬───────────────────┤
│ GUESTS     │   [Next: Press Auto-seat ➜]  (chip)        │ RULES  SCORE  WHY │ tabs
│ search     │                                            │ ✓ Elders warm     │
│ [filters]  │      ┌──── MANDAP (stage) ────┐            │ ✓ Keep apart      │
│ ▸ Sharma   │                                            │ ✓ Aisles clear    │
│ ▸ Verma    │   ○ ○ ○ ○     aisle     ○ ○ ○ ○           │ ✓ Capacity        │
│ ▸ Gupta    │   ○ ○ ○ ○    (Farah's   ○ ○ ○ ○           │                   │
│ ▸ ...      │   ○ ○ ○ ○     lane)     ○ ○ ○ ○           │  Score ring 82/100│
│  (320px)   │   ○ ○ ○ ○               ○ ○ ○ ○           │                   │
│            │ ❄door                     ❄ open side      │  Meera (docked)   │
│            │          [ Auto-seat ] [Undo] [Late RSVP]  │   (340px)         │
│            │   ◷ warmth timeline  ───●───────  7pm→11pm │                   │
└────────────┴────────────────────────────────────────────┴───────────────────┘
```

| Zone | Size / position | Padding | Notes |
|---|---|---|---|
| Top bar | `64px`, sticky, `paper`, `--sh-1` | `0 24px` | Logo left, stepper centre, score ring (40px) + settings right |
| Left panel (guests) | `320px`, full height | `16px`, section gap `16px` | Collapses to `56px` rail below 1280 px |
| Canvas | fluid | none (full bleed) | `--cream-2` floor with subtle tile grid |
| Right panel (insights) | `340px` | `20px` | Tabs: **Rules / Score / Why?**; collapses to a rail below 1280 px |
| Action dock | floating, bottom-centre, `72px` tall, `24px` above the timeline | `12px 16px`, radius 24, `--sh-3` | Hosts the primary action |
| Warmth timeline | bottom of canvas, `56px` | `0 24px` | Scrubber (see 7.5) |
| Meera | docked bottom of the right panel | 16 | Bubble opens leftwards over the canvas edge |
| Zoom controls | canvas bottom-right, 40px buttons | 8 gap | `+`, `−`, fit |
| Minimap | canvas bottom-left, `160×100` | radius 12 | Hidden on tablet |

### 7.2 The floor plan (data-driven SVG)

Virtual coordinate space **`viewBox="0 0 1600 1000"`**, scaled to fit. Everything is generated from JSON so the simulator can change it.

| Element | Placement (virtual units) |
|---|---|
| **Mandap / stage** | centre top: x 560 to 1040, y 40 to 160. Marigold-pink canopy shape, `--blush` fill |
| **Tables** | **40 round tables of 10** = 400 seats. Radius 48. 8 columns × 5 rows. Column centres x = `230, 380, 530, 680 | 920, 1070, 1220, 1370`. Row centres y = `260, 400, 540, 680, 820` |
| **Central aisle (Farah's lane)** | x 680 to 920, vertical, width 240 (about 2.4 m). A subtle dashed centre path; hatched when blocked |
| **Heaters (angeethi)** | 4 heaters at `(305,330) (1095,330) (305,750) (1095,750)`, each 20px icon with a warm radial field of radius **170** |
| **Entrance door** | bottom-left `(60, 930)`: cold cone aimed up-right (a polygon covering roughly the first 2 columns × 2 bottom rows) |
| **Open side** | right edge `x = 1560`: horizontal cold flow covering the last column |
| **Accessible tables** | the 6 tables closest to the aisle with extra seat spacing are tagged `accessible` and show a wheelchair ring |

**Table visuals (about 96 px diameter at 1×):**
- Table disc: `paper`, 1px border, subtle `--sh-1`.
- 10 **seat dots** (16 px) around the rim; filled = guest avatar (initials, 9 px bold), empty = dashed outline.
- **Warmth ring** (6 px stroke): coral to blush gradient when warm, ice to frost when cold. A snowflake badge on cold tables.
- Table number (micro text) at centre; **fill meter** (arc) shows occupancy.
- Hover: scales to 1.06 (120 ms), shows the tooltip "Table 14: 9/10, warm, 2 elders". Select: ring thickens and a popover opens.

**Guest avatars:** 20 px circle, initials, fill from `blush / ice / paper` tints cycling by **family**, plus a 2px ring: shawl-ring for elders, wheelchair icon badge for accessibility needs, a small "L" for late RSVPs. **Family is also shown by a small shape badge (dot, square, triangle, ...) so it is never colour-only.**

**Environment overlays** (toggle chips on the canvas top-left, 4 chips: `Warmth`, `Draught`, `Aisle`, `Feuds`):
- **Warmth:** blurred coral radial gradients at heaters, `mix-blend-mode: multiply`, opacity .35, a slow 4 s "breathing" scale (1 to 1.04).
- **Draught:** 25 cyan **flow lines** (SVG paths, `stroke-dasharray` animating, 6 to 10 s loops) emanating from the door and open side, curving around tables.
- **Aisle:** Farah's lane lit with a dotted route from the door to the accessible tables.
- **Feuds:** coral-deep tether lines between feuding pairs, thick if they are at the same table.

Default state: Warmth + Draught on, others contextual.

### 7.3 Left panel: the guest list

- Header: search field (height 40, radius 12), then 3 filter chips: `Elders`, `Wheelchair`, `Late RSVP`, `Unseated`.
- Families as **accordion cards** (`paper`, radius 16, padding 12): family name, a 24px badge, `x/y seated` mini progress bar. Expanding shows guests (row height 40, avatar, name, tags).
- **Drag a guest** (dnd-kit): the row lifts (scale 1.03, `--sh-3`, 120 ms), compatible target seats **glow coral**, incompatible ones show a hatched deep-coral overlay and the reason in a tooltip ("Cold zone for an elder").
- **Hover a guest:** their table highlights; tether lines to feuding people and keep-close friends fade in (200 ms).
- Empty state (all seated): Gupta ji happy nod, "Every guest has a chair. Gupta ji is impressed."

### 7.4 Right panel: Rules / Score / Why?

- **Rules tab:** checklist of 6 rules, each a row (height 48): icon, name, `x/y satisfied`, and status. Click a rule to **highlight offending guests on the canvas**. Rules: Capacity, Elders warm, Keep apart, Wheelchair access, Families together, Warm tables shared fairly.
- **Score tab:** large **score ring** (160 px, 12 px stroke, coral on blush) with the number in Fraunces 48; breakdown bars beneath (Warmth, Harmony, Access, Togetherness). Numbers tween 600 ms.
- **Why? tab:** plain-language explanation of the selected guest or table ("Dadi sits at Table 3 because it is within 1.2 m of a heater and 4 m from the door"). **This is the clarity engine** and is also what phase 2 recommendations reuse.

### 7.5 The warmth timeline (Dadi's feature) **[P1]**

- A horizontal scrubber, **7 PM to 11 PM**, with Dadi's small avatar as the thumb (happy/worried follows whether she's safe at that time).
- Scrubbing changes the environment: door opens during the 7 PM baraat arrival (draught cone doubles), heaters work at full strength by 8 PM, outside temperature falls so the open side gets colder after 10 PM.
- Tables whose warmth drops below an elder's threshold at the scrubbed time pulse cyan; a **Dadi alert** chip appears ("Dadi gets cold at 9:40").
- Auto-plays once after Auto-seat finishes (a 5-second preview) to teach it.

### 7.6 Hall onboarding (3 coach marks, Meera-led) **[P0]**

1. "This is your hall. Cyan is cold air, coral is warmth." (spotlight on the canvas)
2. "Rules live here. Green ticks are good." (spotlight on the right panel; say "ticks", not colour)
3. "Press **Auto-seat** and I'll do the hard part." (spotlight + pulse on the dock button)

Spotlight: backdrop `rgba(43,26,28,.55)`, cut-out with 16 px padding and radius 20, fade 200 ms. Each step has `Next` / `Skip all`. Shown once (stored in `localStorage`; skipped when `?demo=1`).

---

## 8. Act 3: Auto-seat (the "wow") **[P0]**

**Trigger:** primary button in the dock (`Auto-seat`, 56 px tall, coral, with a sparkle icon).

**Choreography (about 5 s):**

| Time | What happens |
|---|---|
| 0 ms | Button morphs into a progress bar (width locked). Dock buttons disable. The canvas dims 8% |
| 100 ms | **Gupta ji** pops in at bottom-centre (spring) with the ladle: "Gupta ji is counting plates..." (rotating copy every 1.2 s) |
| 300 ms | Guests lift off the left list into a floating "queue" at the stage |
| 500 ms | **Wave 1: elders** fly to warm tables along curved Bezier paths (450 ms each, ease-inout, 8 ms stagger). **Dadi lands first** and does a happy glow |
| 1300 ms | **Wave 2: wheelchair users** go to accessible tables. Farah's route draws, she grins |
| 2000 ms | **Wave 3: families** (grouped flights, one family at a time, 60 ms between families) |
| 3000 ms | **Wave 4: everyone else** (rapid scale-pop-in at their seats, 4 ms stagger) |
| 3800 ms | Gupta ji nods and exits (200 ms). Canvas undims |
| 4000 ms | Rules tick **one by one** (120 ms apart) with a tick pop. Score ring counts up to the result |
| 4600 ms | Petal burst (see below) if the score is at least 90, otherwise Meera says what's left to fix |

- **Performance rule:** only fully animate about 60 guest flights (elders, access guests, a few family leaders); the rest use the fast scale-pop. Animate via `transform` (WAAPI), never layout.
- **Solver runs in a Web Worker** so the UI stays smooth; progress messages drive the bar.
- **Petal shower (phool varsha):** 40 soft petal shapes in `--coral / --blush / --ice`, falling 1.4 s with rotation and sway, then gone. Only for major successes. Disabled by reduced-motion.
- **After-state:** Meera happy: "Everyone's seated. 0 rules broken." and the **Next chip** changes to "Try a Late RSVP".
- **Infeasible result:** Gupta ji worried (eyebrows up, mouth "o"), the panel shows the **specific** conflict ("Not enough warm seats for 38 elders"), Meera suggests the smallest relaxing action ("Add a heater, or allow Table 7"). Never a bare "error".

---

## 9. Act 4: Late RSVP repair **[P0]**

1. User clicks **Late RSVP** (dock). A modal (560 px) shows the Sharma family card: 3 people prefilled (father, mother, child), toggles for "needs wheelchair" and "includes an elder", and a primary button **Let them in**.
2. **Doorway scene (about 1.6 s):** the entrance door at the bottom-left swings open (200 ms), a cyan puff shoots across the floor, the Sharmas appear frozen in the doorway (**worried** state). Meera panics (worried).
3. The solver **repairs the existing plan** with the *fewest possible moves*. Gupta ji flashes "Gupta ji is rearranging 3 chairs...".
4. **Repair visual:** moved guests get a **coral trail** (path line, 600 ms fade) from old seat to new seat, a 1 s glow on the new seat, and the Sharmas wave happily (**happy** state).
5. **Result card** slides up (320 ms) above the dock:
   `3 guests moved · 0 rules broken · Warmth −1` with buttons **See what changed** (before/after peek: hold `B`, or a split toggle) and **Undo**.
6. **Options (P1):** show up to 3 ranked repair options as cards ("Option A: move 2, keeps all families" etc.) so the user *chooses*, which is a preview of the phase 2 recommender.

---

## 10. States, microcopy and Gupta ji

**Voice:** Meera = calm surface, panic underneath, short, specific, warm. Gupta ji = deadpan catering humour. Never blame the user.

| Situation | Character | Copy |
|---|---|---|
| Page loading | Gupta ji | "Gupta ji is counting plates..." / "Folding 400 napkins..." / "Checking the chai supply..." |
| Solver running | Gupta ji | "Gupta ji is moving the heaters closer to Dadi..." |
| Solve failed / infeasible | Gupta ji (worried) | "Gupta ji says there aren't enough warm chairs for every elder. Add a heater or open Table 7." + **[Add heater]** |
| Network / API error | Gupta ji (worried) | "The caterer's phone is down. Retrying in 3, 2, 1..." + **[Retry now]** |
| Empty guest list | Meera | "No guests yet. Load the Sharma-Verma wedding?" + **[Load sample wedding]** |
| Keep-apart violation | Balbir/Prakash worried | "Balbir and Prakash are at Table 12. This will not end well." + **[Fix it]** |
| Draught risk | Dadi worried | "Dadi is in the draught at Table 3." + **[Move to warm table]** |
| Aisle blocked | Farah worried | "Farah's route is blocked at Table 21." + **[Clear it]** |
| Success | Meera happy | "Everyone's seated. Zero rules broken. I need a chai." |
| 404 | Chintu | "Chintu hid this page behind the balloons." + **[Back to the Hall]** |

---

## 11. Accessibility **[P0]**

- Contrast: text at least 4.5:1 (checked: ink on coral 5.8, coral-700 on cream 6.0, frost-700 on cream 5.9, frost on night 14).
- **Status never conveyed by colour alone** (icons, patterns, text labels).
- Full keyboard support: Tab order top bar, left panel, canvas, right panel, dock. Canvas tables are focusable; `Enter` opens, `M` moves the selected guest (menu of valid tables), arrow keys move focus.
- **List view toggle** (table of tables and guests) as an accessible alternative to the SVG canvas, also useful on phones.
- `aria-live="polite"` for Meera and score changes; icons have labels; alt text on every character illustration.
- `prefers-reduced-motion` honoured (see 4.5). Targets at least 44 px. Visible focus ring everywhere.

## 12. Performance budget

- LCP under 2.5 s; hero image preloaded; each character image **WebP, at most 150 KB**, lazy-loaded below the fold.
- Code-split: landing and Hall separate chunks; the solver is its own worker bundle.
- 60 fps target: animate transform/opacity only; wind-streak SVGs capped at 25; canvas redraw throttled; avoid re-rendering the 400 seats on hover (memoise seats, update only the hovered one).
- Total JS for the landing under 200 KB gzipped (no heavy animation libraries).

---

## 13. Assets checklist

You have **Meera** and **Kamla Dadi** (3 expressions each). Still needed (same flat-vector style, same cream backdrop, same line weight):

| Asset | Needed | Notes |
|---|---|---|
| Balbir Uncle | neutral / worried / happy | Keep the tether anchor at his right hand |
| Prakash Uncle | neutral / worried / happy | Same frame size as Balbir so the pair swap cleanly |
| The Late Sharmas | neutral / worried / happy (group) | Doorway-friendly horizontal composition |
| Farah | neutral / worried / happy | Wheelchair visible in full |
| Chintu | neutral / worried / happy | |
| Gupta ji | neutral / worried / happy | Plus a "counting" pose for loaders |
| Icons | snowflake, heater, wheelchair, shawl, feud, door, sparkle, petal | Use one icon set (e.g. Lucide) for consistency |
| Petal shapes | 3 SVG petals | For the petal shower |

**Preparing what you have:** your illustrations sit on `#FBF7EF` (the same value as `--cream`), so on the cream background they blend seamlessly. On `paper` cards, either remove the background (Figma, or `rembg`) and export transparent WebP at 2× (about 800 px tall), or temporarily apply `mix-blend-mode: multiply`. Transparent PNG/WebP is the better long-term choice, especially for the dark Control Room theme.

---

## 14. Phase 2 hooks: "the clever simulator"

The experience layer must already speak the simulator's language. Build these interfaces now; phase 2 only fills them in.

```ts
type Guest = { id; name; familyId; age?; needs: ('wheelchair'|'elder'|'warm')[]; rsvp: 'confirmed'|'late'; keepApart: string[]; keepClose: string[] }
type Table = { id; x; y; capacity: 10; accessible: boolean }
type Zone  = { id; kind: 'heater'|'draught'|'aisle'; polygon|point; strength; schedule?: {from,to,strength}[] }
type Plan  = { seats: Record<GuestId, {tableId, seat}>; version: number }

evaluate(plan, env, atTime?) -> { score, subscores, violations: Violation[], explanations: string[] }
solve(guests, tables, zones, seed) -> Plan
repair(plan, delta: {add?: Guest[], remove?: GuestId[], zoneChange?}) -> { plan, moved: Move[] }   // minimal moves
simulate(plan, scenario, seed) -> Timeline<Event>[]   // Chintu's chaos
recommend(plan, failure) -> Fix[]   // ranked: { moves, scoreDelta, rulesRestored, cost }
```

- **Chaos events (Chintu):** door left open, heater trips, family arrives 40 minutes early, uncle swaps seat, wheelchair guest added, 15 extra guests, aisle blocked by a gift stall.
- **UI contract:** the Hall renders *any* `evaluate()` output. When the simulator injects an event, the same highlight, "Why?" and result-card components display the failure and the **ranked fixes** as option cards (reusing section 9's options UI).
- **Theme shift:** entering `/hall/sim` triggers "lights dim": a radial vignette closes (500 ms), tokens swap to `--night` / `--night-2`, frost glows replace shadows, and Chintu peeks in from a corner before the rehearsal timeline appears (700 ms reveal).
- **Determinism:** every run takes a `seed`, so the demo is reproducible.

---

## 15. Build order and cut line

Work top to bottom. **Do not start a row until the previous one works on the deployed URL.**

| Order | Build | Tier |
|---|---|---|
| 1 | Tokens, fonts, layout shell, Meera component, buttons/chips | P0 |
| 2 | Hall canvas from JSON (tables, zones, avatars) with seed wedding | P0 |
| 3 | Solver hooked in (worker) + **Auto-seat choreography** + rules/score panel | P0 |
| 4 | **Late RSVP repair** + result card + before/after peek | P0 |
| 5 | Hero + final CTA + 2 story beats (Dadi, Uncles) + Gupta ji loader/errors | P0 |
| 6 | Remaining beats (Farah, Sharmas, Chintu), pinned scroll polish, progress rail | P1 |
| 7 | Warmth timeline, "Why?" tab, ranked repair options, onboarding coach marks | P1 |
| 8 | Pallu wipe, petals, minimap, list view, sound toggle | P2 |
| 9 | Phase 2: simulator and recommender | next |

**Cut first (in this order):** pallu wipe, minimap, petals, parallax, beats 3 to 5, warmth timeline. **Never cut:** Auto-seat, Late RSVP repair, the rules/score panel, Meera, the AWS visibility in the demo.

**Video note:** the 3-minute video should be recorded from `/hall?demo=1`. Design the demo flow so Auto-seat and Late RSVP happen in the first 90 seconds; the landing story gets 15 seconds at most.
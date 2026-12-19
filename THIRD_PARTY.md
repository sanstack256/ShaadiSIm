# Third-Party Libraries, Fonts, and Assets

Every external dependency and font used in ShaadiSim is listed below with its licence.

## Runtime Dependencies

| Package | Purpose | Licence |
|---|---|---|
| `react` | UI component library | MIT |
| `react-dom` | React DOM renderer | MIT |
| `react-router-dom` | Client-side SPA routing | MIT |
| `framer-motion` | Accessible motion primitives (`prefers-reduced-motion` aware) | MIT |
| `lucide-react` | Accessible UI iconography | ISC |

## Development & Testing Dependencies

| Package | Purpose | Licence |
|---|---|---|
| `vite` | Frontend build tool and dev server | MIT |
| `@vitejs/plugin-react` | React Fast Refresh and JSX transform for Vite | MIT |
| `typescript` | Static type checking | Apache-2.0 |
| `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `globals` | Linting and static analysis | MIT / BSD-2-Clause |
| `vitest` | Unit and component test runner | MIT |
| `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event` | Accessible DOM component testing | MIT |
| `jsdom` | DOM environment for Vitest | MIT |

## Fonts (Google Fonts)

| Font | Purpose | Licence |
|---|---|---|
| Fraunces | Display headings | SIL Open Font License 1.1 |
| Inter | Application UI and body copy | SIL Open Font License 1.1 |
| Kalam | Handwritten character coach annotations | SIL Open Font License 1.1 |

## Assets

- `public/favicon.svg`: Original SVG created for ShaadiSim during Winter Hacks 2026.
- Character illustrations: No third-party stock images or generated character placeholders are bundled. Drop-in slots in `src/assets/characters/` await original supplied illustrations.

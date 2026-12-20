# Third-Party Libraries, Fonts, and Assets

Every external dependency and font used in ShaadiSim is listed below with its licence.

## Runtime Dependencies

| Package | Purpose | Licence |
|---|---|---|
| `react` | UI component library | MIT |
| `react-dom` | React DOM renderer | MIT |
| `react-router-dom` | Client-side SPA routing | MIT |
| `framer-motion` | Accessible motion primitives (`prefers-reduced-motion` aware) | MIT |
| `lenis` (1.3.17) | Landing-only smooth scrolling | MIT |
| `lucide-react` | Accessible UI iconography | ISC |

## Development & Testing Dependencies

| Package | Purpose | Licence |
|---|---|---|
| `vite` | Frontend build tool and dev server | MIT |
| `sharp` (0.34.5) | Offline character WebP encoding | Apache-2.0 |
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

## Backend Dependencies (`backend/package.json`)

| Package | Purpose | Licence |
|---|---|---|
| `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` | AWS SDK v3 DynamoDB client and DocumentClient | Apache-2.0 |
| `@aws-sdk/client-sfn` | AWS SDK v3 Step Functions client | Apache-2.0 |
| `@aws-sdk/client-ssm` | AWS SDK v3 Systems Manager Parameter Store client | Apache-2.0 |
| `esbuild` | Fast TypeScript bundler for SAM Lambda artifacts | MIT |
| `@types/aws-lambda`, `@types/node` | TypeScript definitions for AWS Lambda and Node.js 22 | MIT |

## Assets

- `public/favicon.svg`: Original SVG created for ShaadiSim during Winter Hacks 2026.
- Character illustrations in `assets/` & `src/assets/characters/` (`meera`, `kamla-dadi`, `balbir-uncle`, `prakash-uncle`, `late-sharmas`, `farah`, `chintu`, `gupta-ji`): Team-supplied transparent PNG illustrations and locally encoded WebP assets across all three expressions (`neutral`, `worried`, `happy`).

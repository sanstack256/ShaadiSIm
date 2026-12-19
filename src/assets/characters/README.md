# Character Illustrations Drop-in Directory

Place transparent `.webp` (preferred, <= 150 KB, ~800 px tall at 2x) or `.png`
individual character illustrations here using the exact folder and filename
convention below:

```
src/assets/characters/
├── meera/
│   ├── neutral.webp
│   ├── worried.webp
│   └── happy.webp
├── kamla-dadi/
│   ├── neutral.webp
│   ├── worried.webp
│   └── happy.webp
├── balbir-uncle/
│   ├── neutral.webp
│   ├── worried.webp
│   └── happy.webp
├── prakash-uncle/
│   ├── neutral.webp
│   ├── worried.webp
│   └── happy.webp
├── late-sharmas/
│   ├── neutral.webp
│   ├── worried.webp
│   └── happy.webp
├── farah/
│   ├── neutral.webp
│   ├── worried.webp
│   └── happy.webp
├── chintu/
│   ├── neutral.webp
│   ├── worried.webp
│   └── happy.webp
└── gupta-ji/
    ├── neutral.webp
    ├── worried.webp
    └── happy.webp
```

## Rules

- Do **not** place three-expression composite sheets here; export each expression
  as its own individual transparent file.
- `src/characters/manifest.ts` automatically discovers `.webp` and `.png` files
  via Vite's `import.meta.glob`. Dropping files here requires **no** application
  code changes.
- Missing files render the accessible fallback card with character name, role,
  and expression state — without triggering 404 console errors.

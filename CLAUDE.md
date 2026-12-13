# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

Package manager is **pnpm** (`packageManager: pnpm@10.33.0`).

- `pnpm dev` — dev server on http://localhost:3000
- `pnpm build` / `pnpm start` — production build / serve
- `pnpm lint` — ESLint (flat config, `eslint-config-next/core-web-vitals`)

There is no test suite.

## Stack notes

- Next.js 16.5 (App Router), React 19.3, plain JavaScript (`.js`/`.jsx`), `@/*` path alias to repo root.
- **Next.js APIs differ from training data** — read `node_modules/next/dist/docs/` before using Next APIs (see AGENTS.md). `next.config.mjs` enables `cacheComponents` and `partialPrefetching`.
- Tailwind v4 via `@tailwindcss/turbopack` loader (configured in `next.config.mjs`, no PostCSS/tailwind config file). Theme tokens (`ocean-black`, `ocean-white`, `ocean-muted`, `font-display/sans/mono`) live in the `@theme` block of `app/globals.css`.
- 3D: three.js r187 + `@react-three/fiber` v9 + `@react-three/drei` v10. `gsap`, `lenis`, `framer-motion`, `zustand` are installed but not currently imported anywhere.

## Architecture

Single-page scroll experience ("ABYSS"): a fixed full-screen WebGL canvas sits behind DOM content sections, and scroll position drives the 3D scene.

**Scroll → scene data flow**
1. `app/page.js` (client component) measures scroll progress (0..1) across the journey `<div>` wrapping the sections and writes it to `scrollProgressRef` — a ref, not state, so scrolling never re-renders React.
2. `OceanExperienceLoader` dynamically imports `OceanExperience` with `ssr: false` (three.js must not run on the server).
3. `OceanExperience` owns the `<Canvas>` (mobile breakpoint 768px lowers DPR/shadows/antialias, handles WebGL context loss) and renders `ReefScene`.
4. Scene components read `scrollProgressRef.current` inside `useFrame` and damp toward it.

**Section count coupling:** `JOURNEY_SECTIONS` in `components/three/ReefScene.jsx` must equal the number of sections inside the journey div in `app/page.js` (currently Hero, Reef, Midwater, Archive = 4). `splitProgress()` maps the first two sections to `reef` 0..1 and the rest to `deep` 0..1. Adding/removing a section requires updating this constant.

**`components/three/`**
- `ReefScene.jsx` — scene root: fog/water colour blending, lighting, camera descent controller, marine snow, deep light rays, custom shader uniforms.
- `coralGeometry.js`, `reefRocks.js`, `reefEnvironmentData.js` — procedural geometry and noise (`hash2D`, `fbm2D`, …); everything is generated in code, no model files ship.
- `reefAssets.js` — opt-in hooks for real assets: `CORAL_GLB_MANIFEST` (per growth form) and `SAND_PBR` (null). Empty/null means procedural fallback; the file's comments document how to add GLBs/textures under `public/`.
- `CoralCluster.jsx`, `OpenOceanSchools.jsx`, `MarineParticles.jsx` — scene elements.
- Import BufferGeometryUtils from `three/addons/utils/BufferGeometryUtils.js`; the local `components/three/addons/utils/BufferGeometryUtils.js` is an empty, unused file.

**`components/sections/`** — DOM content per scroll section. `MarineLife.jsx` is not currently used by `page.js`. The Hero uses `public/videos/ocean-hero.mp4`; its fade into the canvas is the `.hero-backdrop` mask in `globals.css` (`--hero-tail`).

Three.js resources created in `useMemo` (geometries, textures) are disposed manually in `useEffect` cleanups — follow that pattern for new procedural assets.

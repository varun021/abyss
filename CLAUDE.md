# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

Package manager is **pnpm** (`packageManager: pnpm@10.33.0`).

- `pnpm dev` — dev server on http://localhost:3000
- `pnpm build` / `pnpm start` — production build / serve
- `pnpm lint` — ESLint (flat config, `eslint-config-next/core-web-vitals`; `react-hooks/immutability` is off for `components/three/**` because R3F mutates uniforms in `useFrame`)

There is no test suite.

## Stack notes

- Next.js 16.5 (App Router), React 19.3, plain JavaScript (`.js`/`.jsx`), `@/*` path alias to repo root.
- **Next.js APIs differ from training data** — read `node_modules/next/dist/docs/` before using Next APIs (see AGENTS.md). `next.config.mjs` enables `cacheComponents` and `partialPrefetching`.
- Tailwind v4 via `@tailwindcss/turbopack` loader (configured in `next.config.mjs`, no PostCSS/tailwind config file). Theme tokens (`ocean-black`, `ocean-white`, `ocean-muted`, `font-display/sans/mono`) live in the `@theme` block of `app/globals.css`.
- 3D: three.js r187 + `@react-three/fiber` v9 + `@react-three/drei` v10.
- Smooth scroll: Lenis in `components/journey/SmoothScroll.jsx`, driven by `gsap.ticker` (CSS imported in `layout.js`). Don't add `scroll-behavior: smooth` to `html`; it fights Lenis.
- Animation: GSAP 3 (all plugins free, incl. SplitText) + `@gsap/react` `useGSAP`.

## Architecture

Single-page scroll journey ("ABYSS"): a fixed full-screen WebGL canvas sits behind 8 DOM sections, and a guide fish is followed from the surface to the abyss. GSAP (+ ScrollTrigger, SplitText, `@gsap/react`) drives the DOM; one scene timeline drives the 3D.

**Scroll → scene data flow**
1. `components/journey/SmoothScroll.jsx` runs Lenis (`autoRaf: false`) off `gsap.ticker` and feeds `ScrollTrigger.update`. Lenis honours reduced motion itself.
2. `components/journey/JourneyDriver.jsx` (mounted *after* the sections, so their pins exist first) writes `journey.c` = section index + progress within it (0..8) into the mutable store in `journey.js`. It measures pin spacers, so pinned sections count at their pinned length. No React state: scrolling never re-renders.
3. `OceanExperienceLoader` → `OceanExperience` (`ssr: false`, owns `<Canvas>`, mobile ≤768px, context loss) → `ReefScene`.
4. `components/three/sceneRig.js`: `createSceneTimeline()` builds one paused GSAP timeline over the plain `rig` object (water/fog colours, lights, camera moves, guide fish and manta paths, anglerfish reveal). Its time unit is one section. `RigDriver` (in `ReefScene`, `useFrame` priority −1) damps `rig.c` toward `journey.c` and calls `tl.time(rig.c)`. **To retime the 3D, edit the keyframes in `sceneRig.js`**; components just read `rig`.

**Section coupling:** the order of sections in `app/page.js` *is* the section index used by `sceneRig.js` (`END = 8`) and `DEPTH_STOPS` in `journey.js` (one depth per section, plus the end). Adding, removing or reordering a section means updating both.

**`components/journey/`** — `gsap.js` registers plugins once (client only; import gsap from here). `reveals.js` holds the reusable text reveals (`riseLines`, `slideLinesFromRight`, `wordsIn`, `flickerChars`, `countUp`). Sections build animations in `useGSAP` with a scope, inside `gsap.matchMedia(MOTION)`: under reduced motion there are no pins or horizontal tracks, and the `motion-reduce:` classes lay pinned sections out as normal flow.

**`components/sections/`** — Hero (`#surface`, video `public/videos/ocean-hero.mp4`, fade = `.hero-backdrop` mask in `globals.css`), Begin (pinned +150%), Reef (`#coral`), Midwater (`#open-ocean`), Encounter (pinned +200%, horizontal track), IntoTheDeep (`#deep`, pinned +150%), Archive (`#abyss`), FinalDescent (200svh sticky; "Return to the surface" = `lenis.scrollTo(0)`).

**`components/three/`**
- `ReefScene.jsx` — scene root: `RigDriver`, `DescentCameraController` (reef orbit lands on the original reef framing at `rig.orbit` = 1; then truck/dolly/look-down/FOV from the rig; scroll-speed roll, off under reduced motion), fog/background/lights from the rig, marine snow, deep rays. The reef group travels away and rises out of frame on `rig.reefAway`.
- `coralGeometry.js`, `reefRocks.js`, `reefEnvironmentData.js` — procedural geometry and noise; no model files ship. `reefAssets.js` has opt-in hooks for real assets (empty/null = procedural): `CORAL_GLB_MANIFEST`, `SAND_PBR`, and `FISH_GLB_MANIFEST` (slots `guide`, `pelagic`, `reef`). Fish GLBs go through `fishModels.jsx` (`<WithFishModel slot>{(model) => …}`), which merges them into one static mesh normalised to the procedural fish's nose/tail span, so `addSwimBend` and instancing keep working; components take a `model` prop and must not dispose its geometry/texture.
- `fishKit.js` — shared fish geometry/textures and `addSwimBend` (vertex-shader undulation via `onBeforeCompile`). Used by `GuideFish`, `OpenOceanSchools`, `ReefFish`.
- `GuideFish.jsx`, `Manta.jsx` — follow camera-space paths from the rig (local → world through the camera), heading taken from their velocity.
- `ReefPlants.jsx`, `ReefFish.jsx` — live inside the reef group (ReefFish skips work while that group is hidden).
- `OpenOceanSchools.jsx` — camera-anchored instanced schools during Open ocean (deep fog hides anything past ~8 units).
- `AbyssLife.jsx` (+ `Anglerfish.jsx`) — plankton, jellyfish, anglerfish lure; additive, fog-free, camera-anchored. Positions are tuned to the *final* framing (narrowed FOV); revisit if the camera path changes.

`components/layout/DepthGauge.jsx` — reads `journey.c` in its own rAF; deliberately imports nothing from `components/three/`, so three.js stays out of the main bundle.

Use seeded randomness (`createRng` from `reefEnvironmentData.js`), never `Math.random()` during render. Three.js resources created in `useMemo` (geometries, textures, materials) are disposed manually in `useEffect` cleanups — follow that pattern for new procedural assets. No per-frame allocations in `useFrame` (use scratch vectors).

**SEO:** metadata and `viewport` in `app/layout.js`; site URL/title/description in `app/site.js` (set `NEXT_PUBLIC_SITE_URL` in production, or it falls back to the Vercel domain, then localhost). `app/opengraph-image.jpg` is a captured frame of the abyss scene (1200×630, alt text alongside); `robots.js`, `sitemap.js` and `icon.svg` sit in `app/` too.

/**
 * Real coral models (GLB).
 *
 * No GLB files ship with the project yet, so every list below is EMPTY and
 * the reef renders the procedural corals from coralGeometry.js. Nothing here
 * points at a file that does not exist.
 *
 * To integrate a licensed model, copy the optimised .glb into /public
 * (anything under /public is served from the site root) and add an entry to
 * the list for its growth form:
 *
 *   {
 *     url: string,      // public URL of the file, starting with "/"
 *     height: number,   // wanted height in scene units at scale 1 (~0.9 to 1.3)
 *     source: string,   // where it came from
 *     license: string,  // licence + attribution requirement
 *   }
 *
 * CoralCluster normalises each model (centres it, sits its base on the sand,
 * scales it to `height`), so artists do not need to match the scene scale.
 * Variants within a list are picked by the placement's `type`, so adding
 * several entries per form gives species variety for free.
 *
 * If a listed file fails to load, that coral falls back to the procedural
 * version and a console warning is logged.
 *
 * Growth forms: "branching" | "finger" | "table" | "shelf" | "mound" | "fan"
 *
 * Mobile budget per model: <= 12k triangles, one 1024px (or smaller) texture
 * set, optimised offline, e.g.
 *   npx @gltf-transform/cli optimize in.glb out.glb \
 *     --compress meshopt --texture-compress webp --texture-size 1024
 */
export const CORAL_GLB_MANIFEST = {
  branching: [],
  finger: [],
  table: [],
  shelf: [],
  mound: [],
  fan: [],
}

export function pickCoralGlb(growthForm, type = 0) {
  const list = CORAL_GLB_MANIFEST[growthForm]
  if (!list || list.length === 0) return null
  return list[Math.abs(type) % list.length]
}

/**
 * Sand: ambientCG "Ground097" (rippled beach sand), CC0 1.0.
 *
 *   Asset page : https://ambientcg.com/view?id=Ground097
 *   1K JPG zip : https://ambientcg.com/get?file=Ground097_1K-JPG.zip  (about 5 MB)
 *   Licence    : CC0 1.0 Universal, https://docs.ambientcg.com/license/
 *                (commercial use and bundling in a site allowed; credit is
 *                optional but appreciated)
 *
 * No texture files ship with the project yet, so this is null and the reef
 * uses the procedural sand. To enable the real PBR sand:
 *
 *   1. Download the 1K-JPG zip above and unzip it.
 *   2. Copy these three files into  public/textures/sand/  :
 *        Ground097_1K-JPG_Color.jpg
 *        Ground097_1K-JPG_NormalGL.jpg   (three.js uses the OpenGL convention)
 *        Ground097_1K-JPG_Roughness.jpg
 *      If the zip only has Ground097_1K-JPG_NormalDX.jpg, use that file in
 *      `normal` and set normalFlipY to true.
 *   3. Replace `export const SAND_PBR = null` with:
 *
 *      export const SAND_PBR = {
 *        color: "/textures/sand/Ground097_1K-JPG_Color.jpg",
 *        normal: "/textures/sand/Ground097_1K-JPG_NormalGL.jpg",
 *        roughness: "/textures/sand/Ground097_1K-JPG_Roughness.jpg",
 *        normalFlipY: false,
 *        repeat: [16, 13], // tiles over the 48 x 38 unit seabed; lower = larger grains
 *        source: "https://ambientcg.com/view?id=Ground097",
 *        license: "CC0 1.0 (ambientCG)",
 *      }
 *
 * If a file is missing or fails to load, the procedural sand stays in use and
 * a console warning is logged. Optional credit line for your site footer:
 * "Sand texture: Ground097 by ambientCG.com (CC0)".
 */
export const SAND_PBR = null
/**
 * Real fish models (GLB), one per role. Every slot is null, so the
 * procedural fish from fishKit.js is used everywhere.
 *
 *   guide   — the fish the visitor follows (GuideFish.jsx)
 *   pelagic — open-ocean schools (OpenOceanSchools.jsx)
 *   reef    — reef schools around the coral heads (ReefFish.jsx); the model's
 *             colour is multiplied by each school's palette colour, so one
 *             untextured, light-coloured model still gives three species
 *
 * Copy the optimised .glb into /public/models and set the slot:
 *
 *   guide: {
 *     url: "/models/jack.glb",   // public URL, starting with "/"
 *     forward: "+x",             // axis the nose points along in the file: "+x" | "-x" | "+z" | "-z" (Y-up)
 *     source: "https://…",       // where it came from
 *     license: "CC0 1.0",        // licence + attribution requirement
 *   },
 *
 * The loader (fishModels.jsx) merges the model into one static mesh, turns it
 * nose-first along +X and scales it to the procedural fish's length, so any
 * size works and no rig or animation is needed: the swim is the same
 * vertex-shader bend the procedural fish use, and schools stay instanced.
 * The model's base colour texture (or colour) is used; vertex colours too if
 * every part has them. Body-only models swim best: the bend is strongest at
 * the tail end, so keep the tail fin in the same mesh.
 *
 * While a file loads, or if it fails, the procedural fish is shown and a
 * console warning is logged.
 *
 * Budget: a few hundred to ~3k triangles for school fish (they are drawn
 * dozens of times), up to ~10k for the guide; one texture <= 512px.
 *   npx @gltf-transform/cli optimize in.glb out.glb \
 *     --compress meshopt --texture-compress webp --texture-size 512
 * (meshopt decodes locally; Draco makes drei fetch its decoder from a CDN.)
 */
export const FISH_GLB_MANIFEST = {
  guide: null,
  pelagic: null,
  reef: null,
}

export function pickFishGlb(slot) {
  return FISH_GLB_MANIFEST[slot] ?? null
}

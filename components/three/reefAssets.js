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
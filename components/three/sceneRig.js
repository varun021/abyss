import * as THREE from "three"
import gsap from "gsap"

/**
 * The scene's choreography, as one paused GSAP timeline over a plain `rig`
 * object. Timeline time is measured in sections: t = 2 means section 2
 * (Coral) fills the viewport (see journey.js). The RigDriver sets
 * tl.time(rig.c) every frame from the smoothed journey position, and every
 * scene component reads rig values instead of raw scroll.
 *
 * Sections: 0 Surface, 1 Journey begins, 2 Coral, 3 Open ocean,
 *           4 Encounter, 5 Into the deep, 6 Abyss, 7 Final descent (-> 8).
 *
 * Camera-relative positions (guide, manta) are in camera space: +x right,
 * +y up, -z into the screen.
 */
export const rig = {
  c: 0,
  water: new THREE.Color("#1d6f80"), // fog + background
  glowTop: new THREE.Color("#4fb3c2"),
  glowAmount: 0.7,
  glowDeep: 0,
  fog: 0.04,
  sun: 2.6,
  hemi: 1.15,
  fill: 1,
  rays: 0,
  snow: 0,
  reefAway: 0, // 0 = reef in place, 1 = gone (rises away above the camera)
  orbit: 0, // reef camera orbit, 0..1 (lands on the Coral framing)
  lookDown: 0,
  truck: 0,
  dolly: 0,
  fov: 0, // degrees to narrow the lens by
  angler: 0, // anglerfish reveal 0..1
  guide: { x: -6, y: -0.6, z: -7, vis: 0, face: 0, glow: 0 },
  manta: { x: 9, y: 1.4, z: -15, vis: 0 },
}

const END = 8

/** Add sequential tweens through [time, value] stops (first stop = initial). */
function stops(tl, target, key, list, ease = "sine.inOut") {
  for (let i = 0; i < list.length - 1; i++) {
    const [t0] = list[i]
    const [t1, v1] = list[i + 1]
    tl.to(target, { [key]: v1, duration: t1 - t0, ease }, t0)
  }
}

function colorStops(tl, color, list) {
  for (let i = 0; i < list.length - 1; i++) {
    const [t0] = list[i]
    const [t1, hex] = list[i + 1]
    const c = new THREE.Color(hex)
    tl.to(color, { r: c.r, g: c.g, b: c.b, duration: t1 - t0, ease: "sine.inOut" }, t0)
  }
}

/** Keyframes for an object with several props: [time, {props}] stops. */
function pathStops(tl, target, list, ease = "sine.inOut") {
  for (let i = 0; i < list.length - 1; i++) {
    const [t0] = list[i]
    const [t1, v1] = list[i + 1]
    tl.to(target, { ...v1, duration: t1 - t0, ease }, t0)
  }
}

export function createSceneTimeline() {
  const tl = gsap.timeline({ paused: true })

  // Light and colour: turquoise sunlit water -> deep blue -> black.
  colorStops(tl, rig.water, [
    [0, "#1d6f80"], [1, "#18606f"], [2, "#134552"], [3, "#0e3341"],
    [4, "#0a2537"], [5, "#06141f"], [6, "#02080e"], [END, "#010307"],
  ])
  colorStops(tl, rig.glowTop, [
    [0, "#4fb3c2"], [2, "#2f8497"], [3, "#1d5a69"], [4, "#14465a"],
    [5, "#0a2232"], [6, "#03090f"], [END, "#010307"],
  ])
  stops(tl, rig, "glowAmount", [[0, 0.7], [2, 0.6], [3, 0.42], [4, 0.32], [5, 0.1], [6, 0.02], [END, 0]])
  stops(tl, rig, "glowDeep", [[0, 0], [2.2, 0], [3, 0.5], [5, 1], [END, 1]])
  // Thick water while the reef leaves (hides the seabed edge), clearer for the
  // manta, then thick dark water again.
  stops(tl, rig, "fog", [
    [0, 0.04], [1.6, 0.046], [2.05, 0.058], [2.7, 0.19], [3.2, 0.16],
    [3.9, 0.09], [4.7, 0.09], [5.4, 0.16], [6, 0.2], [END, 0.24],
  ])
  stops(tl, rig, "sun", [[0, 2.6], [1.6, 2.5], [2, 2.2], [3, 1.6], [4, 1.1], [5, 0.35], [6, 0], [END, 0]])
  stops(tl, rig, "hemi", [[0, 1.15], [2, 1.05], [3, 0.8], [4, 0.6], [5, 0.25], [6, 0.06], [END, 0.03]])
  stops(tl, rig, "fill", [[0, 1], [2, 1], [4, 0.6], [5.5, 0.1], [6, 0], [END, 0]])
  stops(tl, rig, "rays", [[0, 0], [2.1, 0], [2.6, 0.06], [4.5, 0.06], [5.5, 0.015], [6, 0], [END, 0]])
  stops(tl, rig, "snow", [[0, 0], [2.05, 0], [2.6, 0.85], [6, 0.7], [END, 0.5]])

  // Reef leaves as the open ocean arrives.
  stops(tl, rig, "reefAway", [[0, 0], [2.05, 0], [3, 1], [END, 1]], "none")

  // Camera: hold high in bright water for the guide's introduction, crane
  // down onto the reef, then follow the schools, the manta and the descent.
  stops(tl, rig, "orbit", [[0, 0], [1.55, 0], [2, 1], [END, 1]], "none")
  stops(tl, rig, "lookDown", [[0, 0], [2, 0], [3, 0.5], [4, 0.55], [5, 0.8], [6, 1], [7, 1], [END, 1.7]])
  stops(tl, rig, "truck", [[0, 0], [2.08, 0], [2.45, 1.2], [3.3, 1.2], [4, 0.6], [4.7, 1.4], [5.5, 0.5], [END, 0.5]])
  stops(tl, rig, "dolly", [[0, 0], [2.05, 0], [2.6, 1.6], [END, 1.6]])
  stops(tl, rig, "fov", [[0, 0], [5.5, 0], [6, 8], [7, 8], [END, 13]])

  // Abyss: the lure reveals its owner, briefly.
  stops(tl, rig, "angler", [[0, 0], [6.25, 0], [6.5, 1], [6.62, 1], [6.95, 0], [END, 0]])

  // The guide fish (camera space). Enters with the Journey section, looks
  // at the visitor, dives onto the reef, crosses it, rides with the schools,
  // shelters while the manta passes, then descends into the dark with its
  // own faint light.
  pathStops(tl, rig.guide, [
    [0, { x: -6, y: -0.6, z: -7, vis: 0, face: 0, glow: 0 }],
    [0.55, { x: -6, y: -0.6, z: -7, vis: 1 }],
    [1.0, { x: -1.2, y: -0.1, z: -4.0 }],
    [1.3, { x: 0.6, y: 0.35, z: -3.1, face: 0 }],
    [1.45, { x: 0.5, y: 0.4, z: -3.0, face: 0.55 }],
    [1.62, { x: 0.3, y: 0.3, z: -3.2, face: 0.2 }],
    [2.0, { x: 0.6, y: -0.9, z: -6.0, face: 0 }],
    [2.6, { x: 2.0, y: -0.8, z: -5.4 }],
    [3.0, { x: 0.4, y: -1.2, z: -5.4 }],
    [3.5, { x: -0.8, y: -1.3, z: -5.6 }],
    [4.0, { x: -1.3, y: -0.3, z: -4.4 }],
    [4.6, { x: -1.1, y: -0.2, z: -4.2 }],
    [5.0, { x: 0.4, y: -1.3, z: -5.0, glow: 0 }],
    [5.6, { x: 0.0, y: -1.0, z: -4.5, glow: 0.05 }],
    [6.0, { x: 0.8, y: -1.6, z: -5.0, glow: 0.35 }],
    [7.0, { x: -0.2, y: -1.2, z: -4.6, glow: 0.5 }],
    [END, { x: 0.3, y: -2.6, z: -9.5, glow: 0.9 }],
  ])

  // Manta (camera space): rises out of the murk ahead and glides toward and
  // over the camera while the Encounter is pinned. Coming head-on, its wings
  // span the frame (a side-on pass would show it edge-on); passing overhead
  // shows the pale belly.
  pathStops(tl, rig.manta, [
    [0, { x: 3, y: -1.5, z: -19, vis: 0 }],
    [3.9, { x: 3, y: -1.5, z: -19, vis: 0 }],
    [4.0, { x: 2.6, y: -1.2, z: -17.5, vis: 1 }],
    [4.3, { x: 1.0, y: 0.1, z: -11 }],
    [4.6, { x: -0.6, y: 1.3, z: -6.5 }],
    [4.85, { x: -1.6, y: 2.8, z: -2.5 }],
    [5.0, { x: -2, y: 3.6, z: -0.5, vis: 0 }],
    [END, { x: -2, y: 3.6, z: -0.5, vis: 0 }],
  ], "none")

  return tl
}

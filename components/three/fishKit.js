import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { fbm2D, hash2D } from "./reefEnvironmentData"

/**
 * Shared procedural fish: counter-shaded skin with scales, painted eye / gill
 * plate / mouth, ray-structured fins, and a GPU swim animation (travelling
 * body wave, lit-normal tilt, fin flutter, pectoral flap) for any
 * MeshStandardMaterial. Used by the open-ocean schools, the reef fish and the
 * guide fish.
 */

const smooth01 = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const lerp = THREE.MathUtils.lerp

// Fish space: +X = nose, -X = tail, +Y = dorsal. Body runs NOSE_X..TAIL_X.
export const NOSE_X = 0.45
const PEDUNCLE_X = -0.33
export const TAIL_X = -0.53
const LEN = NOSE_X - TAIL_X
const BODY_H = 0.11 // half-height at the deepest point

// Texture layout (u along the length from the nose, v top -> bottom):
//   body            : v 0.26 .. 0.74, u 0 .. 0.79
//   dorsal / anal   : v < 0.25  /  v > 0.75   (ray pattern)
//   caudal          : u > 0.79                (radiating rays)
const V_SCALE = 2.4 // v = 0.5 - y * V_SCALE

/* -------------------------------------------------------------------------- */
/* Textures                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Counter-shaded pelagic skin: dark back with faint wavy bars, silver flank,
 * pale belly, overlapping scales, lateral line, plus a painted eye, gill
 * plate and mouth, and ray-patterned fin zones. Returns a colour map and a
 * matching bump map.
 */
export function createPelagicFishTextures({
  back = [26, 58, 72],
  flank = [168, 186, 192],
  belly = [222, 230, 230],
  bars = true,
  stripe = null, // [r, g, b]: a bright band along the lateral line
  eye = [232, 196, 84], // iris colour
} = {}) {
  const W = 512
  const H = 256

  const colorCanvas = document.createElement("canvas")
  colorCanvas.width = W
  colorCanvas.height = H
  const cCtx = colorCanvas.getContext("2d")
  const cImg = cCtx.createImageData(W, H)

  const bumpCanvas = document.createElement("canvas")
  bumpCanvas.width = W
  bumpCanvas.height = H
  const bCtx = bumpCanvas.getContext("2d")
  const bImg = bCtx.createImageData(W, H)

  const rgb = [0, 0, 0]
  const finBase = [0, 1, 2].map((c) => lerp(flank[c], back[c], 0.55) * 0.88 + 10)

  for (let y = 0; y < H; y++) {
    const ny = y / H
    const toFlank = smooth01(0.3, 0.46, ny)
    const toBelly = smooth01(0.56, 0.7, ny)
    const finTop = 1 - smooth01(0.235, 0.262, ny)
    const finBot = smooth01(0.738, 0.765, ny)

    for (let x = 0; x < W; x++) {
      const nx = x / W
      const finTail = smooth01(0.775, 0.8, nx)
      const fin = Math.max(finTop, finBot, finTail)

      // Overlapping scale cells
      const sx = nx * 44
      const sy = ny * 28 + (Math.floor(sx) % 2) * 0.5
      const cellX = sx - Math.floor(sx) - 0.5
      const cellY = sy - Math.floor(sy) - 0.5
      const scale = THREE.MathUtils.clamp(1 - Math.hypot(cellX * 1.4, cellY * 1.6), 0, 1)

      const lateralLine =
        Math.exp(-Math.pow((ny - 0.47) / 0.012, 2)) * (0.6 + 0.4 * Math.sin(nx * 120)) *
        (1 - smooth01(0.1, 0.22, nx) * 0) // runs gill -> tail

      const barAmt = bars
        ? smooth01(0.55, 0.85, Math.sin(nx * 46 + Math.sin(ny * 38) * 1.6)) * (1 - toFlank) * 0.5
        : 0
      const stripeAmt = stripe ? smooth01(0.03, 0.0, Math.abs(ny - 0.44) - 0.025) : 0

      const n = fbm2D(nx * 8, ny * 6, 3, 409)
      const grain = hash2D(x, y, 419)

      // ---- body skin
      for (let c = 0; c < 3; c++) {
        let v = lerp(back[c], flank[c], toFlank)
        v = lerp(v, belly[c], toBelly)
        v *= 1 - barAmt
        if (stripe) v = lerp(v, stripe[c], stripeAmt * 0.85)
        v += (n - 0.5) * 14 + (scale - 0.5) * 16 * (0.4 + 0.6 * toFlank) + lateralLine * 18
        rgb[c] = v
      }
      let bump = THREE.MathUtils.clamp(scale * 0.6 + lateralLine * 0.25 + grain * 0.15, 0, 1)

      // ---- head details (body zone only)
      if (fin < 0.5) {
        // gill plate: slightly brighter plate, dark curved edge
        if (ny > 0.31 && ny < 0.64) {
          const edge = 0.19 + 0.9 * (ny - 0.472) * (ny - 0.472)
          const dg = nx - edge
          if (Math.abs(dg) < 0.0035) {
            for (let c = 0; c < 3; c++) rgb[c] *= 0.45
            bump *= 0.25
          } else if (dg < 0 && dg > -0.04) {
            for (let c = 0; c < 3; c++) rgb[c] = rgb[c] * 1.07 + 6
            bump = bump * 0.4 + 0.3 // smooth plate, no scales
          }
        }
        // mouth line
        if (nx < 0.058 && Math.abs(ny - (0.512 + nx * 0.25)) < 0.005) {
          for (let c = 0; c < 3; c++) rgb[c] *= 0.3
          bump *= 0.2
        }
        // eye: socket, iris, pupil, highlight
        const ex = (nx - 0.09) / 0.0225
        const ey = (ny - 0.472) / 0.053
        const ed = Math.hypot(ex, ey)
        if (ed < 1.15) {
          if (ed < 1.0) {
            if (ed > 0.86) {
              for (let c = 0; c < 3; c++) rgb[c] = 14
            } else if (ed > 0.4) {
              const k = 0.75 + 0.45 * (1 - ed) + (ey < 0 ? 0.12 : -0.05)
              for (let c = 0; c < 3; c++) rgb[c] = eye[c] * k
            } else {
              for (let c = 0; c < 3; c++) rgb[c] = 6
            }
            if (Math.hypot(ex + 0.38, ey + 0.42) < 0.24) {
              for (let c = 0; c < 3; c++) rgb[c] = 255
            }
            bump = 0.55
          } else {
            for (let c = 0; c < 3; c++) rgb[c] *= 0.72 // soft socket shadow
          }
        }
      }

      // ---- fins
      if (fin > 0.001) {
        const dxw = (nx - 0.79) * LEN
        const dyw = (ny - 0.5) / V_SCALE
        const ray =
          finTail > Math.max(finTop, finBot)
            ? 0.5 + 0.5 * Math.sin(Math.atan2(dyw, dxw) * 72)
            : 0.5 + 0.5 * Math.sin(nx * 200 + (ny - 0.5) * 10)
        const rim = 1 - 0.18 * smooth01(0.0, 0.2, Math.abs(ny - 0.5) - 0.3) // fin tips slightly darker
        for (let c = 0; c < 3; c++) {
          const f = finBase[c] * (0.74 + 0.32 * ray) * rim + (n - 0.5) * 10
          rgb[c] = lerp(rgb[c], f, fin)
        }
        bump = lerp(bump, 0.25 + ray * 0.6 + grain * 0.1, fin)
      }

      const idx = (y * W + x) * 4
      cImg.data[idx] = THREE.MathUtils.clamp(Math.round(rgb[0]), 0, 255)
      cImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(rgb[1]), 0, 255)
      cImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(rgb[2]), 0, 255)
      cImg.data[idx + 3] = 255
      const b = Math.floor(THREE.MathUtils.clamp(bump, 0, 1) * 255)
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = b
      bImg.data[idx + 3] = 255
    }
  }

  cCtx.putImageData(cImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)

  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  // The canvas is painted top-down (row 0 = top of the dorsal fin, matching
  // uv.y = 0.5 - y * V_SCALE), so do not let three.js flip it vertically.
  map.flipY = false
  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.flipY = false
  return { map, bumpMap }
}

/* -------------------------------------------------------------------------- */
/* Geometry                                                                   */
/* -------------------------------------------------------------------------- */

/** Body half-height along s (0 = nose, 1 = caudal peduncle). */
function bodyHalfHeight(s) {
  // Blunt nose, deepest ~38% back, long taper into a thin peduncle.
  const base = Math.pow(s, 0.5) * Math.pow(1 - s, 0.8)
  const peak = Math.pow(0.385, 0.5) * Math.pow(0.615, 0.8)
  return BODY_H * (0.88 * (base / peak) + 0.12 * s)
}

const sAtX = (x) => THREE.MathUtils.clamp((NOSE_X - x) / (NOSE_X - PEDUNCLE_X), 0, 1)

function createBody() {
  const rings = 30
  const sides = 16
  const pos = []
  const index = []

  for (let i = 0; i <= rings; i++) {
    const s = i / rings
    const x = lerp(NOSE_X, PEDUNCLE_X, s)
    const h = bodyHalfHeight(s)
    const w = h * 0.5 // laterally compressed
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2
      const sy = Math.sin(a)
      // Slightly fuller belly than back
      pos.push(x, sy * h * (sy < 0 ? 1.05 : 0.95), Math.cos(a) * w)
    }
  }
  // Cap the peduncle so the open ring is never visible behind the tail.
  const capIdx = pos.length / 3
  pos.push(PEDUNCLE_X - 0.015, 0, 0)

  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j
      const b = i * sides + ((j + 1) % sides)
      index.push(a, a + sides, b, b, a + sides, b + sides)
    }
  }
  const last = rings * sides
  for (let j = 0; j < sides; j++) {
    index.push(last + j, capIdx, last + ((j + 1) % sides))
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals() // smooth, computed while indexed
  const flat = g.toNonIndexed()
  g.dispose()
  return flat
}

/**
 * A fin as a strip of quads between a base line (on the body) and a tip line.
 * aFin = how much the vertex flutters (0 at the base, `flutter` at the tip),
 * aFlap = pectoral flap amount.
 */
function strip(base, tip, o = {}) {
  const { z0 = 0, z1 = 0, flutter = 1, flap = 0, uvAt = null } = o
  const pos = []
  const fin = []
  const fl = []
  const uv = []
  const n = base.length - 1
  const vtx = (i, isTip) => {
    const p = isTip ? tip[i] : base[i]
    pos.push(p[0], p[1], isTip ? z1 : z0)
    fin.push(isTip ? flutter : 0)
    fl.push(isTip ? flap : 0)
    if (uvAt) uv.push(...uvAt(i / n, isTip))
  }
  for (let i = 0; i < n; i++) {
    vtx(i, 0); vtx(i + 1, 0); vtx(i + 1, 1)
    vtx(i, 0); vtx(i + 1, 1); vtx(i, 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("aFin", new THREE.Float32BufferAttribute(fin, 1))
  g.setAttribute("aFlap", new THREE.Float32BufferAttribute(fl, 1))
  if (uvAt) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n))

function createFins() {
  const hh = (x) => bodyHalfHeight(sAtX(x))

  // Caudal: deeply forked, lunate lobes (radiating rays in the texture)
  const pY = bodyHalfHeight(1) * 0.9
  const caudal = strip(
    range(10, (f) => [PEDUNCLE_X + 0.004, lerp(pY, -pY, f)]),
    range(10, (f) => [TAIL_X + 0.105 * Math.pow(1 - Math.abs(2 * f - 1), 0.9), lerp(0.2, -0.2, f)]),
    { flutter: 1 }
  )

  // First dorsal: tall at the front, swept back
  const dorsal1 = strip(
    range(8, (f) => {
      const x = lerp(0.17, -0.09, f)
      return [x, hh(x) * 0.92]
    }),
    range(8, (f) => {
      const x = lerp(0.17, -0.09, f)
      const h = 0.018 + 0.085 * Math.pow(1 - f, 0.9)
      return [x - 0.07 * (h / 0.1), hh(x) * 0.92 + h]
    }),
    { flutter: 0.7 }
  )

  // Second dorsal: low and soft
  const dorsal2 = strip(
    range(5, (f) => {
      const x = lerp(-0.13, -0.26, f)
      return [x, hh(x) * 0.92]
    }),
    range(5, (f) => {
      const x = lerp(-0.13, -0.26, f)
      return [x - 0.03, hh(x) * 0.92 + 0.045 * (1 - f * 0.5)]
    }),
    { flutter: 1 }
  )

  // Anal fin
  const anal = strip(
    range(7, (f) => {
      const x = lerp(-0.05, -0.26, f)
      return [x, -hh(x) * 0.92]
    }),
    range(7, (f) => {
      const x = lerp(-0.05, -0.26, f)
      return [x - 0.04, -hh(x) * 0.92 - (0.012 + 0.058 * Math.pow(1 - f, 0.8))]
    }),
    { flutter: 1 }
  )

  // Pectorals: swept back along the flanks, flapped in the shader. Their UVs
  // point into the dorsal ray zone of the texture so they read as fins.
  const pecW = bodyHalfHeight(0.25) * 0.46
  const pecUv = (f, isTip) => [0.42 + 0.12 * f, 0.07 + (isTip ? 0.11 : 0)]
  const pecs = [1, -1].map((side) =>
    strip(
      [[0.26, -0.012], [0.235, -0.035], [0.21, -0.058]],
      [[0.15, -0.03], [0.115, -0.07], [0.1, -0.1]],
      { z0: side * pecW * 0.75, z1: side * (pecW + 0.06), flutter: 0.5, flap: 1, uvAt: pecUv }
    )
  )

  return { caudal, others: [dorsal1, dorsal2, anal, ...pecs] }
}

/**
 * Body + fins in one geometry. UVs map X (length) and Y (counter-shading /
 * fin zones); vertex colour darkens the fins a little. Extra attributes
 * aFin / aFlap drive fin motion in addSwimBend.
 */
export function createPelagicFishGeometry({ finShade = 0.5, tailColor = null } = {}) {
  const body = createBody()
  const { caudal, others } = createFins()
  const finTone = 0.55 + 0.45 * finShade // fins carry their own tone in the texture

  const prepare = (g, shade, tint) => {
    const p = g.attributes.position.array
    const count = p.length / 3
    if (!g.attributes.uv) {
      const uv = new Float32Array(count * 2)
      for (let v = 0, k = 0; v < p.length; v += 3, k += 2) {
        uv[k] = THREE.MathUtils.clamp((NOSE_X - p[v]) / LEN, 0, 1)
        uv[k + 1] = THREE.MathUtils.clamp(0.5 - p[v + 1] * V_SCALE, 0, 1)
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
    }
    const col = new Float32Array(p.length)
    for (let v = 0; v < p.length; v += 3) {
      col[v] = tint ? tint[0] : shade
      col[v + 1] = tint ? tint[1] : shade
      col[v + 2] = tint ? tint[2] : shade
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3))
    if (!g.attributes.aFin) g.setAttribute("aFin", new THREE.BufferAttribute(new Float32Array(count), 1))
    if (!g.attributes.aFlap) g.setAttribute("aFlap", new THREE.BufferAttribute(new Float32Array(count), 1))
    return g
  }

  const parts = [
    prepare(body, 1, null),
    prepare(caudal, finTone, tailColor),
    ...others.map((g) => prepare(g, finTone, null)),
  ]
  const merged = mergeGeometries(parts, false)
  parts.forEach((g) => g.dispose())
  return merged
}

/* -------------------------------------------------------------------------- */
/* Swim animation                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Swimming on the GPU. A travelling wave whose amplitude grows toward the
 * tail (carangiform), with:
 *  - the lit normals tilted along the wave slope, so shading rolls along the
 *    flank instead of the body sliding like a flat sheet;
 *  - dorsal / anal / caudal fin flutter and a pectoral flap (when the
 *    geometry carries aFin / aFlap, i.e. the procedural fish: pass
 *    `fins = true`; GLB models leave it off).
 * Per-fish phase/frequency come from gl_InstanceID, so no extra instance
 * attributes are needed.
 */
export function addSwimBend(material, timeUniform, tailFreqUniform, fins = false) {
  const nose = NOSE_X.toFixed(2)
  const len = LEN.toFixed(2)

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform
    shader.uniforms.uTailFreq = tailFreqUniform
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uTime;
        uniform float uTailFreq;
        ${fins ? "attribute float aFin;\nattribute float aFlap;" : ""}`
      )
      // Normals are built before begin_vertex, so the wave is evaluated here.
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        float fishT = clamp((${nose} - position.x) / ${len}, 0.0, 1.0);
        float fishSeed = fract(sin(float(gl_InstanceID) * 12.9898 + 4.1) * 43758.5453);
        float fishFreq = uTailFreq * (0.85 + fishSeed * 0.3);
        float fishPh = uTime * fishFreq - fishT * 5.5 + fishSeed * 6.2831;
        float fishAmp = 0.01 + 0.1 * fishT * fishT;
        float fishWave = sin(fishPh) * fishAmp;
        float fishSlope = cos(fishPh) * (5.5 / ${len}) * fishAmp
                        - sin(fishPh) * 0.2 * fishT / ${len};
        objectNormal = normalize(vec3(
          objectNormal.x - objectNormal.z * fishSlope,
          objectNormal.y,
          objectNormal.z + objectNormal.x * fishSlope
        ));`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        transformed.z += fishWave;
        // The body shortens a touch as it bends.
        transformed.x -= fishWave * fishWave * 2.5;
        ${
          fins
            ? `
        // Fin membranes ripple behind the stroke.
        transformed.z += aFin * 0.03 * sin(uTime * fishFreq * 1.3 + position.x * 16.0 + fishSeed * 6.0);
        // Pectorals sweep out and back, slower than the tail.
        float pecFlap = aFlap * (0.5 + 0.5 * sin(uTime * fishFreq * 0.55 + fishSeed * 6.0));
        transformed.z += sign(position.z) * pecFlap * 0.07;
        transformed.y -= pecFlap * 0.025;`
            : ""
        }`
      )
  }
  material.customProgramCacheKey = () => `fish-swim-${fins ? "fins" : "body"}`
}
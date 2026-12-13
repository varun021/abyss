import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { fbm2D, hash2D } from "./reefEnvironmentData"

/**
 * Shared procedural fish: counter-shaded skin, streamlined body with forked
 * tail, and a GPU body-bend (travelling wave) for any MeshStandardMaterial.
 * Used by the open-ocean schools, the reef fish and the guide fish.
 */

const smooth01 = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// Fish space: +X = nose, -X = tail, +Y = dorsal. Body runs NOSE_X..TAIL_X.
export const NOSE_X = 0.45
const PEDUNCLE_X = -0.33
export const TAIL_X = -0.53
const BODY_H = 0.11 // half-height at the deepest point

/**
 * Counter-shaded pelagic skin (jack/mackerel): dark blue-green back with faint
 * wavy bars, silver flank, pale belly, plus a matching scale bump map.
 * v = 0 is the top of the dorsal fin, v = 1 the bottom of the anal fin.
 */
export function createPelagicFishTextures({
  back = [26, 58, 72],
  flank = [168, 186, 192],
  belly = [222, 230, 230],
  bars = true,
  stripe = null, // [r, g, b]: a bright band along the lateral line
} = {}) {
  const size = 256

  const colorCanvas = document.createElement("canvas")
  colorCanvas.width = colorCanvas.height = size
  const cCtx = colorCanvas.getContext("2d")
  const cImg = cCtx.createImageData(size, size)

  const bumpCanvas = document.createElement("canvas")
  bumpCanvas.width = bumpCanvas.height = size
  const bCtx = bumpCanvas.getContext("2d")
  const bImg = bCtx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    const ny = y / size
    const toFlank = smooth01(0.3, 0.46, ny)
    const toBelly = smooth01(0.56, 0.7, ny)

    for (let x = 0; x < size; x++) {
      const nx = x / size

      // Overlapping scale cells
      const sx = nx * 34
      const sy = ny * 20 + (Math.floor(sx) % 2) * 0.5
      const cellX = sx - Math.floor(sx) - 0.5
      const cellY = sy - Math.floor(sy) - 0.5
      const scale = THREE.MathUtils.clamp(1 - Math.hypot(cellX * 1.4, cellY * 1.6), 0, 1)

      const lateralLine =
        Math.exp(-Math.pow((ny - 0.47) / 0.012, 2)) * (0.6 + 0.4 * Math.sin(nx * 90))

      // Mackerel-style wavy bars, back only
      const barAmt = bars
        ? smooth01(0.55, 0.85, Math.sin(nx * 46 + Math.sin(ny * 38) * 1.6)) * (1 - toFlank) * 0.5
        : 0
      const stripeAmt = stripe ? smooth01(0.03, 0.0, Math.abs(ny - 0.44) - 0.025) : 0

      const n = fbm2D(nx * 8, ny * 6, 3, 409)
      const grain = hash2D(x, y, 419)

      const idx = (y * size + x) * 4
      for (let c = 0; c < 3; c++) {
        let v = THREE.MathUtils.lerp(back[c], flank[c], toFlank)
        v = THREE.MathUtils.lerp(v, belly[c], toBelly)
        v *= 1 - barAmt
        if (stripe) v = THREE.MathUtils.lerp(v, stripe[c], stripeAmt * 0.85)
        v += (n - 0.5) * 14 + (scale - 0.5) * 10 * toFlank + lateralLine * 18
        cImg.data[idx + c] = THREE.MathUtils.clamp(Math.round(v), 0, 255)
      }
      cImg.data[idx + 3] = 255

      const b = Math.floor(
        THREE.MathUtils.clamp(scale * 0.6 + lateralLine * 0.25 + grain * 0.15, 0, 1) * 255
      )
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = b
      bImg.data[idx + 3] = 255
    }
  }

  cCtx.putImageData(cImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)

  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  return { map, bumpMap }
}

/** Body half-height along s (0 = nose, 1 = caudal peduncle). */
function bodyHalfHeight(s) {
  // Blunt nose, deepest ~38% back, long taper into a thin peduncle.
  const base = Math.pow(s, 0.5) * Math.pow(1 - s, 0.8)
  const peak = Math.pow(0.385, 0.5) * Math.pow(0.615, 0.8)
  return BODY_H * (0.88 * (base / peak) + 0.12 * s)
}

function createBody() {
  const rings = 22
  const sides = 12
  const pos = []
  const index = []

  for (let i = 0; i <= rings; i++) {
    const s = i / rings
    const x = THREE.MathUtils.lerp(NOSE_X, PEDUNCLE_X, s)
    const h = bodyHalfHeight(s)
    const w = h * 0.46 // laterally compressed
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
  g.computeVertexNormals()
  const flat = g.toNonIndexed()
  g.dispose()
  return flat
}

/** Flat fins as triangles: forked caudal, dorsal, anal, two pectorals. */
function createFins() {
  const pY = bodyHalfHeight(1) * 0.9
  const dorsalY = bodyHalfHeight(0.42) * 0.95
  const analY = -bodyHalfHeight(0.62)
  const pecW = bodyHalfHeight(0.25) * 0.46

  const tris = [
    // Caudal: deeply forked, lunate lobes
    [PEDUNCLE_X, pY, 0], [TAIL_X, 0.19, 0], [-0.43, 0, 0],
    [PEDUNCLE_X, pY, 0], [-0.43, 0, 0], [PEDUNCLE_X, -pY, 0],
    [PEDUNCLE_X, -pY, 0], [-0.43, 0, 0], [TAIL_X, -0.19, 0],
    // First dorsal (tall, swept back) and low second dorsal
    [0.14, dorsalY, 0], [0.0, dorsalY + 0.085, 0], [-0.04, dorsalY - 0.004, 0],
    [-0.08, dorsalY * 0.88, 0], [-0.17, dorsalY * 0.62 + 0.045, 0], [-0.24, dorsalY * 0.42, 0],
    // Anal fin
    [-0.06, analY, 0], [-0.17, analY * 0.6 - 0.05, 0], [-0.24, analY * 0.42, 0],
  ]
  // Pectorals, swept back along the flanks
  for (const side of [1, -1]) {
    tris.push(
      [0.24, -0.01, side * pecW],
      [0.08, -0.05, side * (pecW + 0.05)],
      [0.15, -0.035, side * pecW]
    )
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3))
  g.computeVertexNormals()
  return g
}

/**
 * Body + fins in one geometry. UVs map X (length) and Y (counter-shading);
 * a vertex colour darkens the fins slightly.
 */
export function createPelagicFishGeometry({ finShade = 0.5, tailColor = null } = {}) {
  const parts = [createBody(), createFins()]
  for (const [i, g] of parts.entries()) {
    const p = g.attributes.position.array
    const uv = new Float32Array((p.length / 3) * 2)
    const col = new Float32Array(p.length)
    const shade = i === 0 ? 1 : finShade
    for (let v = 0, k = 0; v < p.length; v += 3, k += 2) {
      uv[k] = THREE.MathUtils.clamp((NOSE_X - p[v]) / (NOSE_X - TAIL_X), 0, 1)
      uv[k + 1] = THREE.MathUtils.clamp(0.5 - p[v + 1] * 2.4, 0, 1)
      col[v] = col[v + 1] = col[v + 2] = shade
      // The first 9 fin vertices are the caudal fin.
      if (i === 1 && tailColor && v < 27) {
        col[v] = tailColor[0]
        col[v + 1] = tailColor[1]
        col[v + 2] = tailColor[2]
      }
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
    g.setAttribute("color", new THREE.BufferAttribute(col, 3))
  }
  const merged = mergeGeometries(parts, false)
  parts.forEach((g) => g.dispose())
  return merged
}

/**
 * Body undulation on the GPU: a travelling wave whose amplitude grows toward
 * the tail (carangiform swimming). Per-fish phase/frequency come from
 * gl_InstanceID, so no extra instance attributes are needed.
 */
export function addSwimBend(material, timeUniform, tailFreqUniform) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform
    shader.uniforms.uTailFreq = tailFreqUniform
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uTailFreq;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float fishT = clamp((${NOSE_X.toFixed(2)} - position.x) / ${(NOSE_X - TAIL_X).toFixed(2)}, 0.0, 1.0);
        float fishSeed = fract(sin(float(gl_InstanceID) * 12.9898 + 4.1) * 43758.5453);
        float fishFreq = uTailFreq * (0.85 + fishSeed * 0.3);
        float fishWave = sin(uTime * fishFreq - fishT * 5.5 + fishSeed * 6.2831);
        transformed.z += fishWave * (0.01 + 0.1 * fishT * fishT);`
      )
  }
}


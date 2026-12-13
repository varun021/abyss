import * as THREE from "three"

export function hash2D(x, y, seed = 1) {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123
  return h - Math.floor(h)
}

export function smoothNoise2D(x, y, seed = 1) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy

  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)

  const a = hash2D(ix, iy, seed)
  const b = hash2D(ix + 1, iy, seed)
  const c = hash2D(ix, iy + 1, seed)
  const d = hash2D(ix + 1, iy + 1, seed)

  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(a, b, ux),
    THREE.MathUtils.lerp(c, d, ux),
    uy
  )
}

export function fbm2D(x, y, octaves = 4, seed = 1) {
  let value = 0
  let amp = 0.5
  let freq = 1
  let norm = 0

  for (let i = 0; i < octaves; i++) {
    value += amp * smoothNoise2D(x * freq, y * freq, seed + i * 13)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }

  return value / norm
}

/**
 * Small deterministic PRNG (mulberry32). Used so procedural corals are
 * identical on every load and between desktop / mobile.
 */
export function createRng(seed = 1) {
  let a = (Math.imul(Math.floor(seed) | 0, 2654435761) ^ 0x9e3779b9) >>> 0
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash3D(x, y, z, seed = 1) {
  const h =
    Math.sin(x * 127.1 + y * 311.7 + z * 191.3 + seed * 74.7) * 43758.5453123
  return h - Math.floor(h)
}

export function smoothNoise3D(x, y, z, seed = 1) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = x - ix
  const fy = y - iy
  const fz = z - iz

  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const uz = fz * fz * (3 - 2 * fz)

  const l = THREE.MathUtils.lerp
  const a = hash3D(ix, iy, iz, seed)
  const b = hash3D(ix + 1, iy, iz, seed)
  const c = hash3D(ix, iy + 1, iz, seed)
  const d = hash3D(ix + 1, iy + 1, iz, seed)
  const e = hash3D(ix, iy, iz + 1, seed)
  const f = hash3D(ix + 1, iy, iz + 1, seed)
  const g = hash3D(ix, iy + 1, iz + 1, seed)
  const h = hash3D(ix + 1, iy + 1, iz + 1, seed)

  return l(
    l(l(a, b, ux), l(c, d, ux), uy),
    l(l(e, f, ux), l(g, h, ux), uy),
    uz
  )
}

/**
 * 3D fbm. Because it is sampled by world/object position rather than by
 * UV or angle, it has no seams where meshes wrap around.
 */
export function fbm3D(x, y, z, octaves = 3, seed = 1) {
  let value = 0
  let amp = 0.5
  let freq = 1
  let norm = 0

  for (let i = 0; i < octaves; i++) {
    value +=
      amp * smoothNoise3D(x * freq, y * freq, z * freq, seed + i * 13)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }

  return value / norm
}

/**
 * Shared seabed height function used by the terrain mesh, rocks,
 * coral bases, and sediment so every element sits naturally in the sand.
 */
export function sampleSeabedHeight(x, z) {
  const broadUndulation = (fbm2D(x * 0.09, z * 0.09, 3, 11) - 0.5) * 0.85
  const sandWave =
    Math.sin(x * 0.55 + z * 0.35 + fbm2D(x * 0.2, z * 0.2, 2, 3) * 1.6) * 0.11 +
    Math.cos(x * 0.24 - z * 0.48) * 0.12

  // Distant reef shelf rises gently into the background haze
  const shelfRise = z < -5.5 ? Math.min(2.2, (-5.5 - z) * 0.19) : 0

  // Subtle trough on left/lower-left keeps foreground typography calm
  const leftTrough =
    Math.exp(-((x + 3.4) ** 2 + (z + 2.2) ** 2) / 24) * -0.22

  return broadUndulation + sandWave + shelfRise + leftTrough
}

export function createSandTextures() {
  const size = 256
  const colorCanvas = document.createElement("canvas")
  colorCanvas.width = size
  colorCanvas.height = size
  const cCtx = colorCanvas.getContext("2d")

  const bumpCanvas = document.createElement("canvas")
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bCtx = bumpCanvas.getContext("2d")

  const cImg = cCtx.createImageData(size, size)
  const bImg = bCtx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size
      const ny = y / size
      const u = nx * Math.PI * 2
      const v = ny * Math.PI * 2

      const warp = fbm2D(nx * 5, ny * 5, 3, 21) * 1.4
      const ripples = Math.sin(u * 7 + v * 2 + warp) * 0.5 + 0.5
      const patch = fbm2D(nx * 10, ny * 10, 3, 37)
      const grain = hash2D(x, y, 53)

      const heightVal = THREE.MathUtils.clamp(
        ripples * 0.55 + patch * 0.32 + grain * 0.13,
        0,
        1
      )
      const bByte = Math.floor(heightVal * 255)

      // Restrained natural sand & fine shell/silt variation (avoiding bright blue/neon)
      const siltMix = THREE.MathUtils.clamp(patch * 0.7 + ripples * 0.3, 0, 1)
      const r = Math.floor(THREE.MathUtils.lerp(64, 100, siltMix) + grain * 10)
      const g = Math.floor(THREE.MathUtils.lerp(84, 124, siltMix) + grain * 10)
      const b = Math.floor(THREE.MathUtils.lerp(80, 114, siltMix) + grain * 9)

      const idx = (y * size + x) * 4
      cImg.data[idx] = r
      cImg.data[idx + 1] = g
      cImg.data[idx + 2] = b
      cImg.data[idx + 3] = 255

      bImg.data[idx] = bByte
      bImg.data[idx + 1] = bByte
      bImg.data[idx + 2] = bByte
      bImg.data[idx + 3] = 255
    }
  }

  cCtx.putImageData(cImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)

  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(10, 9)

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.repeat.set(10, 9)

  return { map, bumpMap }
}

export function createOrganicSurfaceBump(repeat = 2, seed = 71) {
  const size = 128
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  const img = ctx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size
      const ny = y / size
      const n1 = fbm2D(nx * 8, ny * 8, 3, seed)
      const n2 = fbm2D(nx * 22, ny * 22, 2, seed + 19)
      const pits = hash2D(x, y, seed + 41)

      const val = Math.floor(
        THREE.MathUtils.clamp(n1 * 0.55 + n2 * 0.3 + pits * 0.15, 0, 1) * 255
      )
      const i = (y * size + x) * 4
      img.data[i] = val
      img.data[i + 1] = val
      img.data[i + 2] = val
      img.data[i + 3] = 255
    }
  }

  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  return tex
}

export function getLayeredRockPlacements() {
  // [x, z, sx, sy, sz, rotY, hexColor, layer: 'fg' | 'mid' | 'bg', variant]
  // variant: 0 boulder | 1 tall slab | 2 wide shelf | 3 pitted limestone
  return [
    // Foreground framing (low and off to the sides; centre-left stays calm)
    [-6.9, -0.2, 1.7, 0.6, 1.3, 0.4, "#1d3036", "fg", 2],
    [6.4, -0.5, 1.5, 0.75, 1.25, -0.7, "#223639", "fg", 0],
    [3.9, -1.4, 0.95, 0.45, 0.8, 1.2, "#26393e", "fg", 3],
    [-3.3, 0.7, 0.85, 0.34, 0.7, 0.3, "#1c2f34", "fg", 3],

    // Midground reef shelf & anchors (weighted right / centre-right),
    // varied heights and forms so the skyline is not a row of equal lumps
    [-4.8, -5.2, 1.4, 0.75, 1.15, 0.8, "#1d3136", "mid", 1],
    [-1.8, -5.8, 1.1, 0.5, 0.9, -0.4, "#223539", "mid", 0],
    [0.8, -4.3, 1.25, 0.55, 1.0, 0.5, "#2a4046", "mid", 3],
    [2.7, -3.4, 1.1, 1.05, 0.95, -0.9, "#2d4449", "mid", 1],
    [4.6, -2.5, 1.6, 0.7, 1.3, 0.3, "#273d42", "mid", 2],
    [6.8, -3.2, 1.7, 1.15, 1.35, -1.1, "#20343a", "mid", 1],
    [1.6, -6.9, 1.7, 0.7, 1.3, 0.6, "#1e3237", "mid", 2],
    [4.9, -6.6, 1.85, 1.0, 1.45, -0.5, "#1b2e33", "mid", 0],
    // satellites break up the large masses
    [3.6, -4.5, 0.7, 0.42, 0.6, 0.9, "#2a4046", "mid", 3],
    [-0.8, -3.3, 0.62, 0.34, 0.5, 1.7, "#26393e", "mid", 0],
    [8.0, -1.8, 1.1, 0.62, 0.9, -0.3, "#223639", "mid", 0],
    [-3.4, -4.0, 0.75, 0.4, 0.62, -1.0, "#1f3338", "mid", 3],

    // Background reef outcrops fading into depth
    [-7.5, -10.2, 2.5, 1.15, 1.9, 0.2, "#15252b", "bg", 2],
    [-3.2, -11.4, 2.8, 1.4, 2.1, -0.6, "#14242a", "bg", 1],
    [1.2, -11.8, 3.1, 1.35, 2.2, 0.9, "#15262c", "bg", 0],
    [5.8, -10.8, 3.3, 1.55, 2.3, -0.3, "#14242a", "bg", 2],
    [9.6, -9.6, 2.7, 1.2, 1.95, 1.1, "#132228", "bg", 1],
  ]
}

export function getBackgroundRidges() {
  // [x, z, sx, sy, sz, rotY, variant 0..2]  distant, fog-softened skyline
  return [
    [-11, -13.5, 3.4, 1.3, 2.4, 0.3, 0],
    [-7.5, -14.8, 3.8, 1.7, 2.6, -0.5, 1],
    [-3.2, -15.5, 4.2, 1.9, 2.8, 0.9, 2],
    [1.0, -16.0, 4.4, 2.0, 2.8, -0.2, 0],
    [5.2, -15.0, 4.2, 1.8, 2.7, 0.6, 1],
    [9.2, -13.8, 3.8, 1.5, 2.4, -0.8, 2],
    [13.0, -12.5, 3.4, 1.3, 2.2, 0.2, 0],
  ]
}

export function getLayeredCoralFormations() {
  // growthForm: 'branching' (staghorn) | 'finger' | 'table' | 'shelf' (foliose)
  //             | 'mound' (brain) | 'fan' (gorgonian sea fan)
  // type:       colour palette in CoralCluster
  //             0 terracotta, 1 sage, 2 umber, 3 mauve, 4 ivory
  // optional:   skipped on mobile to protect the triangle budget
  return [
    // Foreground (right edge only; the left stays clear for typography)
    { x: 6.4, z: 0.8, rotY: 0.4, scale: 0.72, type: 0, growthForm: "table", tint: 0.62, optional: true },
    { x: 1.9, z: -1.9, rotY: 0.25, scale: 0.85, type: 3, growthForm: "fan", tint: 0.96 },
    { x: 0.0, z: -2.4, rotY: 0.9, scale: 0.46, type: 0, growthForm: "shelf", tint: 0.82, optional: true },

    // Subtle low mid-left growth
    { x: -4.6, z: -5.1, rotY: 0.5, scale: 0.78, type: 1, growthForm: "mound", tint: 0.78 },
    { x: -2.1, z: -5.9, rotY: -0.8, scale: 0.68, type: 2, growthForm: "shelf", tint: 0.75 },

    // Primary midground reef cluster (center-right to right)
    { x: 0.7, z: -4.2, rotY: 0.45, scale: 0.92, type: 4, growthForm: "mound", tint: 0.95 },
    { x: 2.5, z: -3.2, rotY: -0.55, scale: 1.08, type: 0, growthForm: "branching", tint: 1.02 },
    { x: 3.7, z: -2.7, rotY: 0.9, scale: 0.85, type: 1, growthForm: "table", tint: 0.96 },
    { x: 4.7, z: -2.2, rotY: -0.75, scale: 1.14, type: 2, growthForm: "branching", tint: 1.0 },
    { x: 6.2, z: -1.3, rotY: 0.6, scale: 0.9, type: 1, growthForm: "finger", tint: 0.92 },
    { x: 5.4, z: -3.8, rotY: -1.2, scale: 1.02, type: 0, growthForm: "mound", tint: 0.88 },
    { x: 3.2, z: -5.0, rotY: 0.3, scale: 0.8, type: 2, growthForm: "finger", tint: 0.88, optional: true },
    { x: 7.0, z: -5.2, rotY: -0.4, scale: 1.0, type: 0, growthForm: "fan", tint: 0.8, optional: true },

    // Deeper reef formations (muted contrast in depth)
    { x: 1.5, z: -7.2, rotY: 0.35, scale: 1.28, type: 1, growthForm: "shelf", tint: 0.72 },
    { x: 4.8, z: -7.5, rotY: -0.95, scale: 1.35, type: 0, growthForm: "branching", tint: 0.7 },
    { x: -5.8, z: -8.8, rotY: 0.7, scale: 1.2, type: 2, growthForm: "mound", tint: 0.68 },
    { x: 7.2, z: -6.8, rotY: 0.8, scale: 1.15, type: 4, growthForm: "table", tint: 0.66, optional: true },
    { x: -0.4, z: -8.4, rotY: -0.2, scale: 1.3, type: 3, growthForm: "fan", tint: 0.62 },
    { x: -3.4, z: -7.4, rotY: 1.2, scale: 1.1, type: 1, growthForm: "finger", tint: 0.66, optional: true },
  ]
}

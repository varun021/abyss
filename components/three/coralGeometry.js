import * as THREE from "three"
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js"
import { createRng, fbm2D, fbm3D } from "./reefEnvironmentData"

/**
 * Procedural coral geometry.
 *
 * Every growth form is built from several pieces (tubes, plates, domes) that
 * are merged into ONE BufferGeometry with baked vertex colours, so a coral
 * cluster costs one draw call and carries its own colour variation
 * (dark algae-covered bases, pale growth tips, shaded undersides).
 *
 * All surface noise is sampled by 3D position, so no seam cracks appear where
 * tubes wrap around (the old angle-based noise produced one along every branch).
 */

const UP = new THREE.Vector3(0, 1, 0)
const X_AXIS = new THREE.Vector3(1, 0, 0)
const PALE = new THREE.Color("#d9d3c1")
const ALGAE = new THREE.Color("#4b5a3f")

// ~one bump-texture tile per 0.25 world units when the shared coral bump map
// has texture.repeat = 2.5 (what ReefScene creates).
const UV_SCALE = 1.6

const lerp = THREE.MathUtils.lerp
const sstep = (e0, e1, x) => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

const V = (x, y, z) => new THREE.Vector3(x, y, z)

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function toSmoothIndexed(geom) {
  // Three's polyhedron/sphere primitives duplicate vertices along seams and
  // (for polyhedra) are non-indexed, which makes computeVertexNormals() give
  // flat, faceted shading. Welding first gives genuinely smooth normals.
  geom.deleteAttribute("normal")
  geom.deleteAttribute("uv")
  const merged = mergeVertices(geom, 1e-5)
  geom.dispose()
  return merged
}

function setPlanarUV(geom) {
  const pos = geom.attributes.position
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    uv[i * 2] = (x + y * 0.6) * UV_SCALE
    uv[i * 2 + 1] = (z - y * 0.4) * UV_SCALE
  }
  geom.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
}

function averageNormals(normals, a, b) {
  const x = normals.getX(a) + normals.getX(b)
  const y = normals.getY(a) + normals.getY(b)
  const z = normals.getZ(a) + normals.getZ(b)
  const l = Math.hypot(x, y, z) || 1
  normals.setXYZ(a, x / l, y / l, z / l)
  normals.setXYZ(b, x / l, y / l, z / l)
}

const _u = new THREE.Vector3()
const _w = new THREE.Vector3()

/** Rotate `dir` away from itself by `angle`, around azimuth `phi`. */
function deflect(dir, angle, phi, out) {
  const a = Math.abs(dir.y) < 0.9 ? UP : X_AXIS
  _u.crossVectors(dir, a).normalize()
  _w.crossVectors(dir, _u)
  return out
    .copy(dir)
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(_u, Math.sin(angle) * Math.cos(phi))
    .addScaledVector(_w, Math.sin(angle) * Math.sin(phi))
    .normalize()
}

function polylinePoint(pts, f, out) {
  const n = pts.length - 1
  const x = THREE.MathUtils.clamp(f, 0, 1) * n
  const i = Math.min(n - 1, Math.floor(x))
  return out.copy(pts[i]).lerp(pts[i + 1], x - i)
}

function polylineDir(pts, f, out) {
  const n = pts.length - 1
  const i = Math.min(n - 1, Math.floor(THREE.MathUtils.clamp(f, 0, 1) * n))
  return out.subVectors(pts[i + 1], pts[i]).normalize()
}

/* -------------------------------------------------------------------------- */
/* Tube (branch / finger / stem)                                              */
/* -------------------------------------------------------------------------- */

function buildTube(points, o) {
  const {
    baseR,
    tipR,
    palette,
    seed = 1,
    radial = 8,
    density = 16,
    capRings = 1,
    flat = 1,
    taperPow = 0.85,
    flare = 0.3,
    bump = 0.14,
    detail = 0.08,
    tipPale = 0.25,
    baseAlgae = 0.35,
  } = o

  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal")
  const length = curve.getLength()
  const segs = Math.max(3, Math.round(length * density))
  const geom = new THREE.TubeGeometry(curve, segs, 1, radial, false)
  const pos = geom.attributes.position
  const rowLen = radial + 1

  const centers = []
  for (let r = 0; r <= segs; r++) centers.push(curve.getPointAt(r / segs))

  const colors = new Float32Array(pos.count * 3)
  const uvs = new Float32Array(pos.count * 2)
  const off = new THREE.Vector3()
  const surf = new THREE.Vector3()
  const col = new THREE.Color()
  const circ = Math.PI * 2 * Math.max((baseR + tipR) * 0.5, 0.03)

  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / rowLen)
    const j = i % rowLen
    const t = ring / segs
    const c = centers[ring]

    off.fromBufferAttribute(pos, i).sub(c) // unit-length ring offset

    // Rounded / pointed termination: rings near the end shrink to zero
    const fromEnd = segs - ring
    const cap =
      capRings > 0 && fromEnd < capRings
        ? Math.sqrt(1 - (1 - fromEnd / capRings) ** 2)
        : 1

    const flareK = t < 0.14 ? 1 + flare * (1 - t / 0.14) ** 2 : 1
    let radius = lerp(baseR, tipR, Math.pow(t, taperPow)) * flareK

    // Position-based, seam-free irregularity
    surf.copy(off).multiplyScalar(radius).add(c)
    const lump = fbm3D(surf.x * 3.1, surf.y * 3.1, surf.z * 3.1, 2, seed) - 0.5
    const fine =
      fbm3D(surf.x * 17, surf.y * 17, surf.z * 17, 2, seed + 5) - 0.5
    radius *= (1 + lump * 2 * bump + fine * 2 * detail) * cap

    off.z *= flat
    pos.setXYZ(
      i,
      c.x + off.x * radius,
      c.y + off.y * radius,
      c.z + off.z * radius
    )

    // Colour: dark silty base -> body -> pale growth tip
    col
      .copy(palette[0])
      .lerp(palette[1], sstep(0, 0.5, t))
      .lerp(palette[2], sstep(0.4, 1, t) * 0.85)
    col.lerp(PALE, sstep(0.88, 1, t) * tipPale)
    col.lerp(ALGAE, (1 - sstep(0, 0.3, t)) * baseAlgae)
    col.multiplyScalar(
      0.86 + 0.28 * fbm3D(surf.x * 6, surf.y * 6, surf.z * 6, 2, seed + 9)
    )
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b

    uvs[i * 2] = t * length * UV_SCALE
    uvs[i * 2 + 1] = (j / radial) * circ * UV_SCALE
  }

  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2))
  geom.computeVertexNormals()

  // TubeGeometry duplicates the seam column; unify its normals so no lit seam
  const n = geom.attributes.normal
  for (let r = 0; r <= segs; r++) {
    averageNormals(n, r * rowLen, r * rowLen + radial)
  }
  return geom
}

/* -------------------------------------------------------------------------- */
/* Encrusting pad / base                                                      */
/* -------------------------------------------------------------------------- */

function buildPad({ radius, height, seed, palette, low, sink = 0.1 }) {
  let g = new THREE.SphereGeometry(
    1,
    low ? 18 : 28,
    low ? 5 : 8,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5
  )
  g = toSmoothIndexed(g)
  const pos = g.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const s = new THREE.Vector3()
  const col = new THREE.Color()

  for (let i = 0; i < pos.count; i++) {
    s.fromBufferAttribute(pos, i)
    const lump = fbm3D(s.x * 2.1 + 1, s.y * 2.1, s.z * 2.1 + 1, 2, seed) - 0.5
    const rr = 1 + lump * 0.4
    pos.setXYZ(
      i,
      s.x * radius * rr,
      s.y * height * (1 + lump * 0.5) - sink,
      s.z * radius * rr * 0.85
    )
    col.copy(palette[0]).lerp(palette[1], 0.25).lerp(ALGAE, 0.32)
    col.multiplyScalar(
      0.85 + 0.3 * fbm3D(s.x * 4, s.y * 4, s.z * 4, 2, seed + 4)
    )
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b
  }

  g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  g.computeVertexNormals()
  setPlanarUV(g)
  return g
}

/* -------------------------------------------------------------------------- */
/* Plate (table coral, foliose "lettuce" coral)                               */
/* -------------------------------------------------------------------------- */

/**
 * A closed, thick, scalloped plate in the XZ plane (top surface near y = 0).
 * Profile: top surface centre -> edge -> rounded rim -> underside -> centre,
 * swept around Y with a lobed outline, concentric growth ridges, radial ribs
 * and optional edge ruffling.
 */
function buildPlate(o) {
  const {
    radius = 0.7,
    thickness = 0.1,
    edge = 0.025,
    cup = 0.08,
    ruffle = 0,
    ruffleFreq = 8,
    rib = 0.01,
    ribFreq = 18,
    ring = 0.008,
    lobe = 0.2,
    seed = 1,
    rings = 12,
    segments = 48,
    palette,
    under = 0.55,
    rimPale = 0.35,
  } = o

  const rf = Math.round(ruffleFreq) // integers keep the sweep seamless
  const bf = Math.round(ribFreq)

  const prof = []
  for (let k = 0; k <= rings; k++) prof.push([k / rings, 1])
  prof.push([1.045, 0])
  for (let k = rings; k >= 0; k--) prof.push([k / rings, -1])

  const R = prof.length
  const pos = new Float32Array(R * segments * 3)
  const col = new Float32Array(R * segments * 3)
  const uv = new Float32Array(R * segments * 2)
  const c = new THREE.Color()

  for (let r = 0; r < R; r++) {
    const [rho, side] = prof[r]
    const rhoH = Math.min(rho, 1)

    for (let j = 0; j < segments; j++) {
      const th = (j / segments) * Math.PI * 2
      const cx = Math.cos(th)
      const sz = Math.sin(th)

      const n = fbm2D(cx * 1.7 + seed, sz * 1.7 + seed, 3, seed)
      const edgeR = radius * (1 + (n - 0.5) * 2 * lobe)
      const rr = rho * edgeR

      const wave =
        ruffle * rhoH * rhoH * Math.sin(th * rf + (n - 0.5) * 6 + rhoH * 2)
      const ringW = ring * Math.sin(rhoH * 36 + n * 5) * sstep(0.12, 0.45, rhoH)
      const ribW = rib * (0.5 + 0.5 * Math.cos(th * bf)) * rhoH
      const top = cup * rhoH * rhoH + wave + ringW + ribW
      const thick = edge + (thickness - edge) * Math.pow(1 - rhoH, 1.3)
      const bot = top - thick - rib * 1.6 * (0.5 + 0.5 * Math.cos(th * bf)) * rhoH
      const y = side > 0 ? top : side < 0 ? bot : (top + bot) * 0.5

      const idx = r * segments + j
      const x = cx * rr
      const z = sz * rr
      pos[idx * 3] = x
      pos[idx * 3 + 1] = y
      pos[idx * 3 + 2] = z
      uv[idx * 2] = x * UV_SCALE
      uv[idx * 2 + 1] = z * UV_SCALE

      if (side > 0) {
        c.copy(palette[1]).lerp(palette[2], Math.pow(rhoH, 1.4) * 0.85)
        c.lerp(palette[0], (1 - sstep(0, 0.35, rhoH)) * 0.5)
        if (rhoH > 0.86) c.lerp(PALE, rimPale * 0.5 * sstep(0.86, 1, rhoH))
      } else if (side < 0) {
        c.copy(palette[0]).multiplyScalar(under).lerp(ALGAE, 0.15)
      } else {
        c.copy(palette[2]).lerp(PALE, rimPale)
      }
      c.multiplyScalar(
        0.88 +
          0.24 * fbm2D(cx * 3 + rho * 4 + seed, sz * 3 + rho * 4, 2, seed + 3)
      )
      col[idx * 3] = c.r
      col[idx * 3 + 1] = c.g
      col[idx * 3 + 2] = c.b
    }
  }

  const index = []
  for (let r = 0; r < R - 1; r++) {
    for (let j = 0; j < segments; j++) {
      const j1 = (j + 1) % segments
      const a = r * segments + j
      const b = (r + 1) * segments + j
      const cc = (r + 1) * segments + j1
      const d = r * segments + j1
      index.push(a, d, b, d, cc, b)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute("position", new THREE.BufferAttribute(pos, 3))
  geom.setAttribute("color", new THREE.BufferAttribute(col, 3))
  geom.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
  geom.setIndex(index)
  geom.computeVertexNormals()

  // Pole rings (centre of top and underside) collapse to a point: unify normals
  const nrm = geom.attributes.normal
  for (const ringIdx of [0, R - 1]) {
    let x = 0
    let y = 0
    let z = 0
    for (let j = 0; j < segments; j++) {
      x += nrm.getX(ringIdx * segments + j)
      y += nrm.getY(ringIdx * segments + j)
      z += nrm.getZ(ringIdx * segments + j)
    }
    const l = Math.hypot(x, y, z) || 1
    for (let j = 0; j < segments; j++) {
      nrm.setXYZ(ringIdx * segments + j, x / l, y / l, z / l)
    }
  }
  return geom
}

/* -------------------------------------------------------------------------- */
/* Dome (brain / boulder coral)                                               */
/* -------------------------------------------------------------------------- */

function buildDome({ radius, seed, palette, low, grooveFreq = 2.6, squash = 0.7 }) {
  const wSeg = low ? 40 : 64
  const hSeg = low ? 18 : 28
  let g = new THREE.SphereGeometry(
    1,
    wSeg,
    hSeg,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.52
  )
  g = toSmoothIndexed(g)

  const pos = g.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const s = new THREE.Vector3()
  const col = new THREE.Color()
  const dark = palette[0].clone().multiplyScalar(0.5)
  const gw = 0.07

  for (let i = 0; i < pos.count; i++) {
    s.fromBufferAttribute(pos, i)

    // Lobed silhouette
    const lobe =
      fbm3D(s.x * 1.5 + 3, s.y * 1.5 + 3, s.z * 1.5 + 3, 2, seed) - 0.5

    // Meandering valleys: narrow band around an iso-contour of warped noise
    const wx = fbm3D(s.x * 2.2, s.y * 2.2, s.z * 2.2, 2, seed + 17) - 0.5
    const wy = fbm3D(s.x * 2.2 + 9, s.y * 2.2 + 9, s.z * 2.2 + 9, 2, seed + 19) - 0.5
    const wz = fbm3D(s.x * 2.2 + 5, s.y * 2.2 + 5, s.z * 2.2 + 5, 2, seed + 21) - 0.5
    const q = fbm3D(
      s.x * grooveFreq + wx * 1.6,
      s.y * grooveFreq + wy * 1.6,
      s.z * grooveFreq + wz * 1.6,
      3,
      seed + 23
    )
    const dist = Math.abs(q - 0.5)
    const upper = sstep(-0.05, 0.3, s.y)
    const groove = (1 - sstep(0, gw, dist)) * upper
    const crown = sstep(gw, gw * 3.2, dist) * upper

    const r = (1 + lobe * 0.34) * (1 - groove * 0.14 + crown * 0.02)

    // Encrusting skirt below the equator: flatter, slightly flared
    let y = s.y
    let flare = 1
    if (y < 0) {
      y *= 0.35
      flare = 1.0
    }

    pos.setXYZ(
      i,
      s.x * radius * r * flare,
      y * radius * squash * r + radius * 0.1,
      s.z * radius * 0.88 * r * flare
    )

    col
      .copy(palette[1])
      .lerp(palette[2], sstep(-0.1, 0.9, s.y) * 0.7)
      .lerp(dark, groove * 0.7)
      .lerp(ALGAE, (1 - sstep(-0.1, 0.35, s.y)) * 0.4)
    col.multiplyScalar(
      0.9 + 0.2 * fbm3D(s.x * 7, s.y * 7, s.z * 7, 2, seed + 31)
    )
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b
  }

  g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  g.computeVertexNormals()
  setPlanarUV(g)
  return g
}

/* -------------------------------------------------------------------------- */
/* Growth forms                                                               */
/* -------------------------------------------------------------------------- */

const STAGHORN = {
  stems: 4,
  len: [0.68, 0.92],
  baseR: 0.1,
  steps: 4,
  wobble: 0.2,
  upPull: 0.1,
  tipRatio: 0.45,
  cap: 1,
  maxDepth: 2,
  forks: [3, 2, 0],
  tipFork: 0.3,
  spread: 0.9,
  childRadius: 0.72,
  lenDecay: 0.56,
  childUp: 0.7,
}

function buildStaghorn(rng, palette, seed, low) {
  const cfg = STAGHORN
  const segs = []
  const tmpP = new THREE.Vector3()
  const tmpD = new THREE.Vector3()
  const kidDir = new THREE.Vector3()

  const grow = (start, dir, length, radius, depth) => {
    const pts = [start.clone()]
    const p = start.clone()
    const d = dir.clone()
    for (let i = 0; i < cfg.steps; i++) {
      d.x += (rng() - 0.5) * cfg.wobble
      d.z += (rng() - 0.5) * cfg.wobble
      d.addScaledVector(UP, cfg.upPull)
      d.normalize()
      p.addScaledVector(d, length / cfg.steps)
      pts.push(p.clone())
    }

    const tipR = radius * cfg.tipRatio
    const forkTip = depth < cfg.maxDepth && rng() < cfg.tipFork
    segs.push({ pts, baseR: radius, tipR, depth, cap: forkTip ? 0 : cfg.cap })

    if (forkTip) {
      const phi = rng() * Math.PI * 2
      for (const sgn of [0, 1]) {
        deflect(d, cfg.spread * 0.5, phi + sgn * Math.PI, kidDir)
        kidDir.addScaledVector(UP, 0.3).normalize()
        grow(p, kidDir, length * cfg.lenDecay * 0.9, tipR * 1.1, depth + 1)
      }
    }

    const count = cfg.forks[depth] ?? 0
    for (let k = 0; k < count; k++) {
      const f = 0.22 + 0.68 * ((k + rng() * 0.7) / count)
      const phi = rng() * Math.PI * 2 + k * 2.4
      const ang = cfg.spread * (0.75 + rng() * 0.5)
      polylineDir(pts, f, tmpD)
      deflect(tmpD, ang, phi, kidDir)
      kidDir.addScaledVector(UP, cfg.childUp).normalize()
      polylinePoint(pts, f, tmpP)
      const parentR = lerp(radius, tipR, Math.pow(f, 0.85))
      const childR = parentR * cfg.childRadius
      const start2 = tmpP.clone().addScaledVector(kidDir, -childR * 0.6)
      grow(
        start2,
        kidDir.clone(),
        length * cfg.lenDecay * (0.75 + rng() * 0.5),
        childR,
        depth + 1
      )
    }
  }

  const stems = low ? cfg.stems - 1 : cfg.stems
  for (let i = 0; i < stems; i++) {
    const az = (i / stems) * Math.PI * 2 + rng() * 0.8
    const lean = 0.12 + rng() * 0.35
    const dir = V(Math.sin(lean) * Math.cos(az), Math.cos(lean), Math.sin(lean) * Math.sin(az))
    const start = V(Math.cos(az) * 0.04, -0.14, Math.sin(az) * 0.04)
    grow(
      start,
      dir,
      lerp(cfg.len[0], cfg.len[1], rng()),
      cfg.baseR * (0.85 + rng() * 0.3),
      0
    )
  }

  const parts = [buildPad({ radius: 0.3, height: 0.14, seed, palette, low })]
  segs.forEach((s, idx) => {
    parts.push(
      buildTube(s.pts, {
        baseR: s.baseR,
        tipR: s.tipR,
        palette,
        seed: seed + idx * 7,
        radial: s.depth >= 2 ? (low ? 5 : 6) : low ? 6 : 8,
        density: low ? 11 : 16,
        capRings: s.cap,
        flare: s.depth === 0 ? 0.35 : 0.55,
        bump: 0.14,
        detail: 0.07,
        tipPale: s.cap > 0 ? 0.3 : 0,
        baseAlgae: s.depth === 0 ? 0.35 : 0.05,
      })
    )
  })
  return parts
}

function buildFinger(rng, palette, seed, low) {
  const parts = [
    buildPad({ radius: 0.55, height: 0.22, seed, palette, low, sink: 0.1 }),
  ]
  const n = low ? 6 : 8
  const kid = new THREE.Vector3()
  const tmpD = new THREE.Vector3()
  const tmpP = new THREE.Vector3()

  const finger = (start, dir, length, baseR, idx) => {
    const pts = [start.clone()]
    const p = start.clone()
    const d = dir.clone()
    for (let i = 0; i < 4; i++) {
      d.x += (rng() - 0.5) * 0.14
      d.z += (rng() - 0.5) * 0.14
      d.addScaledVector(UP, 0.05).normalize()
      p.addScaledVector(d, length / 4)
      pts.push(p.clone())
    }
    parts.push(
      buildTube(pts, {
        baseR,
        tipR: baseR * 0.9,
        palette,
        seed: seed + idx * 5,
        radial: low ? 8 : 11,
        density: 20,
        capRings: 3,
        taperPow: 1.2,
        flare: 0.4,
        bump: 0.18,
        detail: 0.1,
        tipPale: 0.35,
      })
    )
    return { pts, d }
  }

  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2
    const rad = Math.sqrt(rng()) * 0.32
    const lean = 0.08 + rng() * 0.28
    const dir = V(Math.sin(lean) * Math.cos(a), Math.cos(lean), Math.sin(lean) * Math.sin(a))
    const start = V(Math.cos(a) * rad, 0.0, Math.sin(a) * rad)
    const length = 0.32 + (1 - rad / 0.32) * 0.34 + rng() * 0.18
    const baseR = 0.075 + rng() * 0.025
    const { pts } = finger(start, dir, length, baseR, i)

    if (!low && rng() < 0.5) {
      const f = 0.5 + rng() * 0.15
      polylineDir(pts, f, tmpD)
      deflect(tmpD, 0.6, rng() * Math.PI * 2, kid)
      kid.addScaledVector(UP, 0.5).normalize()
      polylinePoint(pts, f, tmpP)
      finger(
        tmpP.clone().addScaledVector(kid, -baseR * 0.5),
        kid.clone(),
        length * 0.45,
        baseR * 0.78,
        i + 40
      )
    }
  }
  return parts
}

function buildTable(rng, palette, seed, low) {
  const parts = []
  const plateR = 0.56 + rng() * 0.08
  const segments = low ? 36 : 56
  const rings = low ? 9 : 13
  const stemTop = 0.2

  parts.push(
    buildTube([V(0, -0.16, 0), V(0.015, 0.03, 0.01), V(0.02, stemTop + 0.03, 0)], {
      baseR: 0.13,
      tipR: 0.075,
      palette,
      seed,
      radial: low ? 7 : 9,
      density: 16,
      capRings: 0,
      flare: 0.55,
      bump: 0.1,
      tipPale: 0,
    })
  )

  const plate = buildPlate({
    radius: plateR,
    thickness: 0.12,
    edge: 0.03,
    cup: 0.07,
    ruffle: 0.012,
    ruffleFreq: 6,
    rib: 0.014,
    ribFreq: 22,
    ring: 0.01,
    lobe: 0.2,
    seed,
    rings,
    segments,
    palette,
    under: 0.5,
  })
  plate.rotateX((rng() - 0.5) * 0.1)
  plate.rotateZ((rng() - 0.5) * 0.1)
  plate.translate(0.02, stemTop, 0)
  parts.push(plate)

  // Upright branchlets break up the flat dish silhouette
  const tips = low ? 8 : 16
  for (let i = 0; i < tips; i++) {
    const a = rng() * Math.PI * 2
    const rho = 0.25 + 0.65 * Math.sqrt(rng())
    const x = Math.cos(a) * rho * plateR * 0.82 + 0.02
    const z = Math.sin(a) * rho * plateR * 0.82
    const y = stemTop + 0.07 * rho * rho
    const h = 0.1 + rng() * 0.1
    parts.push(
      buildTube(
        [V(x, y - 0.03, z), V(x + (rng() - 0.5) * 0.03, y + h * 0.5, z + (rng() - 0.5) * 0.03), V(x + (rng() - 0.5) * 0.05, y + h, z + (rng() - 0.5) * 0.05)],
        {
          baseR: 0.03 + rng() * 0.01,
          tipR: 0.017,
          palette,
          seed: seed + i * 3,
          radial: 5,
          density: 24,
          capRings: 1,
          flare: 0,
          baseAlgae: 0,
          tipPale: 0.45,
          bump: 0.1,
          detail: 0.04,
        }
      )
    )
  }

  // Occasional second tier
  if (rng() < 0.55) {
    const y2 = stemTop + 0.38
    parts.push(
      buildTube([V(0.06, stemTop + 0.05, 0), V(0.09, stemTop + 0.2, 0.02), V(0.1, y2 + 0.02, 0.03)], {
        baseR: 0.06,
        tipR: 0.045,
        palette,
        seed: seed + 2,
        radial: 6,
        density: 14,
        capRings: 0,
        flare: 0.2,
        tipPale: 0,
      })
    )
    const plate2 = buildPlate({
      radius: plateR * 0.5,
      thickness: 0.08,
      edge: 0.022,
      cup: 0.06,
      ruffle: 0.01,
      ruffleFreq: 5,
      rib: 0.01,
      ribFreq: 16,
      seed: seed + 11,
      rings: low ? 7 : 10,
      segments: low ? 28 : 40,
      palette,
      under: 0.5,
    })
    plate2.rotateZ((rng() - 0.5) * 0.14)
    plate2.translate(0.1, y2, 0.03)
    parts.push(plate2)
  }
  return parts
}

function buildFoliose(rng, palette, seed, low) {
  const parts = [
    buildPad({ radius: 0.36, height: 0.2, seed, palette, low, sink: 0.1 }),
  ]
  const n = low ? 4 : 5
  const pPos = new THREE.Vector3()
  const ONE = new THREE.Vector3(1, 1, 1)
  const axis = new THREE.Vector3()
  const q1 = new THREE.Quaternion()
  const spin = new THREE.Quaternion()
  const m = new THREE.Matrix4()

  for (let i = 0; i < n; i++) {
    const phi = (i / n) * Math.PI * 2 + rng() * 0.7
    const r = 0.42 + rng() * 0.16
    const plate = buildPlate({
      radius: r,
      thickness: 0.045,
      edge: 0.016,
      cup: 0.2,
      ruffle: 0.03 + rng() * 0.02,
      ruffleFreq: 5 + Math.floor(rng() * 4),
      rib: 0.008,
      ribFreq: 14,
      ring: 0.01,
      lobe: 0.18,
      seed: seed + i * 11,
      rings: low ? 7 : 9,
      segments: low ? 28 : 36,
      palette,
      under: 0.7,
    })

    // Tilt the plate so its face turns inward (outer edge rises like a petal)
    const alpha = 0.55 + rng() * 0.5
    const dx = Math.cos(phi)
    const dz = Math.sin(phi)
    axis.set(-dz, 0, dx).normalize()
    q1.setFromAxisAngle(axis, alpha)
    spin.setFromAxisAngle(UP, rng() * Math.PI * 2)
    q1.multiply(spin)

    // Lowest edge of the tilted plate should land on the pad, not hover above it
    pPos.set(
      dx * (0.1 + r * Math.cos(alpha) * 0.45),
      r * Math.sin(alpha) * 0.92 - 0.04 + i * 0.02,
      dz * (0.1 + r * Math.cos(alpha) * 0.45)
    )
    m.compose(pPos, q1, ONE)
    plate.applyMatrix4(m)
    parts.push(plate)
  }
  return parts
}

function buildMound(rng, palette, seed, low) {
  const parts = [
    buildDome({ radius: 0.56, seed, palette, low }),
  ]
  const lobe = buildDome({
    radius: 0.34,
    seed: seed + 3,
    palette,
    low,
    grooveFreq: 3.0,
    squash: 0.66,
  })
  const a = rng() * Math.PI * 2
  lobe.translate(Math.cos(a) * 0.42, -0.03, Math.sin(a) * 0.38)
  parts.push(lobe)
  return parts
}

function buildFan(rng, palette, seed, low) {
  const parts = [buildPad({ radius: 0.28, height: 0.1, seed, palette, low })]
  const maxDepth = low ? 4 : 5
  const segs = []

  const grow = (start, angle, length, radius, depth) => {
    const pts = [start.clone()]
    const p = start.clone()
    let a = angle
    for (let i = 0; i < 3; i++) {
      a += (rng() - 0.5) * 0.16
      if (Math.abs(a) > 0.9) a *= 0.94
      p.x += (-Math.sin(a) * length) / 3
      p.y += (Math.cos(a) * length) / 3
      p.z += (rng() - 0.5) * 0.02
      pts.push(p.clone())
    }
    const terminal = depth >= maxDepth
    segs.push({
      pts,
      baseR: radius,
      tipR: radius * (terminal ? 0.45 : 0.8),
      terminal,
      depth,
    })
    if (!terminal) {
      const kids = rng() < 0.2 ? 3 : 2
      for (let k = 0; k < kids; k++) {
        const off =
          kids === 2
            ? (k === 0 ? -1 : 1) * (0.22 + rng() * 0.16)
            : (k - 1) * (0.3 + rng() * 0.08)
        grow(p, a + off, length * (0.78 + rng() * 0.1), radius * 0.8, depth + 1)
      }
    }
  }

  grow(V(0, -0.1, 0), (rng() - 0.5) * 0.1, 0.32, 0.05, 0)

  segs.forEach((s, idx) => {
    parts.push(
      buildTube(s.pts, {
        baseR: s.baseR,
        tipR: s.tipR,
        palette,
        seed: seed + idx * 3,
        radial: low ? 5 : 6,
        density: 12,
        capRings: s.terminal ? 1 : 0,
        flat: 0.7,
        flare: 0.25,
        bump: 0.08,
        detail: 0.04,
        tipPale: s.terminal ? 0.4 : 0,
        baseAlgae: s.depth === 0 ? 0.3 : 0.03,
      })
    )
  })
  return parts
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

export const CORAL_GROWTH_FORMS = [
  "branching",
  "finger",
  "table",
  "shelf",
  "mound",
  "fan",
]

/**
 * @param {object} o
 * @param {string} o.growthForm one of CORAL_GROWTH_FORMS
 * @param {THREE.Color[]} o.palette [deep, mid, light] in that order
 * @param {number} o.seed deterministic seed
 * @param {"high"|"low"} [o.quality]
 * @returns {THREE.BufferGeometry} single merged geometry with
 *   position, normal, uv and colour attributes
 */
export function buildCoralGeometry({ growthForm, palette, seed, quality = "high" }) {
  const low = quality === "low"
  const rng = createRng(seed)

  let parts
  switch (growthForm) {
    case "finger":
      parts = buildFinger(rng, palette, seed, low)
      break
    case "table":
      parts = buildTable(rng, palette, seed, low)
      break
    case "shelf":
      parts = buildFoliose(rng, palette, seed, low)
      break
    case "mound":
      parts = buildMound(rng, palette, seed, low)
      break
    case "fan":
      parts = buildFan(rng, palette, seed, low)
      break
    case "branching":
    default:
      parts = buildStaghorn(rng, palette, seed, low)
      break
  }

  const geometry = mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  if (!geometry) {
    throw new Error(`[coral] attribute mismatch while merging "${growthForm}"`)
  }
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
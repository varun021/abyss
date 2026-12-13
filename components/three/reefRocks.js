import * as THREE from "three"
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js"
import {
  fbm3D,
  getBackgroundRidges,
  getLayeredRockPlacements,
  hash2D,
  sampleSeabedHeight,
} from "./reefEnvironmentData"

/**
 * Procedural reef rock.
 *
 * Every form starts from a densely subdivided sphere, is welded into an
 * INDEXED mesh (so normals are smooth, unlike the old non-indexed icosahedron
 * that rendered faceted), then displaced by:
 *   - low-frequency lumps          (overall silhouette)
 *   - ridged noise                 (crests and cracks)
 *   - pits                         (porous limestone)
 *   - smooth terraces along Y      (sedimentary strata)
 *   - a flattened, sunk base       (so rocks sit in the sand)
 * and gets baked vertex colours (concavity AO, silt at the base, algae on
 * upward-facing surfaces). Forms differ in proportions and noise recipe so
 * the reef does not read as one rock repeated.
 */

const lerp = THREE.MathUtils.lerp
const sstep = (e0, e1, x) => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

export const SEABED_Y = -2.1

const KINDS = {
  // Rounded, weathered boulder
  boulder: {
    sx: 1.0, sy: 0.74, sz: 0.92, macro: 0.2, mf: 1.3, ridge: 0.1, rf: 2.4,
    pit: 0.0, strata: 0.12, sf: 3.0, overhang: 0.0, algae: 0.55,
  },
  // Tall angular ledge with strong terraces
  slab: {
    sx: 0.92, sy: 1.25, sz: 0.66, macro: 0.17, mf: 1.1, ridge: 0.2, rf: 2.0,
    pit: 0.03, strata: 0.6, sf: 4.2, overhang: 0.05, algae: 0.4,
  },
  // Wide, low shelf with an undercut
  shelf: {
    sx: 1.3, sy: 0.52, sz: 1.0, macro: 0.24, mf: 1.2, ridge: 0.12, rf: 2.6,
    pit: 0.02, strata: 0.42, sf: 5.0, overhang: 0.3, algae: 0.6,
  },
  // Pitted, porous limestone
  knobby: {
    sx: 0.95, sy: 0.84, sz: 0.95, macro: 0.3, mf: 2.0, ridge: 0.06, rf: 3.6,
    pit: 0.2, strata: 0.05, sf: 3.0, overhang: 0.0, algae: 0.5,
  },
  // Background ridge forms (silhouette only; seen through fog)
  ridgeA: {
    sx: 1.0, sy: 0.55, sz: 0.62, macro: 0.2, mf: 0.9, ridge: 0.14, rf: 1.6,
    pit: 0, strata: 0.2, sf: 2.5, overhang: 0, algae: 0.2,
  },
  ridgeB: {
    sx: 1.0, sy: 0.75, sz: 0.58, macro: 0.16, mf: 0.8, ridge: 0.2, rf: 1.4,
    pit: 0, strata: 0.5, sf: 3.2, overhang: 0.08, algae: 0.2,
  },
  ridgeC: {
    sx: 1.0, sy: 0.65, sz: 0.66, macro: 0.3, mf: 1.4, ridge: 0.12, rf: 1.8,
    pit: 0, strata: 0.15, sf: 2.5, overhang: 0, algae: 0.2,
  },
  // Pebbles
  pebbleA: {
    sx: 1.0, sy: 0.55, sz: 0.85, macro: 0.2, mf: 1.6, ridge: 0.05, rf: 3.0,
    pit: 0, strata: 0, sf: 3, overhang: 0, algae: 0.2,
  },
  pebbleB: {
    sx: 1.0, sy: 0.4, sz: 0.7, macro: 0.3, mf: 2.2, ridge: 0.12, rf: 3.4,
    pit: 0, strata: 0.3, sf: 4, overhang: 0, algae: 0.2,
  },
}

function buildRockGeometry(kindName, seed, detail) {
  const k = KINDS[kindName]
  let g = new THREE.IcosahedronGeometry(1, detail)
  g.deleteAttribute("normal")
  g.deleteAttribute("uv")
  g = mergeVertices(g, 1e-4)

  const pos = g.attributes.position
  const n = pos.count
  const radii = new Float32Array(n)
  const d = new THREE.Vector3()
  const p = new THREE.Vector3()
  const baseY = -0.2 * k.sy

  for (let i = 0; i < n; i++) {
    d.fromBufferAttribute(pos, i).normalize()

    let r = 1
    r += (fbm3D(d.x * k.mf + 11, d.y * k.mf + 7, d.z * k.mf + 3, 3, seed) - 0.5) * 2 * k.macro

    const rg = fbm3D(d.x * k.rf + 5, d.y * k.rf * 1.3 + 9, d.z * k.rf + 1, 3, seed + 9)
    r += (1 - Math.abs(rg * 2 - 1) - 0.5) * k.ridge

    if (k.pit > 0) {
      const pn = fbm3D(d.x * 5.5 + 2, d.y * 5.5 + 8, d.z * 5.5 + 4, 2, seed + 21)
      r -= sstep(0.6, 0.78, pn) * k.pit
    }
    // fine surface grain
    r += (fbm3D(d.x * 9, d.y * 9, d.z * 9, 2, seed + 41) - 0.5) * 0.035
    radii[i] = r

    p.copy(d).multiplyScalar(r)
    p.x *= k.sx
    p.y *= k.sy
    p.z *= k.sz

    // Overhang: the upper body is wider than the base
    if (k.overhang > 0) {
      const w = 1 + k.overhang * sstep(-0.15 * k.sy, 0.4 * k.sy, p.y)
      p.x *= w
      p.z *= w
    }

    // Terraces: flat ledges joined by steep risers
    if (k.strata > 0) {
      const t =
        p.y * k.sf +
        (fbm3D(p.x * 1.5, p.y * 0.5, p.z * 1.5, 2, seed + 31) - 0.5) * 0.9
      const f = Math.floor(t)
      const terr = (f + sstep(0.25, 0.75, t - f)) / k.sf
      p.y = lerp(p.y, terr, k.strata)
    }

    // Flatten and compress the base so it tucks into the sand
    if (p.y < baseY) p.y = baseY + (p.y - baseY) * 0.22
    p.y = Math.max(p.y, -0.34 * k.sy)

    pos.setXYZ(i, p.x, p.y, p.z)
  }

  g.computeVertexNormals()

  // Baked vertex colours: multipliers around 1 (instance colour supplies hue)
  const nrm = g.attributes.normal
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const ny = nrm.getY(i)

    // concavity: recessed vertices are darker
    let v = THREE.MathUtils.clamp(0.62 + (radii[i] - 1) * 1.9, 0.38, 1.05)
    // darker toward the base (silt, shade)
    v *= 0.72 + 0.28 * sstep(-0.3 * k.sy, 0.25 * k.sy, y)

    let rC = v
    let gC = v
    let bC = v

    // algae / biofilm on upward-facing surfaces, patchy
    const patch = sstep(0.4, 0.7, fbm3D(x * 2.2 + 5, y * 2.2, z * 2.2 + 9, 3, seed + 51))
    const top = sstep(0.35, 0.85, ny) * patch * k.algae
    rC *= 1 - top * 0.22
    gC *= 1 + top * 0.18
    bC *= 1 - top * 0.3

    // sandy silt dusting near the base
    const silt = (1 - sstep(-0.2 * k.sy, 0.12 * k.sy, y)) * 0.55
    rC = lerp(rC, rC * 1.25, silt)
    gC = lerp(gC, gC * 1.12, silt)
    bC = lerp(bC, bC * 0.92, silt)

    colors[i * 3] = Math.min(rC, 1.3)
    colors[i * 3 + 1] = Math.min(gC, 1.3)
    colors[i * 3 + 2] = Math.min(bC, 1.3)
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3))

  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

/**
 * Builds geometries, per-variant instance lists, and a heightAt(x, z) query
 * (ray cast onto the rocks) so corals can sit on top of rocks.
 */
export function createRockField({ isMobile = false } = {}) {
  const dRock = isMobile ? 8 : 12
  const dRidge = isMobile ? 6 : 8
  const dPebble = isMobile ? 2 : 3

  const rockKinds = ["boulder", "slab", "shelf", "knobby"]
  const ridgeKinds = ["ridgeA", "ridgeB", "ridgeC"]
  const pebbleKinds = ["pebbleA", "pebbleB"]

  const rockGeoms = rockKinds.map((k, i) => buildRockGeometry(k, 101 + i * 17, dRock))
  const ridgeGeoms = ridgeKinds.map((k, i) => buildRockGeometry(k, 301 + i * 19, dRidge))
  const pebbleGeoms = pebbleKinds.map((k, i) => buildRockGeometry(k, 501 + i * 23, dPebble))

  const dummy = new THREE.Object3D()
  const matrixOf = (pos, rot, scl) => {
    dummy.position.set(pos[0], pos[1], pos[2])
    dummy.rotation.set(rot[0], rot[1], rot[2])
    dummy.scale.set(scl[0], scl[1], scl[2])
    dummy.updateMatrix()
    return dummy.matrix.clone()
  }
  const floorAt = (x, z) => SEABED_Y + sampleSeabedHeight(x, z)

  // --- Rocks ---------------------------------------------------------------
  const rockBatches = rockGeoms.map((geometry) => ({ geometry, items: [] }))
  const placements = getLayeredRockPlacements()
  const SCALE = 0.95

  placements.forEach(([x, z, sx, sy, sz, rotY, hex, layer, variant = 0], i) => {
    const s = [sx * SCALE, sy * SCALE, sz * SCALE]
    const fy = floorAt(x, z)
    const item = {
      variant,
      layer,
      x,
      z,
      radius: Math.max(sx, sz) * SCALE,
      matrix: matrixOf(
        [x, fy + sy * 0.06, z],
        [(hash2D(i, 1, 201) - 0.5) * 0.18, rotY, (hash2D(i, 2, 201) - 0.5) * 0.18],
        s
      ),
      // instance colours are authored very dark; lift albedo so form reads
      color: new THREE.Color(hex).multiplyScalar(1.9),
    }
    rockBatches[variant % rockBatches.length].items.push(item)
  })

  // --- Pebbles: clustered around rocks, plus a few loose ones ----------------
  const tones = ["#4a6164", "#635d55", "#556b67", "#3b4f54"]
  const pebbleBatches = pebbleGeoms.map((geometry) => ({ geometry, items: [] }))
  let pi = 0
  const addPebble = (x, z, size) => {
    const v = pi % pebbleBatches.length
    pebbleBatches[v].items.push({
      matrix: matrixOf(
        [x, floorAt(x, z) + size * 0.04, z],
        [hash2D(pi, 6, 307) * 0.4, hash2D(pi, 7, 307) * Math.PI * 2, hash2D(pi, 8, 307) * 0.4],
        [size * 1.2, size * 0.9, size]
      ),
      color: new THREE.Color(tones[pi % tones.length]).multiplyScalar(0.5),
    })
    pi++
  }

  const perRock = isMobile ? 2 : 4
  rockBatches.forEach((b) =>
    b.items.forEach((r) => {
      if (r.layer === "bg") return
      for (let j = 0; j < perRock; j++) {
        const a = hash2D(pi + j, 1, 411) * Math.PI * 2
        const rad = r.radius * (1.0 + hash2D(pi + j, 2, 411) * 0.55)
        addPebble(
          r.x + Math.cos(a) * rad,
          r.z + Math.sin(a) * rad * 0.8,
          0.1 + hash2D(pi + j, 3, 411) * 0.2
        )
      }
    })
  )
  const loose = isMobile ? 8 : 16
  for (let j = 0; j < loose; j++) {
    addPebble(
      lerp(-6.5, 7.8, hash2D(j, 3, 307)),
      lerp(-8.5, -0.8, hash2D(j, 4, 307)),
      0.1 + hash2D(j, 5, 307) * 0.22
    )
  }

  // --- Background ridges -----------------------------------------------------
  const ridgeBatches = ridgeGeoms.map((geometry) => ({ geometry, items: [] }))
  getBackgroundRidges().forEach(([x, z, sx, sy, sz, rotY, variant], i) => {
    ridgeBatches[variant % ridgeBatches.length].items.push({
      matrix: matrixOf([x, floorAt(x, z) + sy * 0.12, z], [0, rotY, 0], [sx, sy, sz]),
      color: null,
    })
  })

  // --- Height queries (corals sitting on rocks) --------------------------------
  const probeMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  const probes = []
  rockBatches.forEach((b) =>
    b.items.forEach((it) => {
      const m = new THREE.Mesh(b.geometry, probeMat)
      m.matrixAutoUpdate = false
      m.matrix.copy(it.matrix)
      m.matrixWorld.copy(it.matrix)
      probes.push(m)
    })
  )
  const raycaster = new THREE.Raycaster()
  const origin = new THREE.Vector3()
  const down = new THREE.Vector3(0, -1, 0)

  /** World Y of the highest rock surface at (x, z), or null if none. */
  function heightAt(x, z) {
    origin.set(x, 40, z)
    raycaster.set(origin, down)
    const hits = raycaster.intersectObjects(probes, false)
    return hits.length ? hits[0].point.y : null
  }

  function dispose() {
    ;[...rockGeoms, ...ridgeGeoms, ...pebbleGeoms].forEach((g) => g.dispose())
    probeMat.dispose()
  }

  return {
    rocks: rockBatches.filter((b) => b.items.length),
    pebbles: pebbleBatches.filter((b) => b.items.length),
    ridges: ridgeBatches.filter((b) => b.items.length),
    heightAt,
    floorAt,
    dispose,
  }
}

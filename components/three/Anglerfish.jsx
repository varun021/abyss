"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js"
import { createRng, fbm3D } from "./reefEnvironmentData"

// Built nose +X; the lure tip sits at LURE_TIP. The component rotates it to
// face -X and offsets it so the lure tip is at its group's origin.
const LURE_TIP = new THREE.Vector3(0.85, 0.45, 0)
const JAW_PIVOT = new THREE.Vector3(0.02, -0.16, 0) // lower jaw hinge
const TAIL_PIVOT = new THREE.Vector3(-0.42, 0, 0)
const PEC_PIVOT = new THREE.Vector3(0.1, -0.1, 0.26) // |z|; mirrored for the other side

const SKIN = new THREE.Color("#4a3b34")
const SKIN_LIGHT = new THREE.Color("#6a574b")
const SKIN_BELLY = new THREE.Color("#7b685a")
const FIN = new THREE.Color("#3a2e2a")
const FIN_RAY = new THREE.Color("#5b483e")

const sstep = (e0, e1, x) => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Unit sphere welded to an indexed mesh, so normals come out smooth. */
function weldedSphere(w, h, phiStart = 0, phiLen = Math.PI * 2, thetaStart = 0, thetaLen = Math.PI) {
  let g = new THREE.SphereGeometry(1, w, h, phiStart, phiLen, thetaStart, thetaLen)
  g.deleteAttribute("normal")
  g.deleteAttribute("uv")
  g = mergeVertices(g, 1e-5)
  return g
}

/** Lumpy, warty skin: displace a unit sphere and bake a mottled colour. */
function skinSphere(g, { sx, sy, sz, lump, wart, seed, belly = true }) {
  const pos = g.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const p = new THREE.Vector3()
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
    const l = fbm3D(p.x * 2.2 + 3, p.y * 2.2, p.z * 2.2 + 7, 3, seed) - 0.5
    const wn = fbm3D(p.x * 9 + 1, p.y * 9, p.z * 9 + 4, 2, seed + 12)
    const w = Math.max(0, wn - 0.6) * wart
    const r = 1 + l * lump + w
    const mottle = fbm3D(p.x * 5, p.y * 5, p.z * 5, 3, seed + 31)
    c.copy(SKIN).lerp(SKIN_LIGHT, sstep(0.35, 0.8, mottle) * 0.7)
    if (belly) c.lerp(SKIN_BELLY, sstep(0.1, -0.7, p.y) * 0.55)
    c.lerp(SKIN_LIGHT, sstep(0.0, 0.25, w) * 0.5)
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
    pos.setXYZ(i, p.x * sx * r, p.y * sy * r, p.z * sz * r)
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

/** Fin membrane as a strip with alternating ray colours. points are [x, y, z]. */
function finStrip(base, tip) {
  const pos = []
  const col = []
  const n = base.length - 1
  for (let i = 0; i < n; i++) {
    const ray = i % 2 === 0 ? FIN_RAY : FIN
    const next = (i + 1) % 2 === 0 ? FIN_RAY : FIN
    const quad = [
      [base[i], FIN, ray],
      [base[i + 1], FIN, next],
      [tip[i + 1], next, next],
      [base[i], FIN, ray],
      [tip[i + 1], next, next],
      [tip[i], ray, ray],
    ]
    // [point, root colour, tip colour]: roots are darker, tips follow the ray
    quad.forEach(([p, , cTip], k) => {
      pos.push(...p)
      const isTip = k === 2 || k === 4 || k === 5
      const cc = isTip ? cTip : FIN
      col.push(cc.r, cc.g, cc.b)
    })
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

const range = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n))

/** A row of needle teeth along an arc, curved back into the mouth. */
function teethRow({ count, x0, xr, zr, y0, dir, seed, scale = 1, jawOrigin = [0, 0, 0] }) {
  const rng = createRng(seed)
  const parts = []
  for (let i = 0; i < count; i++) {
    const a = (i / (count - 1) - 0.5) * 1.75
    const h = (0.06 + rng() * 0.08) * scale * (1 - Math.abs(a) * 0.25)
    const r = 0.011 + rng() * 0.008
    const tooth = new THREE.ConeGeometry(r, h, 5, 1)
    // ConeGeometry points +Y. Upper teeth (dir -1) point down, lower up; both
    // curve backward (toward -x) like a real angler's.
    tooth.rotateZ(dir < 0 ? Math.PI - 0.3 : 0.3)
    tooth.translate(
      x0 + Math.cos(a) * xr - jawOrigin[0],
      y0 + dir * h * 0.45 - jawOrigin[1] + (rng() - 0.5) * 0.01,
      Math.sin(a) * zr - jawOrigin[2]
    )
    parts.push(tooth.toNonIndexed())
    tooth.dispose()
  }
  const merged = mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  return merged
}

function createAnglerGeometries() {
  // Body: a lumpy, warty ellipsoid
  const body = skinSphere(weldedSphere(44, 30), {
    sx: 0.483, sy: 0.378, sz: 0.336, lump: 0.3, wart: 0.5, seed: 11,
  })

  // Lower jaw: protruding half-shell, hinged at JAW_PIVOT (coordinates are
  // relative to the hinge so the jaw group can rotate around it).
  const jaw = skinSphere(weldedSphere(32, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), {
    sx: 0.45, sy: 0.2, sz: 0.3, lump: 0.18, wart: 0.4, seed: 47,
  })
  jaw.translate(0.22 - JAW_PIVOT.x, -0.12 - JAW_PIVOT.y, 0)

  // Dark mouth interior, riding inside the lower jaw
  const cavity = weldedSphere(20, 10)
  cavity.scale(0.36, 0.07, 0.25)
  cavity.translate(0.22 - JAW_PIVOT.x, -0.115 - JAW_PIVOT.y, 0)
  cavity.computeVertexNormals()

  // Tail fan, relative to TAIL_PIVOT
  const tail = finStrip(
    range(14, (f) => [0, THREE.MathUtils.lerp(-0.08, 0.1, f), 0]),
    range(14, (f) => [-0.2 - 0.22 * Math.sin(Math.PI * f), THREE.MathUtils.lerp(-0.3, 0.32, f), 0])
  )

  // Dorsal fin (world coordinates, a small sail behind the head)
  const dorsal = finStrip(
    range(6, (f) => [THREE.MathUtils.lerp(-0.08, -0.34, f), 0.3 - 0.07 * f, 0]),
    range(6, (f) => [THREE.MathUtils.lerp(-0.14, -0.4, f), 0.3 - 0.07 * f + 0.17 * Math.sin(Math.PI * (0.15 + 0.7 * f)), 0])
  )

  // Pectoral fin on the +z side, relative to PEC_PIVOT; the other side is a mirrored copy
  const pec = finStrip(
    [[0.05, 0, 0], [0.0, -0.01, 0], [-0.05, -0.02, 0], [-0.09, -0.03, 0]],
    [[-0.02, -0.04, 0.2], [-0.09, -0.07, 0.25], [-0.16, -0.09, 0.22], [-0.2, -0.08, 0.14]]
  )

  // Illicium (the rod) from the top of the head to the lure
  const rod = new THREE.TubeGeometry(
    new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.12, 0.34, 0), new THREE.Vector3(0.45, 0.8, 0), LURE_TIP),
    20,
    0.012,
    6
  )
  const rodColors = new Float32Array(rod.attributes.position.count * 3)
  for (let i = 0; i < rod.attributes.position.count; i++) {
    rodColors[i * 3] = FIN_RAY.r
    rodColors[i * 3 + 1] = FIN_RAY.g
    rodColors[i * 3 + 2] = FIN_RAY.b
  }
  rod.setAttribute("color", new THREE.BufferAttribute(rodColors, 3))

  // Needle teeth: an outer and an inner row on each jaw
  const upperTeeth = mergeGeometries(
    [
      teethRow({ count: 12, x0: 0.4, xr: 0.09, zr: 0.25, y0: -0.03, dir: -1, seed: 5 }),
      teethRow({ count: 9, x0: 0.36, xr: 0.08, zr: 0.19, y0: -0.04, dir: -1, seed: 6, scale: 0.7 }),
    ],
    false
  )
  const lowerTeeth = mergeGeometries(
    [
      teethRow({ count: 12, x0: 0.44, xr: 0.1, zr: 0.26, y0: -0.12, dir: 1, seed: 9, jawOrigin: [JAW_PIVOT.x, JAW_PIVOT.y, 0] }),
      teethRow({ count: 8, x0: 0.4, xr: 0.09, zr: 0.19, y0: -0.12, dir: 1, seed: 10, scale: 0.7, jawOrigin: [JAW_PIVOT.x, JAW_PIVOT.y, 0] }),
    ],
    false
  )

  // Eyes: pale ball with a dark pupil, one per side
  const eyeParts = []
  for (const sz of [1, -1]) {
    const ball = weldedSphere(16, 12)
    ball.scale(0.045, 0.045, 0.045)
    ball.translate(0.33, 0.12, 0.2 * sz)
    const pupil = weldedSphere(12, 8)
    pupil.scale(0.024, 0.024, 0.024)
    pupil.translate(0.345, 0.135, 0.236 * sz)
    for (const [g, hex] of [[ball, "#a8aa84"], [pupil, "#060505"]]) {
      const col = new Float32Array(g.attributes.position.count * 3)
      const c = new THREE.Color(hex)
      for (let i = 0; i < g.attributes.position.count; i++) {
        col[i * 3] = c.r
        col[i * 3 + 1] = c.g
        col[i * 3 + 2] = c.b
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3))
      g.computeVertexNormals()
      // both spheres are indexed and have position/normal/color, so they merge
      eyeParts.push(g)
    }
  }
  const eyes = mergeGeometries(eyeParts, false)
  eyeParts.forEach((g) => g.dispose())

  return { body, jaw, cavity, tail, dorsal, pec, rod, upperTeeth, lowerTeeth, eyes }
}

/**
 * Deep-sea anglerfish, invisible until its own lure lights it. Materials
 * ignore fog (fog would black it out at this depth); with almost no ambient
 * light left in the abyss, the point light at the lure is what reveals it.
 * Its jaw works slowly, the tail sweeps and the pectorals fan, all driven
 * from useFrame (it is only on screen for a moment, so this is cheap).
 */
export default function Anglerfish() {
  const geos = useMemo(() => createAnglerGeometries(), [])
  const skinMat = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, fog: false }),
    []
  )
  const finMat = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, fog: false }),
    []
  )
  const eyeMat = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, fog: false }),
    []
  )
  const cavityMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#080505", fog: false }), [])
  const teethMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#e2dccb", roughness: 0.35, fog: false }),
    []
  )
  const escaMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#d8fff4", fog: false, toneMapped: false }), [])

  const jawRef = useRef()
  const tailRef = useRef()
  const pecARef = useRef()
  const pecBRef = useRef()

  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose())
      ;[skinMat, finMat, eyeMat, cavityMat, teethMat, escaMat].forEach((m) => m.dispose())
    },
    [geos, skinMat, finMat, eyeMat, cavityMat, teethMat, escaMat]
  )

  useFrame((state) => {
    const t = state.clock.elapsedTime
    // Jaw: a slow open-and-close, like breathing; negative z-rotation drops the chin
    if (jawRef.current) jawRef.current.rotation.z = -(0.18 + 0.12 * Math.sin(t * 0.9))
    if (tailRef.current) tailRef.current.rotation.y = Math.sin(t * 1.4) * 0.28
    const flap = 0.25 + 0.3 * Math.sin(t * 1.7)
    if (pecARef.current) pecARef.current.rotation.x = flap
    if (pecBRef.current) pecBRef.current.rotation.x = -flap
  })

  // Rotated to face -X; the lure tip ends up at the group origin.
  return (
    <group rotation={[0, Math.PI, 0]} position={[LURE_TIP.x, -LURE_TIP.y, LURE_TIP.z]}>
      <mesh geometry={geos.body} material={skinMat} frustumCulled={false} />
      <mesh geometry={geos.eyes} material={eyeMat} frustumCulled={false} />
      <mesh geometry={geos.rod} material={skinMat} frustumCulled={false} />
      <mesh geometry={geos.upperTeeth} material={teethMat} frustumCulled={false} />
      <mesh geometry={geos.dorsal} material={finMat} frustumCulled={false} />

      {/* the bulb at the end of the rod: this is the lure, at the group origin of AbyssLife */}
      <mesh position={LURE_TIP} frustumCulled={false}>
        <sphereGeometry args={[0.028, 12, 8]} />
        <primitive object={escaMat} attach="material" />
      </mesh>

      <group ref={jawRef} position={JAW_PIVOT}>
        <mesh geometry={geos.jaw} material={skinMat} frustumCulled={false} />
        <mesh geometry={geos.cavity} material={cavityMat} frustumCulled={false} />
        <mesh geometry={geos.lowerTeeth} material={teethMat} frustumCulled={false} />
      </group>

      <group ref={tailRef} position={TAIL_PIVOT}>
        <mesh geometry={geos.tail} material={finMat} frustumCulled={false} />
      </group>

      <group ref={pecARef} position={[PEC_PIVOT.x, PEC_PIVOT.y, PEC_PIVOT.z]}>
        <mesh geometry={geos.pec} material={finMat} frustumCulled={false} />
      </group>
      <group ref={pecBRef} position={[PEC_PIVOT.x, PEC_PIVOT.y, -PEC_PIVOT.z]} scale={[1, 1, -1]}>
        <mesh geometry={geos.pec} material={finMat} frustumCulled={false} />
      </group>
    </group>
  )
}
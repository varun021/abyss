"use client"

import { useEffect, useMemo } from "react"
import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"

// Built nose +X; the lure tip sits at LURE_TIP. The component rotates it to
// face -X and offsets it so the lure tip is at its group's origin.
const LURE_TIP = new THREE.Vector3(0.85, 0.45, 0)

function createAnglerGeometries() {
  const parts = []

  const body = new THREE.SphereGeometry(0.42, 22, 16)
  body.scale(1.15, 0.9, 0.8)
  parts.push(body)

  // Protruding lower jaw (lower half-sphere)
  const jaw = new THREE.SphereGeometry(0.36, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
  jaw.scale(1.15, 0.55, 0.78)
  jaw.translate(0.2, -0.1, 0)
  parts.push(jaw)

  // Tail fin
  const tail = new THREE.BufferGeometry()
  tail.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-0.42, 0.05, 0, -0.8, 0.3, 0, -0.8, -0.25, 0, -0.42, -0.08, 0], 3)
  )
  tail.setIndex([0, 1, 2, 0, 2, 3])
  parts.push(tail)

  // Illicium (the rod) from the top of the head to the lure.
  const rod = new THREE.TubeGeometry(
    new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.12, 0.34, 0), new THREE.Vector3(0.45, 0.8, 0), LURE_TIP),
    16,
    0.012,
    5
  )
  parts.push(rod)

  // Positions only, so every part has the same attributes for the merge.
  const flat = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone()
    g.deleteAttribute("normal")
    g.deleteAttribute("uv")
    return g
  })
  const merged = mergeGeometries(flat, false)
  parts.forEach((p) => p.dispose())
  flat.forEach((p) => p.dispose())
  merged.computeVertexNormals()

  // Needle teeth along the upper and lower jaw fronts.
  const teeth = []
  for (let i = 0; i < 9; i++) {
    const a = ((i / 8) - 0.5) * 1.6
    for (const [y, flip] of [[-0.02, Math.PI], [-0.12, 0]]) {
      const tooth = new THREE.ConeGeometry(0.016, 0.1, 5)
      tooth.rotateZ(flip)
      tooth.translate(0.42 + Math.cos(a) * 0.08, y, Math.sin(a) * 0.24)
      teeth.push(tooth.toNonIndexed())
      tooth.dispose()
    }
  }
  const teethGeo = mergeGeometries(teeth, false)
  teeth.forEach((t) => t.dispose())

  return { body: merged, teeth: teethGeo }
}

/**
 * Deep-sea anglerfish, invisible until its own lure lights it. Materials
 * ignore fog (fog would black it out at this depth); with almost no ambient
 * light left in the abyss, the point light at the lure is what reveals it.
 */
export default function Anglerfish() {
  const geos = useMemo(() => createAnglerGeometries(), [])
  const bodyMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#3b302b", roughness: 0.85, fog: false }),
    []
  )
  const teethMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#d9d3c4", roughness: 0.4, fog: false }),
    []
  )
  useEffect(
    () => () => {
      geos.body.dispose()
      geos.teeth.dispose()
      bodyMat.dispose()
      teethMat.dispose()
    },
    [geos, bodyMat, teethMat]
  )

  // Rotated to face -X; the lure tip ends up at the group origin.
  return (
    <group rotation={[0, Math.PI, 0]} position={[LURE_TIP.x, -LURE_TIP.y, LURE_TIP.z]}>
      <mesh geometry={geos.body} material={bodyMat} frustumCulled={false} />
      <mesh geometry={geos.teeth} material={teethMat} frustumCulled={false} />
    </group>
  )
}

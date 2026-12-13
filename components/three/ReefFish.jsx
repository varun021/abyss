"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { createRng } from "./reefEnvironmentData"
import { addSwimBend, createPelagicFishGeometry, createPelagicFishTextures } from "./fishKit"
import { orientAlong } from "./GuideFish"

// Small reef fish circling coral heads (world space, inside the reef group).
const SCHOOLS = [
  // blue-green chromis
  { center: [3.6, -1.25, -2.8], radius: 0.9, count: 22, speed: 0.45, height: 0.35, scale: 0.2,
    palette: { back: [30, 104, 136], flank: [86, 190, 206], belly: [186, 232, 236] } },
  // yellow
  { center: [-3.8, -1.35, -5.3], radius: 0.7, count: 12, speed: -0.38, height: 0.25, scale: 0.22,
    palette: { back: [190, 150, 28], flank: [240, 206, 64], belly: [246, 228, 130] } },
  // orange anthias
  { center: [0.9, -1.15, -1.4], radius: 0.6, count: 16, speed: 0.55, height: 0.3, scale: 0.18,
    palette: { back: [180, 74, 40], flank: [236, 132, 82], belly: [244, 184, 140] } },
]

export default function ReefFish({ isMobile = false, model = null }) {
  const refs = useRef([])
  const time = useMemo(() => ({ value: 0 }), [])
  const tailFreq = useMemo(() => ({ value: 11 }), [])
  // A real model (fishModels.jsx) replaces the procedural geometry and
  // textures; it is then tinted per school by the palette's flank colour.
  const geometry = useMemo(() => model?.geometry ?? createPelagicFishGeometry({ finShade: 0.7 }), [model])

  const schools = useMemo(() => {
    const rng = createRng(31)
    return SCHOOLS.map((s) => {
      const count = isMobile ? Math.ceil(s.count * 0.6) : s.count
      const members = Array.from({ length: count }, () => ({
        angle: rng() * Math.PI * 2,
        r: s.radius * (0.55 + rng() * 0.7),
        y: (rng() - 0.5) * s.height,
        phase: rng() * Math.PI * 2,
        scale: s.scale * (0.8 + rng() * 0.4),
      }))
      const { map, bumpMap } = model
        ? { map: model.map, bumpMap: null }
        : createPelagicFishTextures({ ...s.palette, bars: false })
      const color = new THREE.Color(0xffffff)
      if (model) {
        if (!model.map && model.color) color.copy(model.color)
        color.multiply(new THREE.Color().setRGB(...s.palette.flank.map((v) => v / 255), THREE.SRGBColorSpace))
      }
      const material = new THREE.MeshStandardMaterial({
        color,
        map,
        bumpMap,
        bumpScale: 0.01,
        roughness: 0.4,
        metalness: 0.15,
        vertexColors: !model || model.hasColors,
        side: THREE.DoubleSide,
      })
      addSwimBend(material, time, tailFreq)
      return { ...s, members, material, map, bumpMap }
    })
  }, [isMobile, time, tailFreq, model])

  const scratch = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      dir: new THREE.Vector3(),
      m: new THREE.Matrix4(),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
    }),
    []
  )

  useEffect(
    () => () => {
      if (!model) geometry.dispose()
      schools.forEach((s) => {
        s.material.dispose()
        if (!model) {
          s.map.dispose()
          s.bumpMap.dispose()
        }
      })
    },
    [model, geometry, schools]
  )

  useFrame((state) => {
    const t = state.clock.elapsedTime
    time.value = t
    const { dummy, dir, m, a, b } = scratch
    for (let si = 0; si < schools.length; si++) {
      const s = schools[si]
      const mesh = refs.current[si]
      if (!mesh || !mesh.parent?.parent?.visible) continue
      for (let i = 0; i < s.members.length; i++) {
        const f = s.members[i]
        const ang = f.angle + t * s.speed * (1.2 - f.r / (s.radius * 2))
        const wobble = Math.sin(t * 0.8 + f.phase) * 0.12
        dummy.position.set(
          s.center[0] + Math.cos(ang) * (f.r + wobble),
          s.center[1] + f.y + Math.sin(t * 1.1 + f.phase) * 0.05,
          s.center[2] + Math.sin(ang) * (f.r + wobble)
        )
        // Tangent of the circle = swimming direction
        const sign = Math.sign(s.speed)
        dir.set(-Math.sin(ang) * sign, 0, Math.cos(ang) * sign).normalize()
        orientAlong(dummy.quaternion, dir, m, a, b)
        dummy.scale.setScalar(f.scale)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group>
      {schools.map((s, i) => (
        <instancedMesh
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          args={[geometry, s.material, s.members.length]}
          frustumCulled={false}
        />
      ))}
    </group>
  )
}

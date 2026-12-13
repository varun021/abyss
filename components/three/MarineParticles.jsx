"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { createRng } from "./reefEnvironmentData"

function createMarineSnowTexture() {
  const canvas = document.createElement("canvas")
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext("2d")

  const gradient = ctx.createRadialGradient(32, 32, 0.5, 32, 32, 28)
  gradient.addColorStop(0, "rgba(214, 232, 232, 0.72)")
  gradient.addColorStop(0.45, "rgba(176, 204, 206, 0.24)")
  gradient.addColorStop(1, "rgba(176, 204, 206, 0)")

  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export default function MarineParticles({ count = 260 }) {
  const pointsRef = useRef()
  const bounds = useMemo(
    () => ({ x: 18, yMin: -2.4, yMax: 7.2, zMin: -15, zMax: 5.5 }),
    []
  )

  const { positions, seeds, geometry } = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const seedArr = new Float32Array(count * 3)
    const rng = createRng(1729)

    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * bounds.x
      pos[i * 3 + 1] = THREE.MathUtils.lerp(
        bounds.yMin,
        bounds.yMax,
        rng()
      )
      pos[i * 3 + 2] = THREE.MathUtils.lerp(
        bounds.zMin,
        bounds.zMax,
        rng()
      )

      seedArr[i * 3] = rng() * Math.PI * 2
      seedArr[i * 3 + 1] = 0.35 + rng() * 0.65
      // Gentle downward/current drift with occasional slow upward eddy
      seedArr[i * 3 + 2] = (rng() - 0.58) * 0.028
    }

    const geom = new THREE.BufferGeometry()
    geom.setAttribute("position", new THREE.BufferAttribute(pos, 3))

    return { positions: pos, seeds: seedArr, geometry: geom }
  }, [count, bounds])

  const spriteMap = useMemo(() => createMarineSnowTexture(), [])

  useEffect(() => {
    return () => {
      geometry.dispose()
      spriteMap.dispose()
    }
  }, [geometry, spriteMap])

  useFrame((state, delta) => {
    if (!pointsRef.current) return
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const attr = geometry.attributes.position

    for (let i = 0; i < count; i++) {
      const i3 = i * 3
      const phase = seeds[i3]
      const speed = seeds[i3 + 1]
      const verticalDrift = seeds[i3 + 2]

      let x = positions[i3] + (0.04 + Math.sin(t * 0.22 * speed + phase) * 0.11) * dt
      let y = positions[i3 + 1] + (verticalDrift + Math.cos(t * 0.18 + phase) * 0.03) * dt
      let z = positions[i3 + 2] + Math.cos(t * 0.16 * speed + phase) * 0.08 * dt

      if (y > bounds.yMax) y = bounds.yMin + 0.15
      if (y < bounds.yMin) y = bounds.yMax - 0.15
      if (x > bounds.x * 0.5) x = -bounds.x * 0.5
      if (x < -bounds.x * 0.5) x = bounds.x * 0.5

      positions[i3] = x
      positions[i3 + 1] = y
      positions[i3 + 2] = z
    }

    attr.needsUpdate = true
  })

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        map={spriteMap}
        color="#c6dede"
        size={0.042}
        transparent
        opacity={0.26}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.NormalBlending}
      />
    </points>
  )
}
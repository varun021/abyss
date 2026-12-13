"use client"

import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import { createRng, sampleSeabedHeight } from "./reefEnvironmentData"

/** One tapered seagrass blade, base at y = 0, height 1. */
function createBladeGeometry() {
  const g = new THREE.PlaneGeometry(0.05, 1, 1, 7)
  g.translate(0, 0.5, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    p.setX(i, p.getX(i) * (1 - y * 0.85))
  }
  g.computeVertexNormals()
  return g
}

/**
 * Seagrass clumps on open sand (never on rocks), swaying in the current.
 * Sway runs in the vertex shader; each blade's phase comes from its
 * instance position, so there is no per-frame CPU work.
 */
export default function ReefPlants({ rockField, timeUniform, isMobile = false }) {
  const ref = useRef()
  const geometry = useMemo(() => createBladeGeometry(), [])
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: "#3d7a5a",
      roughness: 0.75,
      side: THREE.DoubleSide,
    })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vec3 ip = vec3(instanceMatrix[3]);
          float ph = ip.x * 1.7 + ip.z * 1.1;
          float bend = position.y * position.y;
          transformed.x += (sin(uTime * 0.9 + ph) * 0.16 + sin(uTime * 2.1 + ph * 2.3) * 0.04) * bend;
          transformed.z += cos(uTime * 0.7 + ph) * 0.08 * bend;`
        )
    }
    return m
  }, [timeUniform])

  const matrices = useMemo(() => {
    const rng = createRng(919)
    const out = []
    const clumps = isMobile ? 22 : 46
    const dummy = new THREE.Object3D()
    for (let c = 0; c < clumps; c++) {
      const cx = (rng() - 0.5) * 20
      const cz = -10 + rng() * 14
      const blades = 5 + Math.floor(rng() * 7)
      for (let b = 0; b < blades; b++) {
        const x = cx + (rng() - 0.5) * 0.6
        const z = cz + (rng() - 0.5) * 0.6
        if (rockField.heightAt(x, z) !== null) continue
        dummy.position.set(x, -2.1 + sampleSeabedHeight(x, z) - 0.02, z)
        dummy.rotation.set((rng() - 0.5) * 0.3, rng() * Math.PI, (rng() - 0.5) * 0.3)
        const h = 0.35 + rng() * 0.8
        dummy.scale.set(1 + rng() * 0.6, h, 1)
        dummy.updateMatrix()
        out.push(dummy.matrix.clone())
      }
    }
    return out
  }, [rockField, isMobile])

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [matrices])

  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} receiveShadow />
}

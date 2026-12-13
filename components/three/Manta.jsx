"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { rig } from "./sceneRig"
import { orientAlong } from "./GuideFish"

/**
 * Manta planform as a grid (so the wings can bend): local +X = nose, ±Z =
 * wings, +Y = back. Span ±1, chord ~1. Wing tips swept back; a pair of
 * cephalic lobes at the front and a thin whip tail.
 */
function createMantaGeometry() {
  const nu = 44 // across the span
  const nv = 10 // along the chord
  const pos = []
  const idx = []
  const span = (a) => a // |z| 0..1
  for (let j = 0; j <= nv; j++) {
    const v = j / nv // 0 trailing edge -> 1 leading edge
    for (let i = 0; i <= nu; i++) {
      const z = (i / nu) * 2 - 1
      const a = Math.abs(span(z))
      const front = 0.5 - 0.8 * Math.pow(a, 1.4)
      const back = -0.5 + 0.18 * Math.pow(a, 0.8)
      const x = THREE.MathUtils.lerp(back, front, v)
      // Domed body, thin wings
      const y = 0.09 * (1 - a * a) * Math.sin(Math.PI * v) * (1 - 0.6 * a)
      pos.push(x, y, z)
    }
  }
  const row = nu + 1
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * row + i
      // Wound so front faces point up (+Y): back-facing fragments = belly.
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row)
    }
  }
  // Cephalic lobes
  const base = pos.length / 3
  for (const sz of [1, -1]) {
    pos.push(0.5, 0.02, 0.11 * sz, 0.66, 0.0, 0.14 * sz, 0.5, -0.01, 0.2 * sz)
  }
  idx.push(base, base + 1, base + 2, base + 3, base + 5, base + 4)
  // Tail: a long thin sliver
  const tb = pos.length / 3
  pos.push(-0.45, 0.01, 0.025, -1.25, 0.0, 0.0, -0.45, 0.01, -0.025)
  idx.push(tb, tb + 1, tb + 2)

  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export default function Manta({ isMobile = false }) {
  const meshRef = useRef()
  const time = useMemo(() => ({ value: 0 }), [])
  const geometry = useMemo(() => createMantaGeometry(), [])
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: "#22313b",
      roughness: 0.7,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          // Wing beat: slow, wave travelling out to the tips and back along the chord.
          float a = abs(position.z);
          float beat = sin(uTime * 1.25 - a * 2.0 + position.x * 1.2);
          transformed.y += beat * 0.32 * pow(a, 1.6);
          transformed.x -= abs(beat) * 0.04 * a;
          // Tail trails the stroke.
          float tail = clamp(-position.x - 0.45, 0.0, 1.0);
          transformed.y += sin(uTime * 1.25 - 2.5) * 0.12 * tail;`
        )
      // White belly: the back faces up, so back-facing fragments are the underside.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.84), 0.85);`
      )
    }
    return m
  }, [time])

  const s = useMemo(
    () => ({
      local: new THREE.Vector3(),
      prev: new THREE.Vector3(),
      world: new THREE.Vector3(),
      dir: new THREE.Vector3(0, 0.15, 1).normalize(), // toward the camera
      vel: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      bank: new THREE.Quaternion(),
      axis: new THREE.Vector3(1, 0, 0),
      m: new THREE.Matrix4(),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      c: new THREE.Vector3(),
      started: false,
      roll: 0,
    }),
    []
  )

  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  useFrame((state, delta) => {
    const mesh = meshRef.current
    if (!mesh) return
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    time.value = t
    const mt = rig.manta
    mesh.visible = mt.vis > 0.01
    if (!mesh.visible) {
      s.started = false
      return
    }

    // Heading comes from the scroll-driven path only: the idle bob must not
    // tip the nose up and down when the scroll stops.
    s.local.set(mt.x, mt.y, mt.z)
    if (!s.started) {
      s.prev.copy(s.local)
      s.started = true
    }
    s.vel.copy(s.local).sub(s.prev).divideScalar(Math.max(dt, 1e-4))
    s.prev.copy(s.local)
    const lateral = s.vel.x * dt
    if (s.vel.length() > 0.3) s.dir.copy(s.vel).normalize()
    s.local.y += Math.sin(t * 0.4) * 0.15

    s.world.copy(s.local).applyQuaternion(state.camera.quaternion).add(state.camera.position)
    mesh.position.lerp(s.world, 1 - Math.exp(-8 * dt))

    const worldDir = s.a.copy(s.dir).applyQuaternion(state.camera.quaternion)
    orientAlong(s.q, worldDir.normalize(), s.m, s.b, s.c)
    // Bank into the glide; flatter when hardly moving.
    s.roll = THREE.MathUtils.damp(s.roll, THREE.MathUtils.clamp(-lateral * 6, -0.45, 0.45) + 0.12, 2, dt)
    s.bank.setFromAxisAngle(s.axis, s.roll)
    s.q.multiply(s.bank)
    mesh.quaternion.slerp(s.q, 1 - Math.exp(-2.5 * dt))
  })

  return <mesh ref={meshRef} geometry={geometry} material={material} scale={isMobile ? 2.2 : 3.4} frustumCulled={false} visible={false} />
}

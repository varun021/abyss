"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { rig } from "./sceneRig"
import { addSwimBend, createPelagicFishGeometry, createPelagicFishTextures } from "./fishKit"

const FORWARD_EPS = 0.05 // camera-space speed below which the fish keeps its heading
const TO_CAMERA = new THREE.Vector3(0, 0, 1)
const X_AXIS = new THREE.Vector3(1, 0, 0)

/** Quaternion that points fish +X along `dir`, dorsal side up. */
export function orientAlong(q, dir, m, side, up2) {
  const up = Math.abs(dir.y) > 0.98 ? side.set(1, 0, 0) : side.set(0, 1, 0)
  up2.crossVectors(dir, up).normalize() // lateral
  side.crossVectors(up2, dir).normalize() // dorsal
  // Basis: X = forward, Y = dorsal, Z = X × Y
  up2.crossVectors(dir, side)
  m.makeBasis(dir, side, up2)
  return q.setFromRotationMatrix(m)
}

/**
 * The guide: one silver-blue jack with a yellow lateral stripe and tail,
 * followed from the surface to the abyss. Its path lives in sceneRig (camera
 * space), so it is always composed in frame; it is turned into world space
 * here and faces the direction it is actually moving, so it never snaps.
 * It banks into sideways moves and beats its tail faster when it speeds up.
 */
export default function GuideFish({ isMobile = false, model = null }) {
  const meshRef = useRef()
  const glowRef = useRef()
  const time = useMemo(() => ({ value: 0 }), [])
  const tailFreq = useMemo(() => ({ value: 7 }), [])

  // A real model (fishModels.jsx) replaces the procedural geometry and
  // textures; those are then owned by the loader, not disposed here.
  const geometry = useMemo(
    () => model?.geometry ?? createPelagicFishGeometry({ finShade: 0.6, tailColor: [0.95, 0.76, 0.22] }),
    [model]
  )
  const { map, bumpMap } = useMemo(
    () =>
      model
        ? { map: model.map, bumpMap: null }
        : createPelagicFishTextures({
            back: [34, 70, 92],
            flank: [178, 194, 200],
            belly: [228, 234, 234],
            bars: false,
            stripe: [236, 196, 60],
          }),
    [model]
  )
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: model && !model.map && model.color ? model.color : 0xffffff,
      map,
      bumpMap,
      bumpScale: 0.012,
      // No environment map in the scene: high metalness would only darken the
      // silver flank, so keep it low and let roughness give the sheen.
      roughness: 0.34,
      metalness: 0.15,
      vertexColors: !model || model.hasColors,
      side: THREE.DoubleSide,
      emissive: new THREE.Color("#6fdcff"),
      emissiveIntensity: 0,
    })
    // fin ripple / pectoral flap only exist on the procedural geometry
    addSwimBend(m, time, tailFreq, !model)
    return m
  }, [model, map, bumpMap, time, tailFreq])

  const glowMaterial = useMemo(() => {
    const c = document.createElement("canvas")
    c.width = c.height = 64
    const ctx = c.getContext("2d")
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, "rgba(255,255,255,0.9)")
    g.addColorStop(0.35, "rgba(255,255,255,0.25)")
    g.addColorStop(1, "rgba(255,255,255,0)")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    return new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c),
      color: "#7fe8ff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false, // its own light: the last thing visible at the bottom
    })
  }, [])

  const s = useMemo(
    () => ({
      local: new THREE.Vector3(),
      prevLocal: new THREE.Vector3(),
      world: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      moveDir: new THREE.Vector3(1, 0, 0),
      dir: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      bank: new THREE.Quaternion(),
      m: new THREE.Matrix4(),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      roll: 0,
      speedSmooth: 0,
      started: false,
    }),
    []
  )

  useEffect(
    () => () => {
      if (!model) {
        geometry.dispose()
        map.dispose()
        bumpMap.dispose()
      }
      material.dispose()
    },
    [model, geometry, map, bumpMap, material]
  )
  useEffect(
    () => () => {
      glowMaterial.map.dispose()
      glowMaterial.dispose()
    },
    [glowMaterial]
  )

  useFrame((state, delta) => {
    const mesh = meshRef.current
    if (!mesh) return
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const g = rig.guide
    time.value = t

    mesh.visible = g.vis > 0.01
    if (glowRef.current) glowRef.current.visible = mesh.visible
    if (!mesh.visible) return

    // Narrow screens: pull the path toward the centre.
    const aspect = state.size.width / Math.max(1, state.size.height)
    const xs = THREE.MathUtils.clamp(aspect / 1.6, 0.42, 1)
    s.local.set(g.x * xs + Math.sin(t * 0.6) * 0.05, g.y + Math.sin(t * 0.9) * 0.04, g.z)
    if (!s.started) {
      s.prevLocal.copy(s.local)
      s.started = true
    }

    // Heading from camera-space motion (camera moves do not count).
    s.vel.copy(s.local).sub(s.prevLocal).divideScalar(Math.max(dt, 1e-4))
    s.prevLocal.copy(s.local)
    const speed = s.vel.length()
    if (speed > FORWARD_EPS) s.moveDir.copy(s.vel).normalize()
    s.dir.copy(s.moveDir).lerp(TO_CAMERA, g.face).normalize()
    s.dir.applyQuaternion(state.camera.quaternion)

    s.world.copy(s.local).applyQuaternion(state.camera.quaternion).add(state.camera.position)
    mesh.position.lerp(s.world, 1 - Math.exp(-10 * dt))
    orientAlong(s.q, s.dir, s.m, s.a, s.b)

    // Bank into sideways / vertical moves, and rock very slightly as it swims.
    const sway = Math.sin(t * 0.8) * 0.04
    const bankTarget = THREE.MathUtils.clamp(-s.vel.x * 0.22 + s.vel.y * 0.06, -0.55, 0.55) + sway
    s.roll = THREE.MathUtils.damp(s.roll, bankTarget, 3, dt)
    s.bank.setFromAxisAngle(X_AXIS, s.roll)
    s.q.multiply(s.bank)
    mesh.quaternion.slerp(s.q, 1 - Math.exp(-4 * dt))

    // Tail beat follows a smoothed speed, so it never stutters on scroll steps.
    s.speedSmooth = THREE.MathUtils.damp(s.speedSmooth, Math.min(speed, 2), 3, dt)
    tailFreq.value = 6 + s.speedSmooth * 4
    material.emissiveIntensity = g.glow * 0.6

    if (glowRef.current) {
      glowRef.current.position.copy(mesh.position)
      glowMaterial.opacity = g.glow * 0.55
    }
  })

  return (
    <>
      <mesh
        ref={meshRef}
        geometry={geometry}
        material={material}
        scale={isMobile ? 0.7 : 0.85}
        frustumCulled={false}
        visible={false}
      />
      <sprite ref={glowRef} material={glowMaterial} scale={1.1} visible={false} />
    </>
  )
}
"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { rig } from "./sceneRig"
import { orientAlong } from "./GuideFish"

const sstep = (e0, e1, x) => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

const BACK = new THREE.Color("#1b2a33")
const BACK_EDGE = new THREE.Color("#2b404b")
const SHOULDER = new THREE.Color("#d3dcdf")

/**
 * Manta planform as a grid (so the wings can bend): local +X = nose, ±Z =
 * wings, +Y = back. Span ±1, chord ~1. Wing tips swept back; a pair of
 * cephalic lobes at the front and a thin whip tail. The back carries baked
 * vertex colours: dark slate, paler toward the wing tips, with the white
 * shoulder chevrons of Mobula birostris. The belly is painted in the shader.
 */
function createMantaGeometry() {
  const nu = 56 // across the span
  const nv = 14 // along the chord
  const pos = []
  const col = []
  const idx = []
  const c = new THREE.Color()

  const paintBack = (x, z, front) => {
    const a = Math.abs(z)
    c.copy(BACK).lerp(BACK_EDGE, sstep(0.2, 1, a) * 0.8)
    // white shoulder chevrons: an angled band behind the leading edge
    const dx = front - x
    const band = sstep(0.07 + 0.5 * a, 0.12 + 0.5 * a, dx) * (1 - sstep(0.2 + 0.5 * a, 0.27 + 0.5 * a, dx))
    const lat = sstep(0.1, 0.16, a) * (1 - sstep(0.42, 0.55, a))
    c.lerp(SHOULDER, band * lat * 0.9)
    // faint mottling so the back is not flat colour
    const n = 0.92 + 0.08 * Math.sin(x * 23 + z * 31) * Math.sin(z * 17 - x * 11)
    c.multiplyScalar(n)
    col.push(c.r, c.g, c.b)
  }

  for (let j = 0; j <= nv; j++) {
    const v = j / nv // 0 trailing edge -> 1 leading edge
    for (let i = 0; i <= nu; i++) {
      const z = (i / nu) * 2 - 1
      const a = Math.abs(z)
      const front = 0.5 - 0.8 * Math.pow(a, 1.4)
      const back = -0.5 + 0.18 * Math.pow(a, 0.8)
      const x = THREE.MathUtils.lerp(back, front, v)
      // Domed body, thin wings
      const y = 0.09 * (1 - a * a) * Math.sin(Math.PI * v) * (1 - 0.6 * a)
      pos.push(x, y, z)
      paintBack(x, z, front)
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
    for (let k = 0; k < 3; k++) col.push(BACK.r, BACK.g, BACK.b)
  }
  idx.push(base, base + 1, base + 2, base + 3, base + 5, base + 4)
  // Tail: a long thin sliver
  const tb = pos.length / 3
  pos.push(-0.45, 0.01, 0.025, -1.25, 0.0, 0.0, -0.45, 0.01, -0.025)
  for (let k = 0; k < 3; k++) col.push(BACK.r, BACK.g, BACK.b)
  idx.push(tb, tb + 1, tb + 2)

  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3))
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
      color: "#ffffff",
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;\nvarying vec3 vObj;")
        // Normals are built before begin_vertex, so evaluate the beat here and
        // tilt them along the wing's slope: the shading rolls with the stroke.
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
          float mA = abs(position.z);
          float mArg = uTime * 1.25 - mA * 2.0 + position.x * 1.2;
          float mBeat = sin(mArg);
          float mFz = sign(position.z) * 0.32 * (1.6 * pow(max(mA, 0.001), 0.6) * mBeat - 2.0 * pow(mA, 1.6) * cos(mArg));
          float mFx = 0.32 * pow(mA, 1.6) * cos(mArg) * 1.2;
          objectNormal = normalize(vec3(
            objectNormal.x - mFx * objectNormal.y,
            objectNormal.y + mFx * objectNormal.x + mFz * objectNormal.z,
            objectNormal.z - mFz * objectNormal.y
          ));`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vObj = position;
          // Wing beat: slow, wave travelling out to the tips and back along the chord.
          transformed.y += mBeat * 0.32 * pow(mA, 1.6);
          transformed.x -= abs(mBeat) * 0.04 * mA;
          // Tail trails the stroke and whips a little sideways.
          float tail = clamp(-position.x - 0.45, 0.0, 1.0);
          transformed.y += sin(uTime * 1.25 - 2.5) * 0.12 * tail;
          transformed.z += sin(uTime * 1.6 - tail * 4.0) * 0.06 * tail;`
        )

      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vObj;")
        // The back faces up, so back-facing fragments are the underside:
        // pale belly, darker toward the wing edge, gill slits and the dark
        // spots a manta carries on its belly.
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          if (!gl_FrontFacing) {
            vec3 belly = vec3(0.86, 0.89, 0.9);
            float edge = smoothstep(0.55, 1.0, abs(vObj.z));
            belly = mix(belly, vec3(0.34, 0.4, 0.43), edge * 0.65);
            float spots = smoothstep(0.88, 0.96, sin(vObj.x * 34.0 + vObj.z * 7.0) * sin(vObj.z * 41.0 - vObj.x * 9.0));
            spots *= smoothstep(0.6, 0.1, abs(vObj.z)) * smoothstep(-0.35, 0.0, vObj.x);
            belly *= 1.0 - 0.45 * spots;
            float slit = smoothstep(0.93, 1.0, sin(vObj.x * 26.0 + abs(vObj.z) * 3.0));
            slit *= smoothstep(0.08, 0.16, abs(vObj.z)) * (1.0 - smoothstep(0.3, 0.38, abs(vObj.z)));
            slit *= smoothstep(-0.25, -0.05, vObj.x) * (1.0 - smoothstep(0.1, 0.25, vObj.x));
            belly *= 1.0 - 0.5 * slit;
            // dark mouth patch on the front edge
            float mouth = smoothstep(0.14, 0.04, abs(vObj.z)) * smoothstep(0.38, 0.5, vObj.x);
            belly = mix(belly, vec3(0.1, 0.1, 0.11), mouth * 0.8);
            diffuseColor.rgb = belly;
          }`
        )
    }
    m.customProgramCacheKey = () => "manta-v2"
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
      pitch: new THREE.Quaternion(),
      axis: new THREE.Vector3(1, 0, 0),
      axisZ: new THREE.Vector3(0, 0, 1),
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
    // The body lifts and drops with each wing stroke (one beat = 2π / 1.25 s).
    s.pitch.setFromAxisAngle(s.axisZ, Math.sin(t * 1.25 - 1.2) * 0.035)
    s.q.multiply(s.pitch)
    mesh.quaternion.slerp(s.q, 1 - Math.exp(-2.5 * dt))
  })

  return <mesh ref={meshRef} geometry={geometry} material={material} scale={isMobile ? 2.2 : 3.4} frustumCulled={false} visible={false} />
}
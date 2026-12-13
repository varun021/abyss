"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { createRng } from "./reefEnvironmentData"
import { rig } from "./sceneRig"
import { addSwimBend, createPelagicFishGeometry, createPelagicFishTextures } from "./fishKit"

const smooth01 = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Centres are camera-relative: the deep fog (FogExp2 ~0.19) hides anything
 * past ~8 units, and the camera looks ~9° down in the midwater.
 * `cross` is the `deep` range over which the school crosses the screen.
 */
function buildSchoolsConfig(isMobile) {
  const rng = createRng(2026)

  const specs = [
    {
      id: "fg-pelagic-ribbon",
      // Desktop copy is right-aligned: this school swims in from the left,
      // turns before the centre line and leaves the way it came.
      leftHalf: true,
      center: [0, -0.7, -4.8],
      cross: [0.05, 0.72],
      tailFreq: 9,
      waveAmp: 0.16,
      count: isMobile ? 14 : 26,
      spread: [2.0, 0.6, 1.0],
      baseScale: 0.55,
      scaleVar: 0.12,
      color: "#b3c2c7",
    },
    {
      id: "mid-jack-stream",
      center: [0, -1.4, -5.9],
      cross: [0.2, 0.95],
      tailFreq: 8,
      waveAmp: 0.22,
      count: isMobile ? 26 : 50,
      spread: [2.8, 0.9, 1.5],
      baseScale: 0.48,
      scaleVar: 0.1,
      color: "#aebec4",
    },
    {
      id: "mid-upper-drift",
      center: [0, 0.2, -7.0],
      cross: [0.1, 0.86],
      tailFreq: 7,
      waveAmp: 0.2,
      count: isMobile ? 20 : 40,
      spread: [3.4, 0.85, 1.5],
      baseScale: 0.42,
      scaleVar: 0.1,
      color: "#98aab2",
    },
  ]

  return specs.map((s) => {
    const members = []
    for (let i = 0; i < s.count; i++) {
      const u = s.count > 1 ? i / (s.count - 1) - 0.5 : 0
      const ox = u * s.spread[0] + (rng() - 0.5) * 0.55
      const oy =
        Math.sin(u * Math.PI * 2 + rng() * 0.9) * (s.spread[1] * 0.42) + (rng() - 0.5) * 0.28
      const oz =
        Math.cos(u * Math.PI * 1.5 + rng() * 1.1) * (s.spread[2] * 0.42) + (rng() - 0.5) * 0.38
      members.push({
        offset: new THREE.Vector3(ox, oy, oz),
        scale: Math.max(0.3, s.baseScale + (rng() - 0.5) * 2 * s.scaleVar),
        phase: rng() * Math.PI * 2,
      })
    }
    return { ...s, members, baseColor: new THREE.Color(s.color) }
  })
}

export default function OpenOceanSchools({ isMobile = false, model = null }) {
  const groupRef = useRef()
  const meshRefs = useRef([])
  const visibility = useRef(0)
  const travelDeep = useRef(0)
  const motion = useRef(null) // per school: { u, facing, facingTarget }

  const schools = useMemo(() => buildSchoolsConfig(isMobile), [isMobile])
  // A real model (fishModels.jsx) replaces the procedural geometry and
  // textures; those are then owned by the loader, not disposed here.
  const fishGeometry = useMemo(() => model?.geometry ?? createPelagicFishGeometry(), [model])
  const { map, bumpMap } = useMemo(
    () => (model ? { map: model.map, bumpMap: null } : createPelagicFishTextures()),
    [model]
  )
  const timeUniform = useMemo(() => ({ value: 0 }), [])

  const { materials, tailFreqs } = useMemo(() => {
    const freqs = schools.map((s) => ({ value: s.tailFreq }))
    const mats = schools.map((s, i) => {
      const color = new THREE.Color(s.baseColor)
      if (model && !model.map && model.color) color.multiply(model.color)
      const m = new THREE.MeshStandardMaterial({
        color,
        map,
        bumpMap,
        bumpScale: 0.012,
        roughness: 0.32,
        metalness: 0.4,
        vertexColors: !model || model.hasColors,
        side: THREE.DoubleSide,
      })
      addSwimBend(m, timeUniform, freqs[i])
      return m
    })
    return { materials: mats, tailFreqs: freqs }
  }, [schools, map, bumpMap, timeUniform, model])

  const scratch = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      schoolPos: new THREE.Vector3(),
      memberPos: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      forwardAxis: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0),
      quat: new THREE.Quaternion(),
      bankQuat: new THREE.Quaternion(),
      euler: new THREE.Euler(),
    }),
    []
  )

  useEffect(() => {
    return () => {
      if (!model) {
        fishGeometry.dispose()
        map.dispose()
        bumpMap.dispose()
      }
      materials.forEach((m) => m.dispose())
    }
  }, [model, fishGeometry, map, bumpMap, materials])

  useFrame((state, delta) => {
    const group = groupRef.current
    if (!group) return
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    timeUniform.value = t
    // 0 when Coral fills the view, 0.5 at the Open Ocean, 1 at the Encounter.
    const deep = THREE.MathUtils.clamp((rig.c - 2) / 2, 0, 1)

    // In while the Open Ocean is on screen, out before the Encounter.
    const target = smooth01(0.15, 0.35, deep) * (1 - smooth01(0.6, 0.8, deep))
    visibility.current = THREE.MathUtils.damp(visibility.current, target, 3, dt)
    const chapterVisibility = visibility.current

    // Scroll drives travel; damping turns scroll steps into a glide.
    const prevDeep = travelDeep.current
    travelDeep.current = THREE.MathUtils.damp(prevDeep, deep, 2.2, dt)
    const scrollSpeed = Math.abs(travelDeep.current - prevDeep) / Math.max(dt, 1e-4)

    if (!motion.current || motion.current.length !== schools.length) {
      motion.current = schools.map(() => ({ facing: 1, facingTarget: 1, x: null }))
    }

    group.visible = chapterVisibility > 0.01
    if (!group.visible) return
    group.position.copy(state.camera.position)

    const { dummy, schoolPos, memberPos, tangent, forwardAxis, up, quat, bankQuat, euler } =
      scratch
    const halfFov = THREE.MathUtils.degToRad(state.camera.fov * 0.5)
    const aspect = state.size.width / Math.max(1, state.size.height)

    for (let sIdx = 0; sIdx < schools.length; sIdx++) {
      const school = schools[sIdx]
      const mot = motion.current[sIdx]
      const instMesh = meshRefs.current[sIdx]
      if (!instMesh) continue

      // Start and end just past the frustum edge at this school's depth.
      const dist = -school.center[2]
      const halfSpan = Math.tan(halfFov) * aspect * dist + school.spread[0] * 0.6 + 0.6
      const u = THREE.MathUtils.clamp(
        (travelDeep.current - school.cross[0]) / (school.cross[1] - school.cross[0]),
        0,
        1
      )
      // Right edge of the school stays left of the screen centre.
      const pathX = school.leftHalf
        ? THREE.MathUtils.lerp(-halfSpan, -(school.spread[0] * 0.5 + 0.7), Math.sin(u * Math.PI))
        : THREE.MathUtils.lerp(-halfSpan, halfSpan, u)
      const dx = mot.x === null ? 0 : pathX - mot.x
      mot.x = pathX
      // Face the way the school is actually moving (scroll back = turn around).
      if (Math.abs(dx) / Math.max(dt, 1e-4) > 0.05) mot.facingTarget = Math.sign(dx)
      mot.facing = THREE.MathUtils.damp(mot.facing, mot.facingTarget, 3.5, dt)

      // Tail beats faster while the school is being pushed along.
      tailFreqs[sIdx].value = school.tailFreq * (1 + Math.min(scrollSpeed * 6, 0.8))

      const travelX = pathX + Math.sin(t * 0.12 + sIdx) * 0.25
      const driftY =
        Math.sin(t * 0.3 + sIdx * 1.7) * school.waveAmp + (1 - chapterVisibility) * -1.35
      const driftZ = Math.cos(t * 0.22 + sIdx * 0.9) * 0.3 + (1 - chapterVisibility) * -1.2

      schoolPos.set(
        school.center[0] + travelX,
        school.center[1] + driftY,
        school.center[2] + driftZ
      )

      // facing 1 -> heading 0 (+X), facing -1 -> heading PI (-X)
      const heading =
        Math.acos(THREE.MathUtils.clamp(mot.facing, -1, 1)) +
        Math.sin(t * 0.19 + sIdx * 1.3) * 0.12
      tangent.set(Math.cos(heading), Math.sin(t * 0.42 + sIdx) * 0.04, -Math.sin(heading)).normalize()
      quat.setFromUnitVectors(forwardAxis, tangent)
      euler.set(Math.sin(t * 0.2 + sIdx) * 0.12, 0, 0)
      bankQuat.setFromEuler(euler)
      quat.multiply(bankQuat)

      for (let mIdx = 0; mIdx < school.members.length; mIdx++) {
        const m = school.members[mIdx]
        const lag = -m.offset.x * 0.85
        memberPos
          .copy(m.offset)
          .addScaledVector(up, Math.sin(t * 1.2 + m.phase + lag) * 0.08)
          .applyQuaternion(quat)
          .add(schoolPos)

        dummy.position.copy(memberPos)
        dummy.quaternion.copy(quat)
        const s = m.scale * THREE.MathUtils.lerp(0.68, 1.0, chapterVisibility)
        dummy.scale.set(s, s, s)
        dummy.updateMatrix()
        instMesh.setMatrixAt(mIdx, dummy.matrix)
      }
      instMesh.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group ref={groupRef} visible={false}>
      {schools.map((school, idx) => (
        <instancedMesh
          key={school.id}
          ref={(el) => {
            meshRefs.current[idx] = el
          }}
          args={[fishGeometry, materials[idx], school.members.length]}
          frustumCulled={false}
        />
      ))}
    </group>
  )
}

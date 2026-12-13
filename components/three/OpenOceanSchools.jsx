"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { createRng, fbm2D, hash2D } from "./reefEnvironmentData"

/**
 * Generates a procedural counter-shaded pelagic fish texture (darker back,
 * silvery-blue flank, lighter belly, fine scale/lateral-line detail) and
 * a matching micro-scale bump map.
 */
function createPelagicFishTextures() {
  const size = 256

  const colorCanvas = document.createElement("canvas")
  colorCanvas.width = size
  colorCanvas.height = size
  const cCtx = colorCanvas.getContext("2d")
  const cImg = cCtx.createImageData(size, size)

  const bumpCanvas = document.createElement("canvas")
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bCtx = bumpCanvas.getContext("2d")
  const bImg = bCtx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    const ny = y / size // 0 = top/back, 0.5 = mid-flank, 1 = belly
    // Counter-shading profile: darker upper back, brighter mid-flank, soft belly
    const backDarkness = Math.pow(Math.max(0, 1 - ny * 1.65), 1.4)
    const bellyLift = Math.pow(Math.max(0, (ny - 0.52) / 0.48), 1.35)

    for (let x = 0; x < size; x++) {
      const nx = x / size

      // Overlapping diamond/arc scale pattern
      const sx = nx * 28
      const sy = ny * 18 + (Math.floor(nx * 28) % 2) * 0.5
      const cellX = sx - Math.floor(sx) - 0.5
      const cellY = sy - Math.floor(sy) - 0.5
      const scaleRidge = THREE.MathUtils.clamp(
        1 - Math.hypot(cellX * 1.4, cellY * 1.6),
        0,
        1
      )

      // Subtle lateral line along mid-body
      const lateralLine =
        Math.exp(-Math.pow((ny - 0.48) / 0.025, 2)) *
        (0.65 + 0.35 * Math.sin(nx * Math.PI * 24))

      const n = fbm2D(nx * 8, ny * 6, 3, 409)
      const grain = hash2D(x, y, 419)

      const bumpVal = THREE.MathUtils.clamp(
        scaleRidge * 0.55 + lateralLine * 0.25 + n * 0.12 + grain * 0.08,
        0,
        1
      )
      const bByte = Math.floor(bumpVal * 255)

      // Base pelagic silver-slate tone
      let r = 132 + n * 18 + bellyLift * 46 - backDarkness * 64 + (scaleRidge - 0.5) * 14
      let g = 166 + n * 20 + bellyLift * 42 - backDarkness * 62 + (scaleRidge - 0.5) * 16
      let b = 176 + n * 20 + bellyLift * 36 - backDarkness * 54 + (scaleRidge - 0.5) * 16

      // Subtle lateral line highlight
      r += lateralLine * 16
      g += lateralLine * 22
      b += lateralLine * 24

      const idx = (y * size + x) * 4
      cImg.data[idx] = THREE.MathUtils.clamp(Math.round(r), 0, 255)
      cImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(g), 0, 255)
      cImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(b), 0, 255)
      cImg.data[idx + 3] = 255

      bImg.data[idx] = bByte
      bImg.data[idx + 1] = bByte
      bImg.data[idx + 2] = bByte
      bImg.data[idx + 3] = 255
    }
  }

  cCtx.putImageData(cImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)

  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping

  return { map, bumpMap }
}

/**
 * Builds a streamlined pelagic fish silhouette (+X = nose, -X = tail, +Y = dorsal)
 * with cylindrical/planar UVs so scale & counter-shading textures map cleanly.
 */
function createPelagicFishGeometry() {
  const parts = []

  const body = new THREE.SphereGeometry(0.145, 16, 12)
  body.scale(2.65, 0.96, 0.54)
  parts.push(body.toNonIndexed())
  body.dispose()

  const dorsal = new THREE.ConeGeometry(0.055, 0.16, 4)
  dorsal.scale(1.35, 1.0, 0.22)
  dorsal.rotateZ(-0.22)
  dorsal.translate(-0.04, 0.14, 0)
  parts.push(dorsal.toNonIndexed())
  dorsal.dispose()

  const upperTail = new THREE.ConeGeometry(0.055, 0.22, 4)
  upperTail.rotateZ(Math.PI / 2 - 0.34)
  upperTail.scale(1.0, 1.2, 0.24)
  upperTail.translate(-0.42, 0.055, 0)
  parts.push(upperTail.toNonIndexed())
  upperTail.dispose()

  const lowerTail = new THREE.ConeGeometry(0.055, 0.22, 4)
  lowerTail.rotateZ(Math.PI / 2 + 0.34)
  lowerTail.scale(1.0, 1.2, 0.24)
  lowerTail.translate(-0.42, -0.055, 0)
  parts.push(lowerTail.toNonIndexed())
  lowerTail.dispose()

  let totalVerts = 0
  for (let i = 0; i < parts.length; i++) {
    totalVerts += parts[i].attributes.position.count
  }

  const mergedPos = new Float32Array(totalVerts * 3)
  const mergedUv = new Float32Array(totalVerts * 2)
  let posOffset = 0
  let uvOffset = 0

  for (let i = 0; i < parts.length; i++) {
    const pArr = parts[i].attributes.position.array
    mergedPos.set(pArr, posOffset)

    // Assign clean UVs from X (length) and Y (vertical counter-shading)
    for (let v = 0; v < pArr.length; v += 3) {
      const x = pArr[v]
      const y = pArr[v + 1]
      mergedUv[uvOffset++] = THREE.MathUtils.clamp((x + 0.55) / 1.1, 0, 1)
      mergedUv[uvOffset++] = THREE.MathUtils.clamp(0.5 - y * 2.4, 0, 1)
    }

    posOffset += pArr.length
    parts[i].dispose()
  }

  const merged = new THREE.BufferGeometry()
  merged.setAttribute("position", new THREE.BufferAttribute(mergedPos, 3))
  merged.setAttribute("uv", new THREE.BufferAttribute(mergedUv, 2))
  merged.computeVertexNormals()
  return merged
}

function buildSchoolsConfig(isMobile) {
  const rng = createRng(2026)

  const specs = [
    {
      id: "mid-jack-stream",
      layer: "mid",
      center: [2.8, 1.4, -8.8],
      speed: 0.64,
      turnFreq: 0.22,
      turnAmp: 0.38,
      waveAmp: 0.26,
      count: isMobile ? 30 : 58,
      spread: [2.8, 0.9, 1.7],
      baseScale: 0.92,
      scaleVar: 0.24,
      color: "#b8d4db",
    },
    {
      id: "fg-pelagic-ribbon",
      layer: "fg",
      center: [-1.6, 0.85, -4.6],
      speed: 0.82,
      turnFreq: 0.19,
      turnAmp: 0.3,
      waveAmp: 0.2,
      count: isMobile ? 18 : 34,
      spread: [2.3, 0.72, 1.25],
      baseScale: 1.26,
      scaleVar: 0.34,
      color: "#cde4ea",
    },
    {
      id: "mid-upper-drift",
      layer: "mid",
      center: [0.4, 2.6, -11.5],
      speed: 0.52,
      turnFreq: 0.17,
      turnAmp: 0.34,
      waveAmp: 0.22,
      count: isMobile ? 22 : 44,
      spread: [3.5, 0.85, 1.55],
      baseScale: 0.78,
      scaleVar: 0.22,
      color: "#9fc0c9",
    },
    {
      id: "far-horizon-shoal",
      layer: "far",
      center: [2.4, 1.85, -16.8],
      speed: 0.38,
      turnFreq: 0.14,
      turnAmp: 0.26,
      waveAmp: 0.16,
      count: isMobile ? 26 : 52,
      spread: [5.0, 1.15, 2.1],
      baseScale: 0.58,
      scaleVar: 0.18,
      color: "#7fa4b0",
    },
    {
      id: "far-deep-silhouettes",
      layer: "far",
      center: [-3.2, 0.45, -19.0],
      speed: 0.32,
      turnFreq: 0.13,
      turnAmp: 0.22,
      waveAmp: 0.14,
      count: isMobile ? 16 : 30,
      spread: [4.4, 0.95, 1.9],
      baseScale: 1.52,
      scaleVar: 0.38,
      color: "#698e9c",
    },
  ]

  return specs.map((s) => {
    const members = []
    for (let i = 0; i < s.count; i++) {
      const u = s.count > 1 ? i / (s.count - 1) - 0.5 : 0
      const ox = u * s.spread[0] + (rng() - 0.5) * 0.55
      const oy =
        Math.sin(u * Math.PI * 2 + rng() * 0.9) * (s.spread[1] * 0.42) +
        (rng() - 0.5) * 0.28
      const oz =
        Math.cos(u * Math.PI * 1.5 + rng() * 1.1) * (s.spread[2] * 0.42) +
        (rng() - 0.5) * 0.38

      const scale = Math.max(
        0.35,
        s.baseScale + (rng() - 0.5) * 2 * s.scaleVar
      )
      const phase = rng() * Math.PI * 2
      const tailFreq = (6.8 + rng() * 2.4) * (0.75 + s.speed * 0.45)

      members.push({
        offset: new THREE.Vector3(ox, oy, oz),
        scale,
        phase,
        tailFreq,
      })
    }

    return {
      ...s,
      members,
      baseColor: new THREE.Color(s.color),
    }
  })
}

export default function OpenOceanSchools({ scrollProgressRef, isMobile = false }) {
  const groupRef = useRef()
  const meshRefs = useRef([])

  const schools = useMemo(() => buildSchoolsConfig(isMobile), [isMobile])
  const fishGeometry = useMemo(() => createPelagicFishGeometry(), [])
  const { map, bumpMap } = useMemo(() => createPelagicFishTextures(), [])

  const materials = useMemo(() => {
    return schools.map(
      (s) =>
        new THREE.MeshStandardMaterial({
          color: s.baseColor,
          map,
          bumpMap,
          bumpScale: 0.018,
          roughness: 0.44,
          metalness: 0.18,
        })
    )
  }, [schools, map, bumpMap])

  const scratch = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      schoolPos: new THREE.Vector3(),
      memberPos: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      forwardAxis: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0),
      quat: new THREE.Quaternion(),
      yawQuat: new THREE.Quaternion(),
      bankQuat: new THREE.Quaternion(),
      euler: new THREE.Euler(),
    }),
    []
  )

  useEffect(() => {
    return () => {
      fishGeometry.dispose()
      map.dispose()
      bumpMap.dispose()
      materials.forEach((m) => m.dispose())
    }
  }, [fishGeometry, map, bumpMap, materials])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const rawP = scrollProgressRef?.current ?? 0

    const chapterVisibility = THREE.MathUtils.smoothstep(rawP, 0.72, 1.18)
    const entrySurge = THREE.MathUtils.clamp((rawP - 0.7) / 1.3, 0, 1)

    if (groupRef.current) {
      groupRef.current.visible = chapterVisibility > 0.01
    }
    if (!groupRef.current || !groupRef.current.visible) return

    const {
      dummy,
      schoolPos,
      memberPos,
      tangent,
      forwardAxis,
      up,
      quat,
      yawQuat,
      bankQuat,
      euler,
    } = scratch

    for (let sIdx = 0; sIdx < schools.length; sIdx++) {
      const school = schools[sIdx]
      const instMesh = meshRefs.current[sIdx]
      if (!instMesh) continue

      const heading =
        Math.sin(t * school.turnFreq + sIdx * 1.3) * school.turnAmp +
        Math.cos(t * school.turnFreq * 0.52 + sIdx) * 0.12

      const spanX = school.layer === "far" ? 26 : 18
      const travelX =
        ((((t * school.speed + sIdx * 4.1 + entrySurge * 3.4) % spanX) + spanX) %
          spanX) -
        spanX * 0.5

      const driftY =
        Math.sin(t * 0.3 + sIdx * 1.7) * school.waveAmp +
        (1 - chapterVisibility) * -1.35

      const driftZ =
        Math.cos(t * 0.22 + sIdx * 0.9) * 0.42 +
        (1 - chapterVisibility) * -2.4

      schoolPos.set(
        school.center[0] + travelX * 0.55,
        school.center[1] + driftY,
        school.center[2] + driftZ
      )

      tangent
        .set(
          Math.cos(heading),
          Math.sin(t * 0.42 + sIdx) * 0.045,
          -Math.sin(heading)
        )
        .normalize()
      quat.setFromUnitVectors(forwardAxis, tangent)

      euler.set(Math.sin(t * school.turnFreq + sIdx) * 0.18, 0, 0)
      bankQuat.setFromEuler(euler)
      quat.multiply(bankQuat)

      for (let mIdx = 0; mIdx < school.members.length; mIdx++) {
        const m = school.members[mIdx]

        const lag = -m.offset.x * 0.85
        const waveOffset = Math.sin(t * 1.45 + m.phase + lag) * 0.12

        memberPos
          .copy(m.offset)
          .addScaledVector(up, waveOffset)
          .applyQuaternion(quat)
          .add(schoolPos)

        const tailYaw =
          Math.sin(t * m.tailFreq + m.phase + lag * 1.4) * 0.11
        euler.set(0, tailYaw, 0)
        yawQuat.setFromEuler(euler)

        dummy.position.copy(memberPos)
        dummy.quaternion.copy(quat).multiply(yawQuat)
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
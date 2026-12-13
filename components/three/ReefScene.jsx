"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import CoralCluster from "./CoralCluster"
import MarineParticles from "./MarineParticles"
import {
  createOrganicSurfaceBump,
  createSandTextures,
  fbm2D,
  getLayeredCoralFormations,
  getLayeredRockPlacements,
  hash2D,
  sampleSeabedHeight,
} from "./reefEnvironmentData"

/**
 * Injects subtle animated water caustics attenuated with camera distance
 * and slight leftward calm so foreground typography remains readable.
 */
function attachCausticsShader(material, timeUniform, strength = 0.16) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCausticTime = timeUniform
    shader.uniforms.uCausticStrength = { value: strength }

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec3 vWorldPos;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
         vec4 causticWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           causticWp = instanceMatrix * causticWp;
         #endif
         vWorldPos = (modelMatrix * causticWp).xyz;`
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uCausticTime;
         uniform float uCausticStrength;
         varying vec3 vWorldPos;

         float causticPattern(vec2 uv, float t) {
           vec2 p = uv * 0.48;
           float c1 = sin(p.x * 2.9 + t * 0.75 + cos(p.y * 2.5 - t * 0.55));
           float c2 = cos(p.y * 3.2 - t * 0.65 + sin(p.x * 2.7 + t * 0.5));
           float ridge = 1.0 - abs(c1 * c2);
           return pow(clamp(ridge, 0.0, 1.0), 3.6);
         }`
      )
      .replace(
        "#include <dithering_fragment>",
        `float caustics = 0.5 * (
           causticPattern(vWorldPos.xz + vec2(0.0, uCausticTime * 0.12), uCausticTime) +
           causticPattern(vWorldPos.xz * 1.28 - vec2(uCausticTime * 0.09, 0.0), -uCausticTime * 0.78)
         );
         float upMask = smoothstep(-0.4, 0.9, vWorldPos.y);
         float distFade = 1.0 - smoothstep(4.0, 18.0, length(cameraPosition - vWorldPos));
         float leftQuiet = smoothstep(-6.5, 1.5, vWorldPos.x);
         vec3 causticTint = vec3(0.46, 0.68, 0.72);
         gl_FragColor.rgb += causticTint * caustics * uCausticStrength * (0.35 + 0.65 * upMask) * distFade * mix(0.5, 1.0, leftQuiet);
         #include <dithering_fragment>`
      )
  }
  material.customProgramCacheKey = () => `caustics-doc-${strength.toFixed(2)}`
}

/** Water colour shifts from lit shallows to deep water as the camera descends. */
const WATER_SHALLOW = new THREE.Color("#134552")
const WATER_DEEP = new THREE.Color("#0b252d")
const GLOW_SHALLOW = new THREE.Color("#2f8497")
const GLOW_DEEP = new THREE.Color("#1d5a69")

/**
 * Single camera controller: maps scroll descent (0 = surface approach, 1 = reef view)
 * with subtle layered ambient motion inside one unified frame update.
 */
function DescentCameraController({ scrollProgressRef }) {
  const { camera } = useThree()
  const smoothedProgress = useRef(0)
  const desiredPos = useMemo(() => new THREE.Vector3(), [])
  const desiredTarget = useMemo(() => new THREE.Vector3(), [])
  const currentTarget = useMemo(() => new THREE.Vector3(-0.3, 1.2, -4.0), [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const rawProgress = scrollProgressRef?.current ?? 0

    const targetProgress = THREE.MathUtils.clamp(rawProgress, 0, 1)
    smoothedProgress.current = THREE.MathUtils.damp(
      smoothedProgress.current,
      targetProgress,
      4.5,
      dt
    )

    const p = smoothedProgress.current

    const baseX = THREE.MathUtils.lerp(-0.15, -0.35, p)
    const baseY = THREE.MathUtils.lerp(4.4, 1.55, p)
    const baseZ = THREE.MathUtils.lerp(11.4, 9.5, p)

    const lookX = THREE.MathUtils.lerp(-0.2, -0.65, p)
    const lookY = THREE.MathUtils.lerp(1.4, 0.12, p)
    const lookZ = THREE.MathUtils.lerp(-4.5, -3.5, p)

    const ambientX = Math.sin(t * 0.11) * 0.13
    const ambientY = Math.sin(t * 0.16) * 0.07

    desiredPos.set(baseX + ambientX, baseY + ambientY, baseZ)
    desiredTarget.set(lookX + ambientX * 0.4, lookY + ambientY * 0.4, lookZ)

    camera.position.lerp(desiredPos, 1 - Math.exp(-6 * dt))
    currentTarget.lerp(desiredTarget, 1 - Math.exp(-6 * dt))
    camera.lookAt(currentTarget)
  })

  return null
}

function SeabedAndReefTerrain({ timeUniform, isMobile }) {
  const rockMeshRef = useRef()
  const rubbleMeshRef = useRef()
  const bgMoundMeshRef = useRef()

  const { map, bumpMap } = useMemo(() => createSandTextures(), [])
  const rockBump = useMemo(() => createOrganicSurfaceBump(2.5, 73), [])

  const { sandGeometry, sandMaterial } = useMemo(() => {
    const segs = isMobile ? 48 : 80
    const geom = new THREE.PlaneGeometry(48, 38, segs, segs)
    geom.rotateX(-Math.PI / 2)

    const pos = geom.attributes.position
    const colors = new Float32Array(pos.count * 3)
    const cA = new THREE.Color("#243d41")
    const cB = new THREE.Color("#365356")
    const cTmp = new THREE.Color()

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const y = -2.1 + sampleSeabedHeight(x, z)
      pos.setY(i, y)

      const patch = fbm2D(x * 0.16, z * 0.16, 3, 91)
      cTmp.copy(cA).lerp(cB, patch)
      colors[i * 3] = cTmp.r
      colors[i * 3 + 1] = cTmp.g
      colors[i * 3 + 2] = cTmp.b
    }

    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3))
    geom.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map,
      bumpMap,
      bumpScale: 0.04,
      roughness: 0.95,
      metalness: 0.0,
    })
    attachCausticsShader(mat, timeUniform, 0.15)

    return { sandGeometry: geom, sandMaterial: mat }
  }, [map, bumpMap, timeUniform, isMobile])

  const { rockGeometry, rockMaterial, rockTransforms } = useMemo(() => {
    const geom = new THREE.IcosahedronGeometry(0.92, isMobile ? 1 : 2)
    const pos = geom.attributes.position
    const v = new THREE.Vector3()

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const n = fbm2D(v.x * 1.9 + 4, v.z * 1.9 - v.y * 1.4, 3, 103)
      v.multiplyScalar(0.76 + n * 0.44)
      // Flatten underside so rocks embed naturally into sand
      if (v.y < -0.25) v.y *= 0.55
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    geom.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      bumpMap: rockBump,
      bumpScale: 0.035,
      roughness: 0.91,
      metalness: 0.0,
    })
    attachCausticsShader(mat, timeUniform, 0.11)

    const placements = getLayeredRockPlacements()
    const list = placements.map(([x, z, sx, sy, sz, rotY, hex], i) => {
      const floorY = -2.1 + sampleSeabedHeight(x, z)
      return {
        position: [x, floorY + sy * 0.18, z],
        rotation: [
          (hash2D(i, 1, 201) - 0.5) * 0.24,
          rotY,
          (hash2D(i, 2, 201) - 0.5) * 0.24,
        ],
        scale: [sx, sy, sz],
        color: new THREE.Color(hex),
      }
    })

    return { rockGeometry: geom, rockMaterial: mat, rockTransforms: list }
  }, [rockBump, timeUniform, isMobile])

  const { rubbleGeometry, rubbleMaterial, rubbleTransforms } = useMemo(() => {
    const geom = new THREE.DodecahedronGeometry(0.16, 1)
    const pos = geom.attributes.position
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const n = fbm2D(v.x * 3.5, v.z * 3.5, 2, 131)
      v.multiplyScalar(0.75 + n * 0.45)
      if (v.y < 0) v.y *= 0.5
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    geom.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      bumpMap: rockBump,
      bumpScale: 0.02,
      roughness: 0.92,
      metalness: 0.0,
    })

    const tones = ["#4a6164", "#635d55", "#556b67", "#3b4f54"]
    const items = []
    const total = isMobile ? 28 : 48

    for (let i = 0; i < total; i++) {
      const u = hash2D(i, 3, 307)
      const vRand = hash2D(i, 4, 307)
      const x = THREE.MathUtils.lerp(-6.5, 7.8, u)
      const z = THREE.MathUtils.lerp(-8.5, -0.8, vRand)
      const floorY = -2.1 + sampleSeabedHeight(x, z)
      const s = 0.4 + hash2D(i, 5, 307) * 0.85

      items.push({
        position: [x, floorY + 0.025 * s, z],
        rotation: [
          hash2D(i, 6, 307) * 0.4,
          hash2D(i, 7, 307) * Math.PI * 2,
          hash2D(i, 8, 307) * 0.4,
        ],
        scale: [s * 1.25, s * 0.5, s * 0.95],
        color: new THREE.Color(tones[i % tones.length]),
      })
    }

    return { rubbleGeometry: geom, rubbleMaterial: mat, rubbleTransforms: items }
  }, [rockBump, isMobile])

  // Organic distant reef mounds (avoids bare cone silhouettes)
  const { bgGeometry, bgMaterial, bgTransforms } = useMemo(() => {
    const geom = new THREE.IcosahedronGeometry(2.4, 2)
    const pos = geom.attributes.position
    const v = new THREE.Vector3()

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const n = fbm2D(v.x * 0.65 + 2.1, v.z * 0.65 - v.y * 0.5, 3, 157)
      v.multiplyScalar(0.75 + n * 0.45)
      if (v.y < 0) v.y *= 0.35
      else v.y *= 0.72
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    geom.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      color: "#15272e",
      roughness: 0.96,
      metalness: 0.0,
    })

    const bgSpecs = [
      [-10.5, -13.5, 1.35, 1.05, 1.1],
      [-6.0, -14.8, 1.6, 1.25, 1.25],
      [-1.5, -15.5, 1.75, 1.35, 1.3],
      [3.2, -14.8, 1.9, 1.45, 1.35],
      [7.6, -13.6, 1.7, 1.3, 1.2],
      [11.8, -12.2, 1.4, 1.1, 1.1],
    ]

    const transforms = bgSpecs.map(([x, z, sx, sy, sz], idx) => {
      const floorY = -2.1 + sampleSeabedHeight(x, z)
      return {
        position: [x, floorY + sy * 0.45, z],
        rotation: [0, idx * 0.95, 0],
        scale: [sx, sy, sz],
      }
    })

    return { bgGeometry: geom, bgMaterial: mat, bgTransforms: transforms }
  }, [])

  useEffect(() => {
    const dummy = new THREE.Object3D()

    if (rockMeshRef.current) {
      rockTransforms.forEach((item, i) => {
        dummy.position.set(...item.position)
        dummy.rotation.set(...item.rotation)
        dummy.scale.set(...item.scale)
        dummy.updateMatrix()
        rockMeshRef.current.setMatrixAt(i, dummy.matrix)
        rockMeshRef.current.setColorAt(i, item.color)
      })
      rockMeshRef.current.instanceMatrix.needsUpdate = true
      if (rockMeshRef.current.instanceColor) {
        rockMeshRef.current.instanceColor.needsUpdate = true
      }
    }

    if (rubbleMeshRef.current) {
      rubbleTransforms.forEach((item, i) => {
        dummy.position.set(...item.position)
        dummy.rotation.set(...item.rotation)
        dummy.scale.set(...item.scale)
        dummy.updateMatrix()
        rubbleMeshRef.current.setMatrixAt(i, dummy.matrix)
        rubbleMeshRef.current.setColorAt(i, item.color)
      })
      rubbleMeshRef.current.instanceMatrix.needsUpdate = true
      if (rubbleMeshRef.current.instanceColor) {
        rubbleMeshRef.current.instanceColor.needsUpdate = true
      }
    }

    if (bgMoundMeshRef.current) {
      bgTransforms.forEach((item, i) => {
        dummy.position.set(...item.position)
        dummy.rotation.set(...item.rotation)
        dummy.scale.set(...item.scale)
        dummy.updateMatrix()
        bgMoundMeshRef.current.setMatrixAt(i, dummy.matrix)
      })
      bgMoundMeshRef.current.instanceMatrix.needsUpdate = true
    }
  }, [rockTransforms, rubbleTransforms, bgTransforms])

  useEffect(() => {
    return () => {
      map.dispose()
      bumpMap.dispose()
      rockBump.dispose()
      sandGeometry.dispose()
      sandMaterial.dispose()
      rockGeometry.dispose()
      rockMaterial.dispose()
      rubbleGeometry.dispose()
      rubbleMaterial.dispose()
      bgGeometry.dispose()
      bgMaterial.dispose()
    }
  }, [
    map,
    bumpMap,
    rockBump,
    sandGeometry,
    sandMaterial,
    rockGeometry,
    rockMaterial,
    rubbleGeometry,
    rubbleMaterial,
    bgGeometry,
    bgMaterial,
  ])

  return (
    <group>
      <mesh
        geometry={sandGeometry}
        material={sandMaterial}
        receiveShadow={!isMobile}
      />

      <instancedMesh
        ref={rockMeshRef}
        args={[rockGeometry, rockMaterial, rockTransforms.length]}
        castShadow={!isMobile}
        receiveShadow={!isMobile}
      />

      <instancedMesh
        ref={rubbleMeshRef}
        args={[rubbleGeometry, rubbleMaterial, rubbleTransforms.length]}
        receiveShadow={!isMobile}
      />

      <instancedMesh
        ref={bgMoundMeshRef}
        args={[bgGeometry, bgMaterial, bgTransforms.length]}
      />
    </group>
  )
}

function ReefCorals({ bumpMap, isMobile }) {
  const formations = useMemo(() => {
    const specs = getLayeredCoralFormations().filter(
      (s) => !(isMobile && s.optional)
    )
    return specs.map((s) => {
      const floorY = -2.1 + sampleSeabedHeight(s.x, s.z)
      return {
        position: [s.x, floorY - 0.03, s.z],
        rotation: [0, s.rotY, 0],
        scale: s.scale,
        type: s.type,
        growthForm: s.growthForm,
        tintFactor: s.tint,
      }
    })
  }, [isMobile])

  return (
    <group>
      {formations.map((coral, index) => (
        <CoralCluster
          key={index}
          {...coral}
          bumpMap={bumpMap}
          quality={isMobile ? "low" : "high"}
          castShadow={!isMobile}
          receiveShadow={!isMobile}
        />
      ))}
    </group>
  )
}

/**
 * Screen-space surface glow: lighter water toward the top of the frame that
 * fades to the plain fog colour, so the empty upper part of the scene is a
 * lit water column instead of a flat colour. Opaque + drawn first, so it
 * sits behind everything; its base colour is the fog colour, which keeps the
 * horizon seamless.
 */
function SurfaceGlow({ uniforms }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 1.0, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uBase;
          uniform vec3 uTop;
          uniform float uAmount;
          varying vec2 vUv;
          void main() {
            float h = smoothstep(0.38, 1.0, vUv.y);
            float a = h * h * (3.0 - 2.0 * h) * uAmount;
            gl_FragColor = vec4(mix(uBase, uTop, a), 1.0);
            #include <colorspace_fragment>
          }
        `,
      }),
    [uniforms]
  )

  useEffect(() => () => material.dispose(), [material])

  return (
    <mesh frustumCulled={false} renderOrder={-1000} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  )
}

function SoftLightScattering({ timeUniform }) {
  const raysGroupRef = useRef()

  const { geometry, material } = useMemo(() => {
    const geom = new THREE.PlaneGeometry(4.2, 13, 1, 1)

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: timeUniform,
        uColor: { value: new THREE.Color("#8ec2c8") },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;

        void main() {
          float centerDist = abs(vUv.x - 0.5) * 2.0;
          float horizSoft = pow(clamp(1.0 - centerDist, 0.0, 1.0), 3.0);
          float vertFade = smoothstep(0.0, 0.38, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
          float streak = 0.76 + 0.24 * sin(vUv.x * 18.0 + uTime * 0.42 + vUv.y * 3.0);
          float alpha = horizSoft * vertFade * streak * 0.036;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    })

    return { geometry: geom, material: mat }
  }, [timeUniform])

  useEffect(() => {
    return () => {
      geometry.dispose()
      material.dispose()
    }
  }, [geometry, material])

  useFrame((state) => {
    if (!raysGroupRef.current) return
    raysGroupRef.current.position.x =
      Math.sin(state.clock.elapsedTime * 0.12) * 0.2
  })

  const shafts = [
    { pos: [-0.4, 2.4, -5.0], rot: [0.08, 0.08, -0.11], scale: [1.25, 1, 1] },
    { pos: [2.2, 2.6, -5.6], rot: [0.06, -0.05, -0.09], scale: [1.4, 1.05, 1] },
    { pos: [4.8, 2.3, -4.4], rot: [0.08, -0.1, -0.12], scale: [1.15, 1, 1] },
  ]

  return (
    <group ref={raysGroupRef}>
      {shafts.map((s, idx) => (
        <mesh
          key={idx}
          geometry={geometry}
          material={material}
          position={s.pos}
          rotation={s.rot}
          scale={s.scale}
        />
      ))}
    </group>
  )
}

export default function ReefScene({ scrollProgressRef, isMobile = false }) {
  const timeUniform = useMemo(() => ({ value: 0 }), [])
  const coralBump = useMemo(() => createOrganicSurfaceBump(2.5, 83), [])
  const sunLightRef = useRef()
  const waterProgress = useRef(0)
  const glowUniforms = useMemo(
    () => ({
      uBase: { value: new THREE.Color("#134552") },
      uTop: { value: new THREE.Color("#2f8497") },
      uAmount: { value: 0.6 },
    }),
    []
  )

  useEffect(() => {
    return () => {
      coralBump.dispose()
    }
  }, [coralBump])

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    timeUniform.value = t

    const p = THREE.MathUtils.clamp(scrollProgressRef?.current ?? 0, 0, 1)

    // Depth colour blending: fog and background share one colour so the far
    // edge of the seabed melts into the water, and both deepen with scroll.
    waterProgress.current = THREE.MathUtils.damp(
      waterProgress.current,
      p,
      3,
      Math.min(delta, 0.05)
    )
    const wp = waterProgress.current
    const k = wp * wp * (3 - 2 * wp)
    const { scene } = state
    if (scene.fog) {
      scene.fog.color.lerpColors(WATER_SHALLOW, WATER_DEEP, k)
      scene.fog.density = THREE.MathUtils.lerp(0.046, 0.058, k)
      if (scene.background && scene.background.isColor) {
        scene.background.copy(scene.fog.color)
      }
      glowUniforms.uBase.value.copy(scene.fog.color)
      glowUniforms.uTop.value.lerpColors(GLOW_SHALLOW, GLOW_DEEP, k)
      glowUniforms.uAmount.value = THREE.MathUtils.lerp(0.62, 0.5, k)
    }
    if (sunLightRef.current) {
      // Attenuate slightly as the camera descends deeper into the reef
      sunLightRef.current.intensity = THREE.MathUtils.lerp(2.5, 2.2, p)
    }
  })

  return (
    <>
      <color attach="background" args={["#134552"]} />
      <fogExp2 attach="fog" args={["#134552", 0.046]} />

      <hemisphereLight args={["#8fc3cb", "#1a3a42", 1.05]} />

      <directionalLight
        ref={sunLightRef}
        position={[1.8, 9.5, 2.5]}
        intensity={1.9}
        color="#b8dce0"
        castShadow={!isMobile}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={26}
        shadow-camera-left={-9.5}
        shadow-camera-right={9.5}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0005}
      />

      <directionalLight
        position={[4.5, 3.8, -9.5]}
        intensity={1.0}
        color="#5fa3b0"
      />

      <SurfaceGlow uniforms={glowUniforms} />
      <SoftLightScattering timeUniform={timeUniform} />
      <SeabedAndReefTerrain timeUniform={timeUniform} isMobile={isMobile} />
      <ReefCorals bumpMap={coralBump} isMobile={isMobile} />
      <MarineParticles count={isMobile ? 150 : 260} />
      <DescentCameraController scrollProgressRef={scrollProgressRef} />
    </>
  )
}
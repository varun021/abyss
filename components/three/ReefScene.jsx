"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import CoralCluster from "./CoralCluster"
import { createRockField } from "./reefRocks"
import { SAND_PBR } from "./reefAssets"
import MarineParticles from "./MarineParticles"
import {
  createOrganicSurfaceBump,
  createSandTextures,
  createRng,
  fbm2D,
  getLayeredCoralFormations,
  sampleSeabedHeight,
} from "./reefEnvironmentData"

/**
 * Injects subtle animated water caustics attenuated with camera distance
 * and slight leftward calm so foreground typography remains readable.
 */
function attachCausticsShader(material, timeUniform, strength = 0.16, opts = {}) {
  const antiTile = !!opts.antiTile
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
        "#include <map_fragment>",
        antiTile
          ? `#ifdef USE_MAP
               // Break up texture repetition: blend a second, rotated and
               // rescaled sample using a slow world-space mask.
               vec4 sandA = texture2D( map, vMapUv );
               vec2 uvB = mat2(0.82, -0.57, 0.57, 0.82) * vMapUv * 0.37 + vec2(0.43, 0.17);
               vec4 sandB = texture2D( map, uvB );
               float tileMix = smoothstep(0.25, 0.75, sin(vWorldPos.x * 0.21 + sin(vWorldPos.z * 0.17) * 1.3) * 0.5 + 0.5);
               diffuseColor *= mix(sandA, sandB, tileMix * 0.55);
             #endif`
          : "#include <map_fragment>"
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
  material.customProgramCacheKey = () =>
    `caustics-doc-${strength.toFixed(2)}-${antiTile ? "at" : "na"}`
}

/** Water colour shifts from lit shallows to deep water as the camera descends. */
const WATER_SHALLOW = new THREE.Color("#134552")
const WATER_DEEP = new THREE.Color("#0b252d")
const GLOW_SHALLOW = new THREE.Color("#2f8497")
const GLOW_DEEP = new THREE.Color("#1d5a69")
const WATER_ABYSS = new THREE.Color("#050f19")

/**
 * The page is Hero + Reef + Midwater + Archive, and the page-level progress runs
 * 0..1 across all of it. Keep this equal to the number of sections inside the
 * journey div in page.js. The first two sections drive the reef exactly as
 * before (reef 0..1); everything after drives the deep descent (deep 0..1).
 */
const JOURNEY_SECTIONS = 4

function splitProgress(raw) {
  const x = THREE.MathUtils.clamp(raw, 0, 1) * (JOURNEY_SECTIONS - 1)
  return {
    reef: THREE.MathUtils.clamp(x, 0, 1),
    deep: THREE.MathUtils.clamp((x - 1) / (JOURNEY_SECTIONS - 2), 0, 1),
  }
}

const smooth01 = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Drifting particulate that rises past the camera, which is what makes the
 * camera feel like it is sinking once the reef has left the frame. Wraps in
 * the vertex shader, so there is no per-frame buffer work.
 */
function MarineSnow({ scrollProgressRef, isMobile }) {
  const ref = useRef()
  const count = isMobile ? 320 : 760
  const { geometry, material, uniforms } = useMemo(() => {
    const rng = createRng(4242)
    const pos = new Float32Array(count * 3)
    const seed = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * 26
      pos[i * 3 + 1] = rng() * 24
      pos[i * 3 + 2] = -rng() * 26 + 4
      seed[i] = rng()
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3))
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1))
    const u = {
      uTime: { value: 0 },
      uDrop: { value: 0 },
      uAmount: { value: 0 },
      uScale: { value: 400 },
    }
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: u,
      vertexShader: `
        attribute float aSeed;
        uniform float uTime, uDrop, uScale;
        varying float vFade;
        void main() {
          vec3 p = position;
          float H = 24.0;
          // scrolling down the water column == particles rising past the lens
          p.y = mod(p.y + uDrop * 46.0 + uTime * (0.05 + aSeed * 0.07), H) - 8.0;
          p.x += sin(uTime * 0.18 + aSeed * 40.0) * 0.35;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = -mv.z;
          gl_PointSize = clamp((0.04 + aSeed * aSeed * 0.12) * uScale / dist, 1.0, 12.0);
          vFade = smoothstep(1.5, 5.0, dist) * (1.0 - smoothstep(14.0, 26.0, dist))
                * (0.35 + aSeed * 0.65);
        }
      `,
      fragmentShader: `
        uniform float uAmount;
        varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.1, d) * vFade * uAmount;
          gl_FragColor = vec4(vec3(0.55, 0.78, 0.86), a);
        }
      `,
    })
    return { geometry: g, material: m, uniforms: u }
  }, [count])

  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  useFrame((state) => {
    const { deep } = splitProgress(scrollProgressRef?.current ?? 0)
    uniforms.uTime.value = state.clock.elapsedTime
    uniforms.uDrop.value = deep
    uniforms.uAmount.value = 0.85 * smooth01(0.02, 0.3, deep)
    uniforms.uScale.value = state.size.height * state.viewport.dpr * 0.5
    if (ref.current) ref.current.position.copy(state.camera.position)
    if (ref.current) ref.current.visible = deep > 0.01
  })

  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />
}

/**
 * Single camera controller: maps scroll descent (0 = surface approach, 1 = reef view)
 * with subtle layered ambient motion inside one unified frame update.
 */
function DescentCameraController({ scrollProgressRef }) {
  const { camera } = useThree()
  const smoothedProgress = useRef(0)
  const smoothedDeep = useRef(0)
  const desiredPos = useMemo(() => new THREE.Vector3(), [])
  const desiredTarget = useMemo(() => new THREE.Vector3(), [])
  const currentTarget = useMemo(() => new THREE.Vector3(-0.3, 1.2, -4.0), [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const split = splitProgress(scrollProgressRef?.current ?? 0)

    smoothedProgress.current = THREE.MathUtils.damp(
      smoothedProgress.current,
      split.reef,
      4.5,
      dt
    )
    smoothedDeep.current = THREE.MathUtils.damp(smoothedDeep.current, split.deep, 4.5, dt)

    const p = smoothedProgress.current
    const d = smoothedDeep.current

    const baseX = THREE.MathUtils.lerp(-0.15, -0.35, p)
    const baseY = THREE.MathUtils.lerp(4.4, 1.55, p)
    const baseZ = THREE.MathUtils.lerp(11.4, 9.5, p)

    const lookX = THREE.MathUtils.lerp(-0.2, -0.65, p)
    // Past the reef the gaze settles slightly downward into open water
    const lookY = THREE.MathUtils.lerp(1.4, 0.12, p) - smooth01(0, 1, d) * 1.1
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

/** One InstancedMesh per rock form; matrices/colours written once. */
function InstancedBatch({ geometry, material, items, castShadow, receiveShadow }) {
  const ref = useRef()

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    items.forEach((item, i) => {
      mesh.setMatrixAt(i, item.matrix)
      if (item.color) mesh.setColorAt(i, item.color)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [items])

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  )
}

/**
 * Loads the optional ambientCG sand maps (see SAND_PBR in reefAssets.js).
 * Non-suspending. Returns null while loading, the maps when ready, or false
 * if anything failed (a console warning is logged), in which case the
 * procedural sand is generated and used.
 */
function useSandPbr(entry) {
  const gl = useThree((state) => state.gl)
  const [pbr, setPbr] = useState(null)

  useEffect(() => {
    if (!entry) return undefined
    let cancelled = false
    const loaded = []
    const loader = new THREE.TextureLoader()
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy())

    const load = (url, srgb) =>
      new Promise((resolve, reject) => {
        loader.load(
          url,
          (tex) => {
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping
            tex.anisotropy = aniso
            tex.repeat.set(entry.repeat?.[0] ?? 16, entry.repeat?.[1] ?? 13)
            if (srgb) tex.colorSpace = THREE.SRGBColorSpace
            loaded.push(tex)
            resolve(tex)
          },
          undefined,
          reject
        )
      })

    Promise.all([
      load(entry.color, true),
      load(entry.normal, false),
      entry.roughness ? load(entry.roughness, false) : Promise.resolve(null),
    ])
      .then(([color, normal, roughness]) => {
        if (!cancelled) setPbr({ color, normal, roughness })
      })
      .catch((err) => {
        console.warn(
          `[reef] Sand PBR textures failed to load (${entry.color}); using procedural sand.`,
          err
        )
        if (!cancelled) setPbr(false)
      })

    return () => {
      cancelled = true
      loaded.forEach((t) => t.dispose())
    }
  }, [entry, gl])

  return pbr
}

function SeabedAndReefTerrain({ timeUniform, isMobile, rockField }) {
  const pbr = useSandPbr(SAND_PBR)
  // Procedural sand: used when no PBR set is configured, or if it failed to load
  const needProcedural = !SAND_PBR || pbr === false
  const procedural = useMemo(
    () => (needProcedural ? createSandTextures() : null),
    [needProcedural]
  )

  const { sandGeometry, sandMaterial } = useMemo(() => {
    const segs = isMobile ? 48 : 80
    const geom = new THREE.PlaneGeometry(48, 38, segs, segs)
    geom.rotateX(-Math.PI / 2)

    const pos = geom.attributes.position
    const colors = new Float32Array(pos.count * 3)
    // Macro variation multipliers (linear): lighter / darker patches of sand
    const cA = new THREE.Color().setRGB(0.6, 0.7, 0.7)
    const cB = new THREE.Color().setRGB(0.88, 0.9, 0.88)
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

    let mat
    if (pbr) {
      // Underwater tint: red is absorbed first, so beige sand reads teal-grey
      mat = new THREE.MeshStandardMaterial({
        color: "#7fa7a4",
        vertexColors: true,
        map: pbr.color,
        normalMap: pbr.normal,
        normalScale: new THREE.Vector2(0.9, SAND_PBR.normalFlipY ? -0.9 : 0.9),
        roughnessMap: pbr.roughness,
        roughness: 1,
        metalness: 0.0,
      })
    } else if (procedural) {
      mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: procedural.map,
        bumpMap: procedural.bumpMap,
        bumpScale: 0.04,
        roughness: 0.95,
        metalness: 0.0,
      })
    } else {
      // PBR configured but still loading: plain tinted sand, swapped on load
      mat = new THREE.MeshStandardMaterial({
        color: "#4d6b69",
        vertexColors: true,
        roughness: 0.95,
        metalness: 0.0,
      })
    }
    attachCausticsShader(mat, timeUniform, 0.15, { antiTile: !!mat.map })

    return { sandGeometry: geom, sandMaterial: mat }
  }, [pbr, procedural, timeUniform, isMobile])

  const { rockMaterial, ridgeMaterial } = useMemo(() => {
    const rock = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    })
    attachCausticsShader(rock, timeUniform, 0.11)

    const ridge = new THREE.MeshStandardMaterial({
      color: "#15272e",
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    })
    return { rockMaterial: rock, ridgeMaterial: ridge }
  }, [timeUniform])

  useEffect(() => {
    return () => {
      sandGeometry.dispose()
      sandMaterial.dispose()
      rockMaterial.dispose()
      ridgeMaterial.dispose()
    }
  }, [sandGeometry, sandMaterial, rockMaterial, ridgeMaterial])

  useEffect(() => {
    return () => {
      if (procedural) {
        procedural.map.dispose()
        procedural.bumpMap.dispose()
      }
    }
  }, [procedural])

  return (
    <group>
      <mesh
        geometry={sandGeometry}
        material={sandMaterial}
        receiveShadow={!isMobile}
      />

      {rockField.rocks.map((batch, i) => (
        <InstancedBatch
          key={`rock-${i}`}
          geometry={batch.geometry}
          material={rockMaterial}
          items={batch.items}
          castShadow={!isMobile}
          receiveShadow={!isMobile}
        />
      ))}

      {rockField.pebbles.map((batch, i) => (
        <InstancedBatch
          key={`pebble-${i}`}
          geometry={batch.geometry}
          material={rockMaterial}
          items={batch.items}
          receiveShadow={!isMobile}
        />
      ))}

      {rockField.ridges.map((batch, i) => (
        <InstancedBatch
          key={`ridge-${i}`}
          geometry={batch.geometry}
          material={ridgeMaterial}
          items={batch.items}
        />
      ))}
    </group>
  )
}

function ReefCorals({ bumpMap, isMobile, rockField }) {
  const formations = useMemo(() => {
    const specs = getLayeredCoralFormations().filter(
      (s) => !(isMobile && s.optional)
    )
    return specs.map((s) => {
      const floorY = -2.1 + sampleSeabedHeight(s.x, s.z)

      // Sit on a rock when the whole footprint is over one; otherwise on sand
      const r = 0.3 * s.scale
      const probes = [
        [0, 0],
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
      ].map(([dx, dz]) => rockField.heightAt(s.x + dx, s.z + dz))
      const onRock = probes.every((h) => h !== null)
      const baseY = onRock ? Math.min(...probes) : floorY

      return {
        position: [s.x, baseY - 0.03, s.z],
        rotation: [0, s.rotY, 0],
        scale: s.scale,
        type: s.type,
        growthForm: s.growthForm,
        tintFactor: s.tint,
      }
    })
  }, [isMobile, rockField])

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
          uniform float uDeep;
          uniform float uTime;
          uniform vec3 uAbyss;
          varying vec2 vUv;
          void main() {
            float h = smoothstep(0.38, 1.0, vUv.y);
            float a = h * h * (3.0 - 2.0 * h) * uAmount;
            vec3 c = mix(uBase, uTop, a);
            // Deep water: the bottom of the frame falls into darkness and a
            // wide soft column of surface light leans in from the upper right.
            float low = 1.0 - smoothstep(0.0, 0.75, vUv.y);
            c = mix(c, uAbyss, low * low * uDeep * 0.9);
            float lean = vUv.x - (0.74 + 0.05 * sin(uTime * 0.07)) + (1.0 - vUv.y) * 0.22;
            float col = exp(-lean * lean * 9.0);
            c += uTop * col * smoothstep(0.05, 1.0, vUv.y) * uDeep * (1.0 - 0.55 * uDeep) * 0.5;
            // dither to avoid banding on the long dark gradients
            c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
            gl_FragColor = vec4(c, 1.0);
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

/**
 * Tall, faint shafts that hang in the open water after the reef has left,
 * following the camera so the surface light is always overhead. They thin out
 * toward the Archive.
 */
function DeepRays({ scrollProgressRef, timeUniform }) {
  const groupRef = useRef()
  const { geometry, material, amount } = useMemo(() => {
    const amountU = { value: 0 }
    return {
      amount: amountU,
      geometry: new THREE.PlaneGeometry(5, 46, 1, 1),
      material: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: timeUniform,
          uAmount: amountU,
          uColor: { value: new THREE.Color("#5fa3b8") },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime, uAmount;
          uniform vec3 uColor;
          varying vec2 vUv;
          void main() {
            float c = abs(vUv.x - 0.5) * 2.0;
            float soft = pow(clamp(1.0 - c, 0.0, 1.0), 2.5);
            float streak = 0.75 + 0.25 * sin(vUv.x * 14.0 + uTime * 0.25 + vUv.y * 2.0);
            // brightest high up, gone well below the camera
            float v = smoothstep(0.0, 0.5, vUv.y) * (0.4 + 0.6 * vUv.y);
            gl_FragColor = vec4(uColor, soft * streak * v * uAmount);
          }
        `,
      }),
    }
  }, [timeUniform])

  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  useFrame((state) => {
    const { deep } = splitProgress(scrollProgressRef?.current ?? 0)
    amount.value = 0.06 * smooth01(0.03, 0.3, deep) * (1 - 0.75 * smooth01(0.45, 1, deep))
    const g = groupRef.current
    if (!g) return
    g.visible = amount.value > 0.001
    g.position.set(state.camera.position.x, state.camera.position.y + 12, state.camera.position.z)
  })

  const shafts = [
    { p: [-9, 0, -14], r: 0.2, s: 1.5 },
    { p: [-3, 0, -20], r: 0.16, s: 1.9 },
    { p: [4, 0, -16], r: 0.22, s: 1.3 },
    { p: [10, 0, -22], r: 0.18, s: 2.0 },
    { p: [15, 0, -12], r: 0.25, s: 1.1 },
  ]
  return (
    <group ref={groupRef}>
      {shafts.map((sh, i) => (
        <mesh
          key={i}
          geometry={geometry}
          material={material}
          position={sh.p}
          rotation={[0, 0, sh.r]}
          scale={[sh.s, 1, 1]}
        />
      ))}
    </group>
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
  const rockField = useMemo(() => createRockField({ isMobile }), [isMobile])

  useEffect(() => {
    return () => rockField.dispose()
  }, [rockField])
  const sunLightRef = useRef()
  const waterProgress = useRef(0)
  const deepProgress = useRef(0)
  const reefGroupRef = useRef()
  const glowUniforms = useMemo(
    () => ({
      uBase: { value: new THREE.Color("#134552") },
      uTop: { value: new THREE.Color("#2f8497") },
      uAmount: { value: 0.6 },
      uDeep: { value: 0 },
      uTime: timeUniform,
      uAbyss: { value: new THREE.Color("#02070d") },
    }),
    [timeUniform]
  )

  useEffect(() => {
    return () => {
      coralBump.dispose()
    }
  }, [coralBump])

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    timeUniform.value = t

    const split = splitProgress(scrollProgressRef?.current ?? 0)
    const p = split.reef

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
    deepProgress.current = THREE.MathUtils.damp(
      deepProgress.current,
      split.deep,
      3,
      Math.min(delta, 0.05)
    )
    const dp = deepProgress.current
    const dk = smooth01(0, 1, dp)

    // The reef leaves by travelling away first (so the camera never meets the
    // sand edge) and then rising out of frame: the camera is effectively sinking.
    const g = smooth01(0, 0.5, dp)
    if (reefGroupRef.current) {
      const grp = reefGroupRef.current
      grp.visible = g < 0.995
      grp.position.set(0, smooth01(0.2, 1, g) * 34, -(1 - (1 - g) * (1 - g)) * 46)
    }

    const { scene } = state
    if (scene.fog) {
      scene.fog.color.lerpColors(WATER_SHALLOW, WATER_DEEP, k).lerp(WATER_ABYSS, dk)
      // Thicken the water while the reef leaves so it dissolves instead of
      // showing a hard seabed edge against open water.
      scene.fog.density =
        THREE.MathUtils.lerp(0.046, 0.058, k) + 0.13 * smooth01(0, 0.35, dp)
      if (scene.background && scene.background.isColor) {
        scene.background.copy(scene.fog.color)
      }
      glowUniforms.uBase.value.copy(scene.fog.color)
      glowUniforms.uTop.value.lerpColors(GLOW_SHALLOW, GLOW_DEEP, k).lerp(WATER_DEEP, dk)
      glowUniforms.uDeep.value = dk
      glowUniforms.uAmount.value =
        THREE.MathUtils.lerp(0.62, 0.5, k) * (1 - 0.8 * smooth01(0, 0.7, dp))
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
      <group ref={reefGroupRef}>
        <SoftLightScattering timeUniform={timeUniform} />
        <SeabedAndReefTerrain
          timeUniform={timeUniform}
          isMobile={isMobile}
          rockField={rockField}
        />
        <ReefCorals bumpMap={coralBump} isMobile={isMobile} rockField={rockField} />
      </group>
      <DeepRays scrollProgressRef={scrollProgressRef} timeUniform={timeUniform} />
      <MarineSnow scrollProgressRef={scrollProgressRef} isMobile={isMobile} />
      <MarineParticles count={isMobile ? 150 : 260} />
      <DescentCameraController scrollProgressRef={scrollProgressRef} />
    </>
  )
}
"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { journey } from "../journey/journey"
import { rig, createSceneTimeline } from "./sceneRig"
import GuideFish from "./GuideFish"
import { WithFishModel } from "./fishModels"
import Manta from "./Manta"
import ReefPlants from "./ReefPlants"
import ReefFish from "./ReefFish"
import CoralCluster from "./CoralCluster"
import { createRockField } from "./reefRocks"
import { SAND_PBR } from "./reefAssets"
import MarineParticles from "./MarineParticles"
import OpenOceanSchools from "./OpenOceanSchools"
import AbyssLife from "./AbyssLife"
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

/**
 * Smooths the journey position once per frame and plays the scene timeline
 * to it. Runs before every other frame callback (priority -1) so all scene
 * components read the same rig values.
 */
function RigDriver() {
  const tl = useMemo(() => createSceneTimeline(), [])
  useEffect(() => () => tl.kill(), [tl])
  useFrame((_, delta) => {
    rig.c = THREE.MathUtils.damp(rig.c, journey.c, 4.5, Math.min(delta, 0.05))
    tl.time(rig.c)
  }, -1)
  return null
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
function MarineSnow({ isMobile }) {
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
    uniforms.uTime.value = state.clock.elapsedTime
    // Keeps rising for the whole descent (wraps in the shader).
    uniforms.uDrop.value = Math.max(0, rig.c - 2) / 3
    uniforms.uAmount.value = rig.snow
    uniforms.uScale.value = state.size.height * state.viewport.dpr * 0.5
    if (ref.current) ref.current.position.copy(state.camera.position)
    if (ref.current) ref.current.visible = rig.snow > 0.01
  })

  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />
}

/**
 * Single camera controller. Every move comes from the scene timeline (rig):
 *
 * Surface/Journey: holds high in bright water while the guide is introduced.
 * Coral:   cranes down, orbiting the reef from the right, and lands on the
 *          original reef framing at orbit = 1 (the Coral section's view).
 * Open ocean / Encounter: trucks and dollies with the schools and the manta.
 * Deep / Abyss / Final: looks further down while the lens narrows.
 * Throughout: a slight roll that follows scroll speed (off for reduced motion).
 */
const ORBIT_PIVOT = new THREE.Vector2(-0.35, -3.5) // x, z the reef orbit turns around
const ORBIT_START = 0.42 // radians to the right of the final reef framing

function DescentCameraController() {
  const { camera } = useThree()
  const roll = useRef(0)
  const prevC = useRef(null)
  const baseFov = useRef(null)
  const desiredPos = useMemo(() => new THREE.Vector3(), [])
  const desiredTarget = useMemo(() => new THREE.Vector3(), [])
  const currentTarget = useMemo(() => new THREE.Vector3(-0.3, 1.2, -4.0), [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    if (baseFov.current === null) baseFov.current = camera.fov
    if (prevC.current === null) prevC.current = rig.c
    const scrollVel = (rig.c - prevC.current) / Math.max(dt, 1e-4)
    prevC.current = rig.c

    const p = rig.orbit
    const pe = smooth01(0, 1, p)

    // Reef orbit: angle and radius both settle on (-0.35, 1.55, 9.5) at p = 1.
    const angle = (1 - pe) * ORBIT_START
    const radius = THREE.MathUtils.lerp(14.9, 13.0, p)
    const baseX = ORBIT_PIVOT.x + Math.sin(angle) * radius + rig.truck
    const baseZ = ORBIT_PIVOT.y + Math.cos(angle) * radius - rig.dolly
    const baseY = THREE.MathUtils.lerp(4.4, 1.55, p)

    const lookX = THREE.MathUtils.lerp(-0.2, -0.65, p) + rig.truck * 0.6
    const lookY = THREE.MathUtils.lerp(1.4, 0.12, p) - rig.lookDown * 1.1
    const lookZ = THREE.MathUtils.lerp(-4.5, -3.5, p)

    const ambientX = Math.sin(t * 0.11) * 0.13
    const ambientY = Math.sin(t * 0.16) * 0.07

    desiredPos.set(baseX + ambientX, baseY + ambientY, baseZ)
    desiredTarget.set(lookX + ambientX * 0.4, lookY + ambientY * 0.4, lookZ)

    camera.position.lerp(desiredPos, 1 - Math.exp(-6 * dt))
    currentTarget.lerp(desiredTarget, 1 - Math.exp(-6 * dt))
    camera.lookAt(currentTarget)

    // Bank into scroll moves; a slow drift keeps it from ever sitting dead level.
    const rollTarget = journey.reduced
      ? 0
      : THREE.MathUtils.clamp(scrollVel * 0.03, -0.035, 0.035) + Math.sin(t * 0.07) * 0.008
    roll.current = THREE.MathUtils.damp(roll.current, rollTarget, 2.5, dt)
    camera.rotateZ(roll.current)

    const fov = baseFov.current - (journey.reduced ? 0 : rig.fov)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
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
function DeepRays({ timeUniform }) {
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
    amount.value = rig.rays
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

export default function ReefScene({ isMobile = false }) {
  const timeUniform = useMemo(() => ({ value: 0 }), [])
  const coralBump = useMemo(() => createOrganicSurfaceBump(2.5, 83), [])
  const rockField = useMemo(() => createRockField({ isMobile }), [isMobile])

  useEffect(() => {
    return () => rockField.dispose()
  }, [rockField])
  const sunLightRef = useRef()
  const hemiRef = useRef()
  const fillRef = useRef()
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

    // The reef leaves by travelling away first (so the camera never meets the
    // sand edge) and then rising out of frame: the camera is effectively sinking.
    const g = rig.reefAway
    if (reefGroupRef.current) {
      const grp = reefGroupRef.current
      grp.visible = g < 0.995
      grp.position.set(0, smooth01(0.2, 1, g) * 34, -(1 - (1 - g) * (1 - g)) * 46)
    }

    // Fog and background share one colour so the far edge of everything
    // melts into the water; the timeline darkens both with depth.
    const { scene } = state
    if (scene.fog) {
      scene.fog.color.copy(rig.water)
      scene.fog.density = rig.fog
      if (scene.background && scene.background.isColor) scene.background.copy(rig.water)
      glowUniforms.uBase.value.copy(rig.water)
      glowUniforms.uTop.value.copy(rig.glowTop)
      glowUniforms.uDeep.value = rig.glowDeep
      glowUniforms.uAmount.value = rig.glowAmount
    }
    if (sunLightRef.current) sunLightRef.current.intensity = rig.sun
    if (hemiRef.current) hemiRef.current.intensity = rig.hemi
    if (fillRef.current) fillRef.current.intensity = rig.fill
  })

  return (
    <>
      <color attach="background" args={["#134552"]} />
      <fogExp2 attach="fog" args={["#134552", 0.046]} />

      <hemisphereLight ref={hemiRef} args={["#8fc3cb", "#1a3a42", 1.05]} />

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
        ref={fillRef}
        position={[4.5, 3.8, -9.5]}
        intensity={1.0}
        color="#5fa3b0"
      />

      <RigDriver />
      <DescentCameraController />
      <SurfaceGlow uniforms={glowUniforms} />
      <group ref={reefGroupRef}>
        <SoftLightScattering timeUniform={timeUniform} />
        <SeabedAndReefTerrain
          timeUniform={timeUniform}
          isMobile={isMobile}
          rockField={rockField}
        />
        <ReefCorals bumpMap={coralBump} isMobile={isMobile} rockField={rockField} />
        <ReefPlants rockField={rockField} timeUniform={timeUniform} isMobile={isMobile} />
        <WithFishModel slot="reef">{(model) => <ReefFish isMobile={isMobile} model={model} />}</WithFishModel>
      </group>
      <DeepRays timeUniform={timeUniform} />
      <MarineSnow isMobile={isMobile} />
      <MarineParticles count={isMobile ? 150 : 260} />
      <WithFishModel slot="pelagic">{(model) => <OpenOceanSchools isMobile={isMobile} model={model} />}</WithFishModel>
      <AbyssLife isMobile={isMobile} />
      <WithFishModel slot="guide">{(model) => <GuideFish isMobile={isMobile} model={model} />}</WithFishModel>
      <Manta isMobile={isMobile} />
    </>
  )
}
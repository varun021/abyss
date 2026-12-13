"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { createRng } from "./reefEnvironmentData"
import { rig } from "./sceneRig"
import Anglerfish from "./Anglerfish"

/**
 * The Abyss (sections 6-7): bioluminescence in the dark.
 *  - plankton that twinkles and rises past the lens as you scroll down
 *  - a few jellyfish: pulsing fresnel bells with swaying tentacles
 *  - one distant anglerfish lure, bobbing and flickering
 * Everything is additive, ignores fog (it is its own light) and is anchored
 * to the camera like MarineSnow, since the deep fog hides anything far away.
 */

const smooth01 = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function Plankton({ count, uniforms }) {
  const { geometry, material } = useMemo(() => {
    const rng = createRng(777)
    const pos = new Float32Array(count * 3)
    const seed = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * 14
      pos[i * 3 + 1] = rng() * 12
      pos[i * 3 + 2] = -1.5 - rng() * 10
      seed[i] = rng()
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3))
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1))
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms,
      vertexShader: `
        attribute float aSeed;
        uniform float uTime, uRise, uScale;
        varying float vGlow;
        varying float vHue;
        void main() {
          vec3 p = position;
          // Scrolling down = sinking = plankton rising past the lens.
          p.y = mod(p.y + uRise * 14.0 + uTime * (0.02 + aSeed * 0.03), 12.0) - 7.0;
          p.x += sin(uTime * 0.2 + aSeed * 50.0) * 0.2;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = -mv.z;
          // Mostly dim; each one flashes now and then.
          float flash = pow(0.5 + 0.5 * sin(uTime * (0.6 + aSeed * 1.4) + aSeed * 80.0), 14.0);
          vGlow = (0.18 + flash) * smoothstep(0.8, 2.5, dist) * (1.0 - smoothstep(9.0, 12.0, dist));
          vHue = aSeed;
          gl_PointSize = clamp((0.05 + flash * 0.05) * uScale / dist, 1.0, 10.0);
        }
      `,
      fragmentShader: `
        uniform float uFade;
        varying float vGlow;
        varying float vHue;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d);
          a *= a;
          vec3 col = mix(vec3(0.35, 0.85, 1.0), vec3(0.45, 1.0, 0.75), step(0.7, vHue));
          gl_FragColor = vec4(col, a * vGlow * uFade);
        }
      `,
    })
    return { geometry: g, material: m }
  }, [count, uniforms])

  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  return <points geometry={geometry} material={material} frustumCulled={false} />
}

/** Bell: a lathe profile, open underneath. Tentacles: line strips under the rim. */
function createJellyGeometries() {
  const profile = []
  const steps = 14
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 0.5
    // Slightly flattened dome that flares a little at the rim
    profile.push(new THREE.Vector2(Math.sin(a) * 0.36 * (1 + 0.08 * (i / steps)), Math.cos(a) * 0.26))
  }
  const bell = new THREE.LatheGeometry(profile, 28)

  const tentacles = 12
  const segs = 22
  const pos = []
  const along = []
  for (let k = 0; k < tentacles; k++) {
    const ang = (k / tentacles) * Math.PI * 2
    const r = 0.3 * (0.7 + 0.3 * ((k * 7) % 5) / 4)
    const len = 0.9 + ((k * 13) % 7) * 0.12
    for (let s = 0; s < segs; s++) {
      for (const j of [s, s + 1]) {
        const f = j / segs
        pos.push(Math.cos(ang) * r * (1 - f * 0.4), -f * len, Math.sin(ang) * r * (1 - f * 0.4))
        along.push(f)
      }
    }
  }
  const lines = new THREE.BufferGeometry()
  lines.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  lines.setAttribute("aAlong", new THREE.Float32BufferAttribute(along, 1))
  return { bell, lines }
}

const PULSE_GLSL = `
  // Swim stroke: quick contraction, slow recovery.
  float jellyPulse(float t) {
    float c = fract(t);
    return smoothstep(0.0, 0.18, c) * (1.0 - smoothstep(0.18, 1.0, c));
  }
`

function createJellyMaterials(color, phase, fade, time) {
  const shared = {
    uTime: time,
    uFade: fade,
    uPhase: { value: phase },
    uColor: { value: new THREE.Color(color) },
  }
  const bell = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: shared,
    vertexShader: `
      uniform float uTime, uPhase;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vH;
      ${PULSE_GLSL}
      void main() {
        float pulse = jellyPulse(uTime * 0.45 + uPhase);
        vec3 p = position;
        p.xz *= 1.0 - 0.16 * pulse;
        p.y *= 1.0 + 0.12 * pulse;
        vH = position.y / 0.26;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uFade;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying float vH;
      void main() {
        float rim = pow(1.0 - abs(dot(vNormalV, vViewDir)), 2.2);
        float rimBand = smoothstep(0.25, 0.0, vH) * 0.5; // brighter bell margin
        float a = (rim * 0.85 + rimBand + 0.06) * uFade;
        gl_FragColor = vec4(uColor * (1.0 + rimBand), a * 0.75);
      }
    `,
  })
  const lines = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: shared,
    vertexShader: `
      attribute float aAlong;
      uniform float uTime, uPhase;
      varying float vAlong;
      ${PULSE_GLSL}
      void main() {
        float pulse = jellyPulse(uTime * 0.45 + uPhase);
        vec3 p = position;
        p.xz *= 1.0 - 0.16 * pulse * (1.0 - aAlong);
        float sway = aAlong * aAlong;
        p.x += sin(uTime * 0.7 + uPhase * 6.0 - aAlong * 5.0) * 0.12 * sway;
        p.z += cos(uTime * 0.55 + uPhase * 4.0 - aAlong * 4.0) * 0.1 * sway;
        p.y += pulse * 0.05 * aAlong; // trails lag the stroke
        vAlong = aAlong;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uFade;
      varying float vAlong;
      void main() {
        gl_FragColor = vec4(uColor, (1.0 - vAlong) * 0.45 * uFade);
      }
    `,
  })
  return { bell, lines }
}

// Camera-relative resting spots in the final Archive framing (deep = 1, lens
// narrowed to ~36°, looking ~12° down). The desktop copy fills the left ~45%
// and the notes row the bottom ~20%, so life sits centre-right above it.
// Before deep = 1 each one is `rise` lower, so they drift up into place.
// X is pulled toward the centre on narrow (mobile) screens.
const JELLIES = [
  { pos: [0.95, -0.75, -4.8], scale: 1.0, color: "#7fd4ff", phase: 0.0, rise: 2.6 },
  { pos: [2.1, -1.75, -6.5], scale: 0.8, color: "#a99bff", phase: 0.37, rise: 3.2 },
  { pos: [0.14, -1.39, -5.5], scale: 0.55, color: "#7fffd9", phase: 0.71, rise: 2.2 },
  { pos: [2.3, -0.33, -8.0], scale: 0.7, color: "#7fd4ff", phase: 0.52, rise: 3.6, desktopOnly: true },
]
const LURE_POS = [2.05, -2.5, -7.2]
const MOBILE_X = 0.35
// Mobile copy covers nearly the whole screen: smaller, dimmer life behind it.
const MOBILE_SCALE = 0.55
const MOBILE_FADE = 0.55

function createGlowTexture() {
  const c = document.createElement("canvas")
  c.width = c.height = 64
  const ctx = c.getContext("2d")
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, "rgba(255,255,255,1)")
  g.addColorStop(0.2, "rgba(255,255,255,0.55)")
  g.addColorStop(1, "rgba(255,255,255,0)")
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export default function AbyssLife({ isMobile = false }) {
  const groupRef = useRef()
  const jellyRefs = useRef([])
  const lureRef = useRef()
  const lightRef = useRef()
  const anglerRef = useRef()
  const fadeU = useMemo(() => ({ value: 0 }), [])
  const timeU = useMemo(() => ({ value: 0 }), [])
  const visibility = useRef(0)
  const sinkRef = useRef(0)

  const planktonUniforms = useMemo(
    () => ({ uTime: timeU, uFade: fadeU, uRise: { value: 0 }, uScale: { value: 400 } }),
    [timeU, fadeU]
  )

  const jellies = useMemo(() => JELLIES.filter((j) => !(isMobile && j.desktopOnly)), [isMobile])
  const jellyGeo = useMemo(() => createJellyGeometries(), [])
  const jellyMats = useMemo(
    () => jellies.map((j) => createJellyMaterials(j.color, j.phase, fadeU, timeU)),
    [jellies, fadeU, timeU]
  )
  const { glowTex, lureCore, lureHalo } = useMemo(() => {
    const tex = createGlowTexture()
    const mk = (color, opacity) =>
      new THREE.SpriteMaterial({
        map: tex,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    return { glowTex: tex, lureCore: mk("#d8fff4", 1), lureHalo: mk("#58e0c0", 0.35) }
  }, [])

  useEffect(
    () => () => {
      jellyGeo.bell.dispose()
      jellyGeo.lines.dispose()
      jellyMats.forEach((m) => { m.bell.dispose(); m.lines.dispose() })
      glowTex.dispose()
      lureCore.dispose()
      lureHalo.dispose()
    },
    [jellyGeo, jellyMats, glowTex, lureCore, lureHalo]
  )

  useFrame((state, delta) => {
    const group = groupRef.current
    if (!group) return
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    // T = 1 when the Abyss fills the view (rig.c = 6); keeps growing through
    // the Final Descent so the jellies rise away above the sinking camera.
    const T = Math.max(0, (rig.c - 4.5) / 1.5)
    const target = smooth01(0.45, 0.75, T) * (1 - 0.7 * smooth01(1.8, 2.2, T))
    visibility.current = THREE.MathUtils.damp(visibility.current, target, 2.5, dt)
    sinkRef.current = THREE.MathUtils.damp(sinkRef.current, T, 2.2, dt)
    const vis = visibility.current
    group.visible = vis > 0.01
    if (!group.visible) return

    group.position.copy(state.camera.position)
    timeU.value = t
    fadeU.value = vis * (isMobile ? MOBILE_FADE : 1)
    planktonUniforms.uRise.value = sinkRef.current
    planktonUniforms.uScale.value = state.size.height * state.viewport.dpr * 0.5

    // Scroll-driven parallax: as you sink, the jellies rise past you.
    const sink = sinkRef.current - 1
    const xs = isMobile ? MOBILE_X : 1
    for (let i = 0; i < jellies.length; i++) {
      const j = jellies[i]
      const m = jellyRefs.current[i]
      if (!m) continue
      m.position.set(
        j.pos[0] * xs + Math.sin(t * 0.13 + j.phase * 9) * 0.15,
        j.pos[1] + sink * j.rise + Math.sin(t * 0.28 + j.phase * 6) * 0.05,
        j.pos[2]
      )
      m.rotation.z = Math.sin(t * 0.21 + j.phase * 5) * 0.18
      m.rotation.x = Math.cos(t * 0.17 + j.phase * 3) * 0.12
    }

    // Lure: slow bob and an uneven flicker.
    const lure = lureRef.current
    if (lure) {
      lure.position.set(
        LURE_POS[0] * xs + Math.sin(t * 0.3) * 0.12,
        LURE_POS[1] + sink * 1.5 + Math.sin(t * 0.8) * 0.06,
        LURE_POS[2]
      )
      const flicker = 0.75 + 0.25 * Math.sin(t * 5.1) * Math.sin(t * 2.3 + 1.0)
      // The reveal: the lure flares and lights its owner for a moment.
      const flare = 1 + rig.angler * 1.2
      lureCore.opacity = Math.min(1, vis * flicker * flare)
      lureHalo.opacity = Math.min(1, vis * 0.35 * flicker * flare)
      if (lightRef.current) lightRef.current.intensity = rig.angler * vis * 7 * flicker
      // Unlit, its fog-free body would read as a dark silhouette: only show
      // it while its own lure is lighting it.
      if (anglerRef.current) anglerRef.current.visible = rig.angler > 0.01
    }
  })

  return (
    <group ref={groupRef} visible={false}>
      <Plankton count={isMobile ? 220 : 520} uniforms={planktonUniforms} />
      {jellies.map((j, i) => (
        <group
          key={i}
          ref={(el) => {
            jellyRefs.current[i] = el
          }}
          scale={j.scale * (isMobile ? MOBILE_SCALE : 1)}
        >
          <mesh geometry={jellyGeo.bell} material={jellyMats[i].bell} frustumCulled={false} />
          <lineSegments geometry={jellyGeo.lines} material={jellyMats[i].lines} frustumCulled={false} />
        </group>
      ))}
      <group ref={lureRef}>
        <sprite material={lureHalo} scale={0.9} />
        <sprite material={lureCore} scale={0.12} />
        {/* Always mounted (intensity 0 when idle) so the light count never changes. */}
        <pointLight ref={lightRef} color="#9fffe6" intensity={0} distance={3.5} decay={2} />
        <group ref={anglerRef} visible={false}>
          <Anglerfish />
        </group>
      </group>
    </group>
  )
}

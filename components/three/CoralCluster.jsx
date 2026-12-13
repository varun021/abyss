"use client"

import { Component, Suspense, useEffect, useMemo } from "react"
import * as THREE from "three"
import { useGLTF } from "@react-three/drei"
import { buildCoralGeometry } from "./coralGeometry"
import { pickCoralGlb } from "./reefAssets"

/**
 * Palettes are [deep, mid, light]. Vertex colours blend between them along
 * each branch / plate, so the material colour itself stays white * tint.
 */
const CORAL_SPECIES = [
  // 0 Muted warm terracotta
  { palette: ["#7a4638", "#b8735d", "#d9a58d"], roughness: 0.84 },
  // 1 Sea-sage / olive
  { palette: ["#4a6254", "#779282", "#a9c2b3"], roughness: 0.86 },
  // 2 Sandy umber
  { palette: ["#7d5a3f", "#b88963", "#dcb995"], roughness: 0.85 },
  // 3 Dusty mauve
  { palette: ["#4f4160", "#7b6a82", "#a995b2"], roughness: 0.84 },
  // 4 Ivory / pale
  { palette: ["#8c8468", "#c9c0a6", "#e8e1cc"], roughness: 0.88 },
]

/* -------------------------------------------------------------------------- */
/* Procedural coral (always available, and the fallback for GLBs)             */
/* -------------------------------------------------------------------------- */

function ProceduralCoral({
  position,
  rotation,
  scale,
  type,
  growthForm,
  bumpMap,
  tintFactor,
  castShadow,
  receiveShadow,
  quality,
}) {
  const species = CORAL_SPECIES[Math.abs(type) % CORAL_SPECIES.length]

  const { geometry, material } = useMemo(() => {
    const seed =
      Math.abs(type) * 19 +
      Math.round((position[0] + 10) * 7) +
      Math.round((position[2] + 20) * 13)

    const palette = species.palette.map((c) => new THREE.Color(c))
    const geometry = buildCoralGeometry({ growthForm, palette, seed, quality })

    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(1, 1, 1).multiplyScalar(tintFactor),
      vertexColors: true,
      roughness: species.roughness,
      metalness: 0.0,
      bumpMap: bumpMap || null,
      bumpScale: bumpMap ? 0.04 : 0,
    })

    return { geometry, material }
  }, [species, growthForm, type, quality, bumpMap, tintFactor, position])

  useEffect(() => {
    return () => {
      geometry.dispose()
      material.dispose()
    }
  }, [geometry, material])

  return (
    <mesh
      geometry={geometry}
      material={material}
      position={position}
      rotation={rotation}
      scale={scale}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  )
}

/* -------------------------------------------------------------------------- */
/* GLB coral                                                                  */
/* -------------------------------------------------------------------------- */

class GlbBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.warn(
      `[reef] Coral GLB failed to load (${this.props.url}); using procedural coral instead.`,
      error
    )
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function GlbCoral({
  entry,
  position,
  rotation,
  scale,
  tintFactor,
  castShadow,
  receiveShadow,
}) {
  const { scene } = useGLTF(entry.url)

  const { root, materials } = useMemo(() => {
    scene.updateWorldMatrix(true, true)
    const box = new THREE.Box3().setFromObject(scene)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const k = (entry.height ?? 1.1) / Math.max(size.y, 1e-4)
    const inv = new THREE.Matrix4().copy(scene.matrixWorld).invert()

    const root = new THREE.Group()
    const materials = []

    scene.traverse((o) => {
      if (!o.isMesh) return
      const cloneMat = (m) => {
        const c = m.clone()
        if (c.color) c.color.multiplyScalar(tintFactor)
        materials.push(c)
        return c
      }
      // Geometry is shared with the cached GLB; only materials are cloned
      const mesh = new THREE.Mesh(
        o.geometry,
        Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material)
      )
      mesh.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))
      mesh.castShadow = castShadow
      mesh.receiveShadow = receiveShadow
      root.add(mesh)
    })

    // Normalise: centred on x/z, base just below the sand line, wanted height
    root.scale.setScalar(k)
    root.position.set(-center.x * k, -box.min.y * k - 0.05, -center.z * k)

    return { root, materials }
  }, [scene, entry.height, tintFactor, castShadow, receiveShadow])

  useEffect(() => {
    return () => materials.forEach((m) => m.dispose())
  }, [materials])

  return (
    <group position={position} rotation={rotation} scale={scale}>
      <primitive object={root} />
    </group>
  )
}

/* -------------------------------------------------------------------------- */
/* Public component                                                           */
/* -------------------------------------------------------------------------- */

export default function CoralCluster({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  type = 0,
  growthForm = "branching",
  bumpMap = null,
  tintFactor = 1,
  castShadow = true,
  receiveShadow = true,
  quality = "high",
}) {
  const entry = pickCoralGlb(growthForm, type)

  const procedural = (
    <ProceduralCoral
      position={position}
      rotation={rotation}
      scale={scale}
      type={type}
      growthForm={growthForm}
      bumpMap={bumpMap}
      tintFactor={tintFactor}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      quality={quality}
    />
  )

  if (!entry) return procedural

  // Show the procedural coral while the GLB streams in or if it fails
  return (
    <GlbBoundary url={entry.url} fallback={procedural}>
      <Suspense fallback={procedural}>
        <GlbCoral
          entry={entry}
          position={position}
          rotation={rotation}
          scale={scale}
          tintFactor={tintFactor}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
        />
      </Suspense>
    </GlbBoundary>
  )
}
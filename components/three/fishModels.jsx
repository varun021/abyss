"use client"

import { Component, Suspense, useEffect, useMemo } from "react"
import * as THREE from "three"
import { useGLTF } from "@react-three/drei"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { NOSE_X, TAIL_X } from "./fishKit"
import { pickFishGlb } from "./reefAssets"

/**
 * Loader for real fish models (FISH_GLB_MANIFEST in reefAssets.js).
 *
 * A GLB is turned into the same thing the procedural fish is: one static
 * BufferGeometry, nose along +X, running from NOSE_X to TAIL_X. That is all
 * fishKit's addSwimBend needs to make it swim, so a model keeps the shader
 * undulation and instancing, and needs no rig or animation clips.
 *
 *   <WithFishModel slot="guide">{(model) => <GuideFish model={model} />}</WithFishModel>
 *
 * `model` is null while there is no entry, while the file streams in, or if
 * it fails to load, so the components always have the procedural fish to
 * fall back to. Otherwise: { geometry, map, color, hasColors }.
 */
export function WithFishModel({ slot, children }) {
  const entry = pickFishGlb(slot)
  const fallback = children(null)
  if (!entry) return fallback
  return (
    <FishGlbBoundary url={entry.url} fallback={fallback}>
      <Suspense fallback={fallback}>
        <LoadedFish entry={entry}>{children}</LoadedFish>
      </Suspense>
    </FishGlbBoundary>
  )
}

class FishGlbBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.warn(`[fish] GLB failed to load (${this.props.url}); using the procedural fish instead.`, error)
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function LoadedFish({ entry, children }) {
  const { scene } = useGLTF(entry.url)
  const model = useMemo(() => normaliseFish(scene, entry), [scene, entry])
  // The geometry is ours (merged copy); the texture belongs to useGLTF's cache.
  useEffect(() => () => model.geometry.dispose(), [model])
  return children(model)
}

// Turns forward axis `forward` into +X (rotation about Y; models are expected to be Y-up).
const FORWARD_TO_X = { "+x": 0, "-x": Math.PI, "+z": Math.PI / 2, "-z": -Math.PI / 2 }

export function normaliseFish(scene, entry = {}) {
  scene.updateWorldMatrix(true, true)
  const parts = []
  let map = null
  let color = null
  scene.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld)
    // Keep only what every part can share, so the merge can't fail on a
    // mismatched attribute (tangents, extra UV sets, skin weights ...).
    for (const name of Object.keys(g.attributes)) {
      if (!["position", "normal", "uv", "color"].includes(name)) g.deleteAttribute(name)
    }
    parts.push(g.index ? g.toNonIndexed() : g)
    const m = Array.isArray(o.material) ? o.material[0] : o.material
    if (!map && m?.map) map = m.map
    if (!color && m?.color) color = m.color.clone()
  })
  if (parts.length === 0) throw new Error("no meshes in GLB")

  // A part without normals/uv/colour drops that attribute from all parts.
  const shared = ["position", "normal", "uv", "color"].filter((n) => parts.every((g) => g.attributes[n]))
  for (const g of parts) for (const n of Object.keys(g.attributes)) if (!shared.includes(n)) g.deleteAttribute(n)
  const geometry = mergeGeometries(parts)
  parts.forEach((g) => g.dispose())
  if (!geometry.attributes.normal) geometry.computeVertexNormals()

  const turn = FORWARD_TO_X[entry.forward ?? "+x"]
  if (turn === undefined) throw new Error(`forward must be one of ${Object.keys(FORWARD_TO_X).join(", ")}`)
  if (turn) geometry.rotateY(turn)

  // Nose at NOSE_X, tail fin tip at TAIL_X, centred on the body axis.
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  const k = (NOSE_X - TAIL_X) / Math.max(box.max.x - box.min.x, 1e-6)
  geometry.translate(-box.max.x, -(box.min.y + box.max.y) / 2, -(box.min.z + box.max.z) / 2)
  geometry.scale(k, k, k)
  geometry.translate(NOSE_X, 0, 0)
  geometry.computeBoundingSphere()

  return { geometry, map, color, hasColors: shared.includes("color") }
}

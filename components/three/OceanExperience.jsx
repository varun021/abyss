"use client"

import { Suspense, useEffect, useState } from "react"
import * as THREE from "three"
import { Canvas } from "@react-three/fiber"
import { AdaptiveDpr, Preload } from "@react-three/drei"
import ReefScene from "./ReefScene"

export default function OceanExperience({ scrollProgressRef }) {
  const [contextLost, setContextLost] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)")
    const syncViewport = () => setIsMobile(mq.matches)
    syncViewport()
    mq.addEventListener("change", syncViewport)
    return () => mq.removeEventListener("change", syncViewport)
  }, [])

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-ocean-black"
      aria-hidden="true"
    >
      <Canvas
        shadows={isMobile ? false : "percentage"}
        dpr={isMobile ? [1, 1.25] : [1, 1.5]}
        camera={{
          position: [-0.15, 4.4, 11.4],
          fov: isMobile ? 48 : 44,
          near: 0.15,
          far: 45,
        }}
        gl={{
          antialias: !isMobile,
          alpha: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 0.98,
        }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement
          const handleLost = (e) => {
            e.preventDefault()
            setContextLost(true)
          }
          const handleRestored = () => {
            setContextLost(false)
          }
          canvas.addEventListener("webglcontextlost", handleLost, false)
          canvas.addEventListener("webglcontextrestored", handleRestored, false)
        }}
      >
        <Suspense fallback={null}>
          {!contextLost && (
            <ReefScene
              scrollProgressRef={scrollProgressRef}
              isMobile={isMobile}
            />
          )}
          <AdaptiveDpr pixelated />
          <Preload all />
        </Suspense>
      </Canvas>
    </div>
  )
}
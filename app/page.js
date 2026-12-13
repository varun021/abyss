"use client"

import { useEffect, useRef } from "react"
import Header from "@/components/layout/Header"
import Hero from "@/components/sections/Hero"
import Reef from "@/components/sections/Reef"
import Midwater from "@/components/sections/Midwater"
import Archive from "@/components/sections/Archive"
import OceanExperienceLoader from "@/components/three/OceanExperienceLoader"

export default function Home() {
  const journeyRef = useRef(null)
  const scrollProgressRef = useRef(0)

  useEffect(() => {
    let rafId = null

    const measureProgress = () => {
      rafId = null
      const el = journeyRef.current
      if (!el) return

      const rect = el.getBoundingClientRect()
      const viewHeight = window.innerHeight || 1
      const scrollable = Math.max(1, rect.height - viewHeight)
      const progress = Math.min(1, Math.max(0, -rect.top / scrollable))
      scrollProgressRef.current = progress
    }

    const onScrollOrResize = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(measureProgress)
      }
    }

    measureProgress()
    window.addEventListener("scroll", onScrollOrResize, { passive: true })
    window.addEventListener("resize", onScrollOrResize, { passive: true })

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      window.removeEventListener("scroll", onScrollOrResize)
      window.removeEventListener("resize", onScrollOrResize)
    }
  }, [])

  return (
    <main className="relative bg-ocean-black text-ocean-white">
      <OceanExperienceLoader scrollProgressRef={scrollProgressRef} />
      <Header />

      <div ref={journeyRef} className="relative z-10">
        <Hero />
        <Reef />
        <Midwater />
        <Archive />
      </div>
    </main>
  )
}
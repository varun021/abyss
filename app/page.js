"use client"

import { useRef } from "react"
import Header from "@/components/layout/Header"
import DepthGauge from "@/components/layout/DepthGauge"
import Hero from "@/components/sections/Hero"
import Begin from "@/components/sections/Begin"
import Reef from "@/components/sections/Reef"
import Midwater from "@/components/sections/Midwater"
import Encounter from "@/components/sections/Encounter"
import IntoTheDeep from "@/components/sections/IntoTheDeep"
import Archive from "@/components/sections/Archive"
import FinalDescent from "@/components/sections/FinalDescent"
import OceanExperienceLoader from "@/components/three/OceanExperienceLoader"
import SmoothScroll from "@/components/journey/SmoothScroll"
import JourneyDriver from "@/components/journey/JourneyDriver"

export default function Home() {
  const journeyRef = useRef(null)

  return (
    <main className="relative bg-ocean-black text-ocean-white">
      <SmoothScroll />
      <OceanExperienceLoader />
      <Header />
      <DepthGauge />

      <div ref={journeyRef} className="relative z-10">
        {/* Order = journey section index (journey.js, sceneRig.js). */}
        <Hero />
        <Begin />
        <Reef />
        <Midwater />
        <Encounter />
        <IntoTheDeep />
        <Archive />
        <FinalDescent />
      </div>
      {/* After the sections, so its ScrollTrigger refreshes after their pins. */}
      <JourneyDriver containerRef={journeyRef} />
    </main>
  )
}

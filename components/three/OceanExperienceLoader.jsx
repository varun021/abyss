"use client"

import dynamic from "next/dynamic"

const OceanExperience = dynamic(() => import("./OceanExperience"), {
  ssr: false,
  loading: () => null,
})

export default function OceanExperienceLoader({ scrollProgressRef }) {
  return <OceanExperience scrollProgressRef={scrollProgressRef} />
}
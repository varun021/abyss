"use client"

import { useRef } from "react"
import { gsap, useGSAP } from "@/components/journey/gsap"
import { MOTION, riseLines, wordsIn } from "@/components/journey/reveals"

/** 02 / Coral ecosystem. The camera cranes down onto the reef (3D). */
export default function Reef() {
  const sectionRef = useRef(null)
  const titleRef = useRef(null)
  const bodyRef = useRef(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION, () => {
        riseLines(titleRef.current, { trigger: sectionRef.current, start: "top 55%" })
        wordsIn(bodyRef.current, { trigger: sectionRef.current, start: "top 45%", delay: 0.35 })
      })
    },
    { scope: sectionRef }
  )

  return (
    <section
      id="coral"
      ref={sectionRef}
      className="relative z-10 flex min-h-svh flex-col overflow-hidden bg-transparent text-ocean-white"
    >
      <div aria-hidden="true" className="reef-veil pointer-events-none absolute inset-x-0 top-0" />

      <div className="relative z-10 flex min-h-svh flex-col px-[8%] pb-24 pt-28 max-md:px-[7%] max-md:pb-20 max-md:pt-24">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
          02 / Coral ecosystem · 5–30 m
        </div>

        <div className="mt-[clamp(4rem,10svh,8rem)] max-w-[580px] max-md:mt-[5svh]">
          <h2
            ref={titleRef}
            className="font-display text-[clamp(62px,8.8vw,116px)] font-normal leading-[0.86] tracking-[-0.055em]"
          >
            Beneath
            <br />
            <span className="italic text-ocean-white/65">the waterline.</span>
          </h2>

          <p ref={bodyRef} className="mt-7 max-w-[340px] font-sans text-sm leading-[1.85] text-ocean-white/75">
            Calcified coral, sand ripples and filtered daylight. Seagrass leans
            with the current while small reef fish circle the coral heads.
          </p>
        </div>
      </div>
    </section>
  )
}

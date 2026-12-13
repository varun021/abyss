"use client"

import { useRef } from "react"
import { gsap, useGSAP } from "@/components/journey/gsap"
import { MOTION, flickerChars, wordsIn } from "@/components/journey/reveals"

/** 06 / The abyss. Jellyfish, plankton and an anglerfish's lure (3D). */
export default function Archive() {
  const sectionRef = useRef(null)
  const titleRef = useRef(null)
  const bodyRef = useRef(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION, () => {
        flickerChars(titleRef.current, { trigger: sectionRef.current, start: "top 45%" })
        wordsIn(bodyRef.current, { trigger: sectionRef.current, start: "top 30%", delay: 0.6 })
      })
    },
    { scope: sectionRef }
  )

  return (
    <section
      id="abyss"
      ref={sectionRef}
      className="relative z-10 flex min-h-svh flex-col overflow-hidden bg-transparent text-ocean-white"
    >
      <div className="relative z-10 flex min-h-svh flex-col px-[8%] pb-20 pt-28 max-md:px-[7%] max-md:pb-16 max-md:pt-24">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
          06 / The abyss · 1000–4000 m
        </div>

        <div className="mt-[clamp(4rem,12svh,9rem)] max-w-[640px] max-md:mt-[6svh]">
          <h2
            ref={titleRef}
            className="font-display text-[clamp(56px,7.8vw,104px)] font-normal leading-[0.88] tracking-[-0.05em]"
          >
            Light, made
            <br />
            <span className="italic text-ocean-white/65">by the living.</span>
          </h2>

          <p ref={bodyRef} className="mt-7 max-w-[380px] font-sans text-sm leading-[1.85] text-ocean-white/75">
            Most animals down here make their own light: to hunt, to hide, and
            to find each other in the dark.
          </p>
        </div>
      </div>
    </section>
  )
}

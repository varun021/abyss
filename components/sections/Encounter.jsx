"use client"

import { useRef } from "react"
import { gsap, useGSAP } from "@/components/journey/gsap"
import { MOTION } from "@/components/journey/reveals"

const NOTES = [
  { k: "Wingspan", v: "Up to seven metres, tip to tip." },
  { k: "Diet", v: "Zooplankton, filtered from the water as it glides." },
  { k: "Range", v: "Open ocean, with visits to reef cleaning stations." },
]

/**
 * 04 / Encounter. Pinned: a giant manta glides over the guide fish (3D)
 * while its name and field notes travel past along the bottom of the frame.
 */
export default function Encounter() {
  const sectionRef = useRef(null)
  const trackRef = useRef(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION, () => {
        const track = trackRef.current
        gsap.fromTo(
          track,
          { x: () => window.innerWidth * 0.1 },
          {
            x: () => -(track.scrollWidth - window.innerWidth * 0.9),
            ease: "none",
            scrollTrigger: {
              trigger: sectionRef.current,
              start: "top top",
              end: "+=200%",
              pin: true,
              scrub: 1,
              invalidateOnRefresh: true,
            },
          }
        )
      })
    },
    { scope: sectionRef }
  )

  return (
    <section
      id="encounter"
      ref={sectionRef}
      className="relative z-10 h-svh overflow-hidden text-ocean-white motion-reduce:h-auto motion-reduce:min-h-svh motion-reduce:py-28"
    >
      <div className="absolute left-[8%] top-28 font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted max-md:left-[7%] max-md:top-24 motion-reduce:static motion-reduce:px-[8%]">
        04 / Encounter · 150 m
      </div>

      <div
        ref={trackRef}
        className="absolute bottom-[11svh] left-0 flex items-end gap-[10vw] whitespace-nowrap will-change-transform motion-reduce:static motion-reduce:mt-16 motion-reduce:flex-col motion-reduce:items-start motion-reduce:gap-10 motion-reduce:whitespace-normal motion-reduce:px-[8%]"
      >
        <h2 className="font-display text-[clamp(72px,11vw,180px)] font-normal italic leading-[0.9] tracking-[-0.05em] text-ocean-white/85">
          Mobula birostris
        </h2>
        {NOTES.map((n) => (
          <div key={n.k} className="w-[260px] shrink-0 whitespace-normal border-l border-ocean-white/15 pb-3 pl-5">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">{n.k}</div>
            <p className="mt-3 font-sans text-sm leading-[1.8] text-ocean-white/75">{n.v}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

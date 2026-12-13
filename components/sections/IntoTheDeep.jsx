"use client"

import { useRef } from "react"
import { gsap, SplitText, useGSAP } from "@/components/journey/gsap"
import { MOTION } from "@/components/journey/reveals"

/**
 * 05 / Into the deep. Pinned: the depth figures drift right, against the
 * scroll, while the sentence is "read" word by word as the light dies.
 */
export default function IntoTheDeep() {
  const sectionRef = useRef(null)
  const rowRef = useRef(null)
  const textRef = useRef(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION, () => {
        const row = rowRef.current
        const split = SplitText.create(textRef.current, { type: "words" })
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top top",
            end: "+=150%",
            pin: true,
            scrub: 1,
            invalidateOnRefresh: true,
          },
        })
        tl.fromTo(
          row,
          { x: () => -(row.scrollWidth - window.innerWidth * 0.9) },
          { x: () => window.innerWidth * 0.08, duration: 1 },
          0
        ).fromTo(split.words, { opacity: 0.14 }, { opacity: 1, duration: 0.06, stagger: 0.03 }, 0.05)
        return () => split.revert()
      })
    },
    { scope: sectionRef }
  )

  return (
    <section
      id="deep"
      ref={sectionRef}
      className="relative z-10 h-svh overflow-hidden text-ocean-white motion-reduce:h-auto motion-reduce:min-h-svh motion-reduce:py-28"
    >
      <div className="absolute left-[8%] top-28 font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted max-md:left-[7%] max-md:top-24 motion-reduce:static motion-reduce:px-[8%]">
        05 / Into the deep · 200–1000 m
      </div>

      <p
        ref={textRef}
        className="absolute left-[8%] top-[24svh] max-w-[460px] font-sans text-[clamp(18px,1.7vw,26px)] leading-[1.45] text-ocean-white max-md:left-[7%] max-md:right-[7%] motion-reduce:static motion-reduce:mt-10 motion-reduce:mx-[8%]"
      >
        Sunlight runs out around two hundred metres. Below a thousand there is
        none at all, only the light that animals make.
      </p>

      <div
        ref={rowRef}
        aria-hidden="true"
        className="absolute bottom-[9svh] left-0 flex gap-[8vw] whitespace-nowrap font-display text-[clamp(96px,17vw,280px)] leading-none tracking-[-0.06em] text-ocean-white/[0.13] will-change-transform motion-reduce:hidden"
      >
        <span>200 m</span>
        <span>500 m</span>
        <span>1000 m</span>
      </div>
    </section>
  )
}

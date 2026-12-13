"use client"

import { useRef } from "react"
import { gsap, SplitText, useGSAP } from "@/components/journey/gsap"
import { MOTION } from "@/components/journey/reveals"

/**
 * 01 / The journey begins. Pinned: while the guide fish swims in (3D, see
 * sceneRig), one long line of type travels right-to-left and its letters
 * surface one by one.
 */
export default function Begin() {
  const sectionRef = useRef(null)
  const lineRef = useRef(null)
  const captionRef = useRef(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION, () => {
        const line = lineRef.current
        const split = SplitText.create(line, { type: "chars,words", mask: "chars" })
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
          line,
          { x: () => window.innerWidth * 0.45 },
          { x: () => -(line.scrollWidth - window.innerWidth * 0.92), duration: 1 },
          0
        )
          .from(split.chars, { yPercent: 115, duration: 0.18, stagger: 0.022, ease: "power3.out" }, 0.02)
          .from(captionRef.current, { opacity: 0, y: 16, duration: 0.15, ease: "power2.out" }, 0.08)
          .to(captionRef.current, { opacity: 0, duration: 0.12 }, 0.86)
        return () => split.revert()
      })
    },
    { scope: sectionRef }
  )

  return (
    <section
      id="begin"
      ref={sectionRef}
      className="relative z-10 h-svh overflow-hidden text-ocean-white motion-reduce:h-auto motion-reduce:min-h-svh motion-reduce:py-28"
    >
      <div className="absolute left-[8%] top-28 font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted max-md:left-[7%] max-md:top-24 motion-reduce:static motion-reduce:px-[8%]">
        01 / The journey begins · 5 m
      </div>

      <p
        ref={captionRef}
        className="absolute right-[8%] top-28 max-w-[300px] text-right font-sans text-sm leading-[1.85] text-ocean-white/80 max-md:left-[7%] max-md:right-auto max-md:top-36 max-md:text-left motion-reduce:static motion-reduce:mt-8 motion-reduce:mx-[8%] motion-reduce:text-left"
      >
        A young jack, twelve centimetres long. It has never been below the light.
      </p>

      <h2
        ref={lineRef}
        className="absolute bottom-[13svh] left-0 whitespace-nowrap font-display text-[clamp(84px,15vw,240px)] font-normal leading-[0.9] tracking-[-0.055em] will-change-transform motion-reduce:static motion-reduce:mt-16 motion-reduce:whitespace-normal motion-reduce:px-[8%] motion-reduce:text-[clamp(56px,9vw,120px)]"
      >
        Follow one fish <span className="italic text-ocean-white/65">down.</span>
      </h2>
    </section>
  )
}

"use client"

import { useRef } from "react"
import { ArrowUp } from "lucide-react"
import { useLenis } from "lenis/react"
import { gsap, SplitText, useGSAP } from "@/components/journey/gsap"
import { MOTION } from "@/components/journey/reveals"

/**
 * 07 / Final descent. Two screens tall with a sticky frame, so the scene can
 * finish (the guide sinks away, its glow the last light) while the closing
 * line is read. "Return to the surface" scrolls back up in one long ascent,
 * replaying the whole journey in reverse.
 */
export default function FinalDescent() {
  const sectionRef = useRef(null)
  const lineRef = useRef(null)
  const lenis = useLenis()

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION, () => {
        const split = SplitText.create(lineRef.current, { type: "words" })
        gsap.fromTo(
          split.words,
          { opacity: 0, filter: "blur(6px)" },
          {
            opacity: 1,
            filter: "blur(0px)",
            stagger: 0.12,
            ease: "none",
            scrollTrigger: { trigger: sectionRef.current, start: "top 35%", end: "top -45%", scrub: 1 },
          }
        )
        gsap.from("[data-final-fade]", {
          opacity: 0,
          y: 10,
          stagger: 0.1,
          scrollTrigger: { trigger: sectionRef.current, start: "top -45%", end: "top -75%", scrub: 1 },
        })
        return () => split.revert()
      })
    },
    { scope: sectionRef }
  )

  const ascend = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (lenis) lenis.scrollTo(0, { duration: reduced ? 0 : 7, immediate: reduced, easing: (t) => 1 - Math.pow(1 - t, 3) })
    else window.scrollTo(0, 0)
  }

  return (
    <section id="final" ref={sectionRef} className="relative z-10 h-[200svh] text-ocean-white">
      <div className="sticky top-0 flex h-svh flex-col items-center justify-center px-[8%] text-center max-md:px-[7%]">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
          07 / Final descent · 4000 m
        </div>
        <p
          ref={lineRef}
          className="mt-8 max-w-[15ch] font-display text-[clamp(48px,7vw,112px)] font-normal leading-[0.95] tracking-[-0.045em]"
        >
          The fish goes on. <span className="italic text-ocean-white/60">We turn back.</span>
        </p>
        <button
          type="button"
          onClick={ascend}
          data-final-fade
          className="group mt-14 inline-flex items-center gap-3 border-b border-ocean-white/35 pb-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ocean-white/85 transition-colors hover:border-ocean-white hover:text-ocean-white"
        >
          Return to the surface
          <ArrowUp size={14} className="transition-transform duration-300 group-hover:-translate-y-0.5" />
        </button>
        <div data-final-fade className="absolute bottom-6 font-mono text-[9px] uppercase tracking-[0.16em] text-ocean-muted">
          ABYSS · Field notes from the ocean
        </div>
      </div>
    </section>
  )
}

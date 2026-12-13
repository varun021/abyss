"use client"

import { useEffect, useRef } from "react"
import { ArrowDown } from "lucide-react"
import { gsap, useGSAP } from "@/components/journey/gsap"
import { MOTION, riseLines } from "@/components/journey/reveals"

export default function Hero() {
  const videoRef = useRef(null)
  const sectionRef = useRef(null)
  const titleRef = useRef(null)

  // On load: the title rises out of the water line by line, then the rest.
  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      mm.add(MOTION, () => {
        riseLines(titleRef.current, { scroll: false, delay: 0.25, stagger: 0.16 })
        gsap.from("[data-hero-fade]", { opacity: 0, y: 12, duration: 1.2, delay: 0.9, stagger: 0.12, ease: "power3.out" })
      })
    },
    { scope: sectionRef }
  )

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (prefersReduced && videoRef.current) {
      videoRef.current.pause()
    }
  }, [])

  return (
    <section
      id="surface"
      ref={sectionRef}
      className="relative z-10 isolate flex min-h-svh flex-col overflow-visible bg-ocean-black text-ocean-white"
    >
      {/*
        Backdrop = black + video + tint, extended below the section and masked
        (see .hero-backdrop in globals.css) so it dissolves into the canvas.
        Every tint lives INSIDE this masked layer, so nothing stops at the
        section edge and there is no step between Hero and Reef.
      */}
      <div
        aria-hidden="true"
        className="hero-backdrop pointer-events-none absolute inset-x-0 top-0 -z-20 h-[calc(100%+var(--hero-tail))] bg-ocean-black"
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 size-full object-cover opacity-85"
        >
          <source src="/videos/ocean-hero.mp4" type="video/mp4" />
        </video>

        <div className="absolute inset-0 bg-ocean-black/25" />
        <div className="absolute inset-0 bg-gradient-to-r from-ocean-black/75 via-ocean-black/25 to-transparent" />
        <div className="absolute inset-x-0 top-0 h-[45svh] bg-gradient-to-b from-ocean-black/35 to-transparent" />
        <div className="hero-depth-tint absolute inset-x-0 bottom-0" />
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-center px-[8%] pb-24 pt-32 max-md:px-[7%] max-md:pb-28 max-md:pt-28">
        <p data-hero-fade className="mb-10 font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
          00 / Surface · 0–5 m
        </p>

        <div className="max-w-[1080px]">
          <h1 ref={titleRef} className="font-display text-[clamp(72px,11.2vw,160px)] font-normal leading-[1.02] tracking-[-0.06em] [&_div]:pb-[0.08em]">
            Life below
            <br />
            <span className="ml-[7vw] italic text-ocean-white/70">
              the surface.
            </span>
          </h1>
        </div>

        <div className="mt-14 flex max-w-[860px] items-end justify-between gap-10 max-md:mt-10 max-md:flex-col max-md:items-start max-md:gap-7">
          <p data-hero-fade className="max-w-[340px] font-sans text-sm leading-[1.85] text-ocean-white/80">
            One fish, followed from the sunlit surface to the floor of the
            abyss. Scroll to dive.
          </p>

          <a
            data-hero-fade
            href="#begin"
            className="group inline-flex items-center gap-4 border-b border-ocean-white/35 pb-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ocean-white/90 transition-colors hover:border-ocean-white"
          >
            <span>Begin the descent</span>
            <span className="transition-transform duration-300 group-hover:translate-y-0.5">
              <ArrowDown size={15} />
            </span>
          </a>
        </div>
      </div>
    </section>
  )
}
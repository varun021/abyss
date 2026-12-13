"use client"

import { useEffect, useRef } from "react"
import { ArrowUpRight } from "lucide-react"

export default function Hero() {
  const videoRef = useRef(null)

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (prefersReduced && videoRef.current) {
      videoRef.current.pause()
    }
  }, [])

  return (
    <section
      id="home"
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
        <p className="mb-10 font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
          Surface to shelf — 05–30 m
        </p>

        <div className="max-w-[1080px]">
          <h1 className="font-display text-[clamp(72px,11.2vw,160px)] font-normal leading-[0.78] tracking-[-0.06em]">
            Life below
            <br />
            <span className="ml-[7vw] italic text-ocean-white/70">
              the surface.
            </span>
          </h1>
        </div>

        <div className="mt-14 flex max-w-[860px] items-end justify-between gap-10 max-md:mt-10 max-md:flex-col max-md:items-start max-md:gap-7">
          <p className="max-w-[340px] font-sans text-sm leading-[1.85] text-ocean-white/80">
            Notes from coastal waters, coral shelves and the organisms that
            depend on steady currents and clean light.
          </p>

          <a
            href="#discover"
            className="group inline-flex items-center gap-4 border-b border-ocean-white/35 pb-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ocean-white/90 transition-colors hover:border-ocean-white"
          >
            <span>Shallow reef</span>
            <span className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
              <ArrowUpRight size={15} />
            </span>
          </a>
        </div>
      </div>
    </section>
  )
}
"use client"

import { useEffect, useRef, useState } from "react"

const OBSERVATIONS = [
  {
    code: "LOG 02.A",
    depth: "35–60 M",
    title: "Current shear & drift",
    summary:
      "Nutrient-rich water rises along the reef drop-off, carrying suspended organic matter and keeping small drifters in steady circulation.",
    notes: "Thermocline shift · Mild cross-swell",
  },
  {
    code: "LOG 02.B",
    depth: "60–95 M",
    title: "Midwater schooling",
    summary:
      "Tight silvered schools hold position in open water, angling together when light shifts or larger predators pass below the shelf.",
    notes: "Low visibility · Blue-green attenuation",
  },
  {
    code: "LOG 02.C",
    depth: "95–120 M",
    title: "Deeper shelf edge",
    summary:
      "Daylight fades to deep slate blue; movement slows and sparse fauna cluster near rocky ledges where currents remain predictable.",
    notes: "Cooler column · Minimal surface light",
  },
]

export default function MarineLife() {
  const sectionRef = useRef(null)
  const [depthMeters, setDepthMeters] = useState(30)
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches

    const updateScrollDepth = () => {
      const el = sectionRef.current
      if (!el) return

      const rect = el.getBoundingClientRect()
      const viewHeight = window.innerHeight || 1
      const totalTravel = rect.height + viewHeight
      const progress = Math.min(1, Math.max(0, (viewHeight - rect.top) / totalTravel))

      const currentDepth = Math.round(30 + progress * 90)
      setDepthMeters(prefersReduced ? 75 : currentDepth)

      const nextIdx = Math.min(
        OBSERVATIONS.length - 1,
        Math.floor(progress * OBSERVATIONS.length)
      )
      setActiveIndex(nextIdx)
    }

    updateScrollDepth()
    window.addEventListener("scroll", updateScrollDepth, { passive: true })
    window.addEventListener("resize", updateScrollDepth)

    return () => {
      window.removeEventListener("scroll", updateScrollDepth)
      window.removeEventListener("resize", updateScrollDepth)
    }
  }, [])

  const currentObs = OBSERVATIONS[activeIndex] || OBSERVATIONS[0]

  return (
    <section
      ref={sectionRef}
      id="marine-life"
      className="relative min-h-svh border-t border-ocean-white/10 bg-ocean-black px-[8%] py-28 text-ocean-white max-md:px-[7%] max-md:py-20"
    >
      {/* Top index + live scroll depth readout */}
      <div className="flex items-center justify-between border-b border-ocean-white/12 pb-5 font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
        <span>02 / Midwater &amp; current</span>
        <span className="tabular-nums text-ocean-white/80">
          Depth — {String(depthMeters).padStart(3, "0")} m
        </span>
      </div>

      {/* Main editorial layout */}
      <div className="mt-16 grid grid-cols-12 gap-12 max-lg:mt-12 max-lg:grid-cols-1 max-lg:gap-10">
        {/* Left column: Headline + active field note */}
        <div className="col-span-5 flex flex-col justify-between max-lg:col-span-1">
          <div>
            <h2 className="font-display text-[clamp(52px,7.2vw,104px)] font-normal leading-[0.88] tracking-[-0.05em]">
              Life in
              <br />
              <span className="italic text-ocean-white/65">the current.</span>
            </h2>

            <p className="mt-7 max-w-[350px] font-sans text-sm leading-[1.85] text-ocean-white/75">
              Away from fixed coral heads, life is shaped by movement—water
              mass, light falloff and open-column currents.
            </p>
          </div>

          <div className="mt-12 border-t border-ocean-white/12 pt-5 max-lg:mt-8">
            <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.16em] text-ocean-muted">
              <span>{currentObs.code}</span>
              <span>{currentObs.depth}</span>
            </div>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ocean-white/65">
              {currentObs.notes}
            </p>
          </div>
        </div>

        {/* Right column: Structured transect entries */}
        <div className="col-span-7 flex flex-col justify-center max-lg:col-span-1">
          <div className="divide-y divide-ocean-white/12 border-y border-ocean-white/12">
            {OBSERVATIONS.map((item, idx) => {
              const isCurrent = idx === activeIndex

              return (
                <article
                  key={item.code}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`py-8 transition-colors duration-300 max-md:py-6 ${
                    isCurrent ? "text-ocean-white" : "text-ocean-white/65"
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-4">
                    <div className="flex items-baseline gap-4">
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ocean-muted">
                        {item.code}
                      </span>
                      <h3 className="font-display text-[clamp(28px,3.4vw,42px)] font-normal leading-none tracking-[-0.03em]">
                        {item.title}
                      </h3>
                    </div>

                    <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-ocean-muted">
                      {item.depth}
                    </span>
                  </div>

                  <p className="mt-4 max-w-[520px] font-sans text-sm leading-[1.8] text-ocean-white/75">
                    {item.summary}
                  </p>
                </article>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
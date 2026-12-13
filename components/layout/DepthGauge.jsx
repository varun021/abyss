"use client"

import { useEffect, useRef } from "react"
import { journey, depthAt, DEPTH_STOPS } from "@/components/journey/journey"

const SCALE_PX = 216

const format = (m) => String(Math.round(m)).padStart(4, "0")

/**
 * Live depth readout. Writes to the DOM from its own rAF loop (no React
 * re-render on scroll); the number eases toward the target so it rolls like
 * an instrument. Desktop: vertical scale on the right edge. Mobile: readout only.
 */
export default function DepthGauge() {
  const valueRef = useRef(null)
  const markerRef = useRef(null)

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    let shown = depthAt(journey.c)
    let last = ""
    let prev = performance.now()
    let rafId

    const tick = (now) => {
      const dt = Math.min(0.1, (now - prev) / 1000)
      prev = now
      const target = depthAt(journey.c)
      shown = reduced.matches ? target : shown + (target - shown) * (1 - Math.exp(-6 * dt))

      const text = format(shown)
      if (text !== last && valueRef.current) {
        valueRef.current.textContent = text
        last = text
      }
      if (markerRef.current) {
        markerRef.current.style.transform = `translateY(${(Math.min(journey.c, DEPTH_STOPS.length - 1) / (DEPTH_STOPS.length - 1)) * SCALE_PX}px)`
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [])

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed right-7 top-1/2 z-50 -translate-y-1/2 font-mono text-ocean-white max-md:bottom-5 max-md:right-[7%] max-md:top-auto max-md:translate-y-0"
    >
      <div className="text-right text-[9px] uppercase tracking-[0.18em] text-ocean-muted">
        Depth
      </div>
      <div className="mt-1 text-right text-[13px] tabular-nums tracking-[0.08em] text-ocean-white/85">
        <span ref={valueRef}>{format(0)}</span>
        <span className="ml-1 text-ocean-muted">m</span>
      </div>

      {/* Scale: one tick per section, marker follows page progress. */}
      <div className="relative ml-auto mt-4 h-[216px] w-12 max-md:hidden">
        <div className="absolute inset-y-0 right-0 w-px bg-ocean-white/15" />
        {DEPTH_STOPS.map((d, i) => (
          <div
            key={d}
            className="absolute right-0 flex -translate-y-1/2 items-center gap-2"
            style={{ top: `${(i / (DEPTH_STOPS.length - 1)) * 100}%` }}
          >
            <span className="text-[8px] tracking-[0.12em] text-ocean-muted">{d}</span>
            <span className="h-px w-2 bg-ocean-white/30" />
          </div>
        ))}
        <div
          ref={markerRef}
          className="absolute -right-[3px] top-0 -mt-[3px] size-[7px] rounded-full border border-ocean-white/80 bg-ocean-black"
        />
      </div>
    </div>
  )
}

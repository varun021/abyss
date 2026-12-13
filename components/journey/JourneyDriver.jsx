"use client"

import { useEffect } from "react"
import { ScrollTrigger } from "./gsap"
import { journey } from "./journey"

/**
 * Keeps journey.c in step with the scroll position. Section boundaries are
 * measured from the DOM on every ScrollTrigger refresh, so pin spacers are
 * included and pinned sections simply take longer to scroll through.
 * Mount after every section's own ScrollTriggers (it refreshes last).
 */
export default function JourneyDriver({ containerRef }) {
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let bounds = []

    const measure = () => {
      const sections = Array.from(container.querySelectorAll(":scope > section, :scope > .pin-spacer > section"))
      bounds = sections.map((s) => {
        const box = s.parentElement.classList.contains("pin-spacer") ? s.parentElement : s
        const r = box.getBoundingClientRect()
        return { top: r.top + window.scrollY, height: r.height }
      })
    }

    const update = () => {
      if (!bounds.length) return
      const y = window.scrollY
      const vh = window.innerHeight
      const n = bounds.length
      let i = 0
      while (i < n - 1 && y >= bounds[i + 1].top) i++
      const b = bounds[i]
      const span = i === n - 1 ? Math.max(1, b.height - vh) : Math.max(1, b.height)
      journey.c = i + Math.min(1, Math.max(0, (y - b.top) / span))
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    const syncReduced = () => (journey.reduced = reduced.matches)
    syncReduced()
    reduced.addEventListener("change", syncReduced)

    const st = ScrollTrigger.create({
      trigger: container,
      start: "top top",
      end: "bottom bottom",
      onUpdate: update,
      onRefresh: () => {
        measure()
        update()
      },
    })
    measure()
    update()

    return () => {
      st.kill()
      reduced.removeEventListener("change", syncReduced)
    }
  }, [containerRef])

  return null
}

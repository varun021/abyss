"use client"

import { useEffect, useRef } from "react"
import { ReactLenis, useLenis } from "lenis/react"
import { gsap, ScrollTrigger } from "./gsap"

/**
 * Lenis smooth scrolling, driven by GSAP's ticker and feeding ScrollTrigger,
 * per the Lenis docs. Lenis itself honours prefers-reduced-motion.
 */
export default function SmoothScroll() {
  const lenisRef = useRef(null)

  // The Lenis instance appears after mount, so it is looked up every tick.
  useEffect(() => {
    const update = (time) => lenisRef.current?.lenis?.raf(time * 1000)
    gsap.ticker.add(update)
    gsap.ticker.lagSmoothing(0)
    return () => gsap.ticker.remove(update)
  }, [])

  useLenis(ScrollTrigger.update)

  return <ReactLenis root ref={lenisRef} options={{ autoRaf: false, anchors: true }} />
}

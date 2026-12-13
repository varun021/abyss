"use client"

import { gsap, SplitText } from "./gsap"

/**
 * Reusable text reveals. Each returns the SplitText instance; created inside
 * a useGSAP scope they are reverted (and their ScrollTriggers killed) on
 * unmount. Animations are built in onSplit and returned, so autoSplit can
 * re-split after fonts load or the width changes and keep everything in sync.
 * Call them only inside gsap.matchMedia(MOTION): reduced motion = static text.
 */
export const MOTION = "(prefers-reduced-motion: no-preference)"

/** Lines rise from behind a mask, once, when the trigger enters. */
export function riseLines(el, { trigger = el, start = "top 78%", stagger = 0.12, delay = 0, scroll = true } = {}) {
  return SplitText.create(el, {
    type: "lines",
    mask: "lines",
    autoSplit: true,
    onSplit: (self) =>
      gsap.from(self.lines, {
        yPercent: 115,
        duration: 1.3,
        ease: "expo.out",
        stagger,
        delay,
        scrollTrigger: scroll ? { trigger, start, once: true } : undefined,
      }),
  })
}

/** Lines slide in from the right inside their masks, scrubbed to scroll. */
export function slideLinesFromRight(el, { trigger = el, start = "top 88%", end = "top 35%" } = {}) {
  return SplitText.create(el, {
    type: "lines",
    mask: "lines",
    autoSplit: true,
    onSplit: (self) =>
      gsap.from(self.lines, {
        xPercent: 105,
        ease: "power2.out",
        stagger: 0.15,
        scrollTrigger: { trigger, start, end, scrub: 1 },
      }),
  })
}

/** Words lift and fade in one after another, once. */
export function wordsIn(el, { trigger = el, start = "top 82%", delay = 0.15 } = {}) {
  return SplitText.create(el, {
    type: "words",
    autoSplit: true,
    onSplit: (self) =>
      gsap.from(self.words, {
        y: 14,
        opacity: 0,
        duration: 0.9,
        ease: "power3.out",
        stagger: 0.025,
        delay,
        scrollTrigger: { trigger, start, once: true },
      }),
  })
}

/** Characters switch on at random with a flicker, like bioluminescence. */
export function flickerChars(el, { trigger = el, start = "top 72%" } = {}) {
  return SplitText.create(el, {
    type: "chars",
    autoSplit: true,
    onSplit: (self) =>
      gsap.from(self.chars, {
        keyframes: { opacity: [0, 0.9, 0.15, 1], ease: "none" },
        duration: 1.1,
        stagger: { each: 0.035, from: "random" },
        scrollTrigger: { trigger, start, once: true },
      }),
  })
}

/** Count a number up when it comes into view. */
export function countUp(el, value, { trigger = el, start = "top 85%" } = {}) {
  const obj = { v: 0 }
  return gsap.to(obj, {
    v: value,
    duration: 1.6,
    ease: "power2.out",
    onUpdate: () => (el.textContent = Math.round(obj.v)),
    scrollTrigger: { trigger, start, once: true },
  })
}

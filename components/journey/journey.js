/**
 * Shared journey state. A plain mutable object (not React state): the
 * JourneyDriver writes it on scroll, the 3D scene and the depth gauge read
 * it every frame, so scrolling never re-renders React.
 *
 * c = index of the section at the top of the viewport + how far through it
 * the visitor has scrolled (pin time included). c = 2 means section 2 fills
 * the view. It ends at SECTIONS.length - 1 + (last section's overflow).
 */
export const journey = {
  c: 0,
  reduced: false, // prefers-reduced-motion
}

// Depth (metres) when each section fills the view, plus the bottom of the
// page: Surface, Journey, Coral, Open ocean, Encounter, Deep, Abyss, Final, end.
export const DEPTH_STOPS = [0, 5, 20, 80, 160, 400, 1600, 3600, 4000]

export function depthAt(c) {
  const last = DEPTH_STOPS.length - 1
  const x = Math.min(last, Math.max(0, c))
  const i = Math.min(last - 1, Math.floor(x))
  return DEPTH_STOPS[i] + (DEPTH_STOPS[i + 1] - DEPTH_STOPS[i]) * (x - i)
}

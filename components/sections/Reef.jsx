export default function Reef() {
  return (
    <section
      id="discover"
      className="relative z-10 flex min-h-svh flex-col overflow-hidden bg-transparent text-ocean-white"
    >
      <div aria-hidden="true" className="reef-veil pointer-events-none absolute inset-x-0 top-0" />

      <div className="relative z-10 flex min-h-svh flex-col px-[8%] pb-24 pt-28 max-md:px-[7%] max-md:pb-20 max-md:pt-24">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
          01 / Shallow reef · 5–30 m
        </div>

        <div className="mt-[clamp(4rem,10svh,8rem)] max-w-[580px] max-md:mt-[5svh]">
          <h2 className="font-display text-[clamp(62px,8.8vw,116px)] font-normal leading-[0.86] tracking-[-0.055em]">
            Beneath
            <br />
            <span className="italic text-ocean-white/65">
              the waterline.
            </span>
          </h2>

          <p className="mt-7 max-w-[340px] font-sans text-sm leading-[1.85] text-ocean-white/75">
            Calcified coral structures, sand ripples and filtered daylight
            forming shelter along a shifting reef edge.
          </p>
        </div>
      </div>
    </section>
  )
}
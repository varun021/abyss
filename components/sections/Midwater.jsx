// PLACEHOLDER COPY: replace with final text. Layout and tokens match Reef.jsx.
const READINGS = [
  { label: "Daylight", value: "≈ 1%" },
  { label: "Temperature", value: "14 °C" },
  { label: "Pressure", value: "9 atm" },
]

export default function Midwater() {
  return (
    <section
      id="marine-life"
      className="relative z-10 flex min-h-svh flex-col overflow-hidden bg-transparent text-ocean-white"
    >
      <div className="relative z-10 flex min-h-svh flex-col px-[8%] pb-24 pt-28 max-md:px-[7%] max-md:pb-20 max-md:pt-24">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted md:text-right">
          02 / Midwater · 30–200 m
        </div>

        <div className="mt-[clamp(4rem,12svh,9rem)] max-w-[600px] md:ml-auto md:text-right max-md:mt-[6svh]">
          <h2 className="font-display text-[clamp(56px,7.8vw,104px)] font-normal leading-[0.88] tracking-[-0.05em]">
            Where the
            <br />
            <span className="italic text-ocean-white/65">light thins.</span>
          </h2>

          <p className="mt-7 max-w-[360px] font-sans text-sm leading-[1.85] text-ocean-white/75 md:ml-auto">
            The reef drops away and colour goes with it. Red is the first to
            vanish, then yellow, until only a narrowing band of blue is left
            to see by.
          </p>

          <dl className="mt-12 grid grid-cols-3 gap-6 border-t border-ocean-white/10 pt-6 max-md:gap-4 md:ml-auto md:max-w-[420px]">
            {READINGS.map((r) => (
              <div key={r.label}>
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-ocean-muted">
                  {r.label}
                </dt>
                <dd className="mt-2 font-display text-2xl tracking-[-0.03em] text-ocean-white/90">
                  {r.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  )
}
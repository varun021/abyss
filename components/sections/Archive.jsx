// PLACEHOLDER COPY: replace with final text. Layout and tokens match Reef.jsx.
const NOTES = [
  { n: "I", title: "Record", text: "Every dive is logged: depth, light, drift and the hour it was taken." },
  { n: "II", title: "Preserve", text: "Footage and field notes are kept in the order they were made." },
  { n: "III", title: "Return", text: "Nothing here is final. The water changes and the archive follows." },
]

export default function Archive() {
  return (
    <section
      id="about"
      className="relative z-10 flex min-h-svh flex-col overflow-hidden bg-transparent text-ocean-white"
    >
      <div className="relative z-10 flex min-h-svh flex-col px-[8%] pb-20 pt-28 max-md:px-[7%] max-md:pb-16 max-md:pt-24">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
          03 / Archive · 200 m and below
        </div>

        <div className="mt-[clamp(4rem,12svh,9rem)] max-w-[640px] max-md:mt-[6svh]">
          <h2 className="font-display text-[clamp(56px,7.8vw,104px)] font-normal leading-[0.88] tracking-[-0.05em]">
            What the
            <br />
            <span className="italic text-ocean-white/65">water keeps.</span>
          </h2>

          <p className="mt-7 max-w-[380px] font-sans text-sm leading-[1.85] text-ocean-white/75">
            Below the last of the daylight, the sea is quiet and slow. ABYSS
            is a record of the descent, kept for anyone who wants to follow it
            down.
          </p>
        </div>

        <ul className="mt-auto grid grid-cols-3 gap-10 border-t border-ocean-white/10 pt-8 max-md:grid-cols-1 max-md:gap-6 max-md:pt-6">
          {NOTES.map((n) => (
            <li key={n.n}>
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
                {n.n} · {n.title}
              </div>
              <p className="mt-3 max-w-[300px] font-sans text-sm leading-[1.8] text-ocean-white/70">
                {n.text}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
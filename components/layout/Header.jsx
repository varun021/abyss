"use client"

import { useEffect, useState } from "react"
import { ArrowUpRight, Menu, X } from "lucide-react"

const links = [
  { label: "Shallow reef", href: "#discover" },
  { label: "Midwater", href: "#marine-life" },
  { label: "Archive", href: "#about" },
]

export default function Header() {
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 48)
    }

    handleScroll()
    window.addEventListener("scroll", handleScroll, { passive: true })
    return () => window.removeEventListener("scroll", handleScroll)
  }, [])

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : ""

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false)
      }
    }

    if (menuOpen) {
      window.addEventListener("keydown", handleKeyDown)
    }

    return () => {
      document.body.style.overflow = ""
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-[100] flex h-[78px] items-center justify-between border-b px-[8%] transition-colors duration-500 max-md:h-[68px] max-md:px-[7%] ${
          menuOpen
            ? "border-ocean-white/10"
            : scrolled
              ? "border-transparent"
              : "border-ocean-white/[0.06]"
        }`}
      >
        {/* Scrolled state: a soft veil + blur that fades out downward, so the
            header melts into the scene instead of ending in a hard edge */}
        <div
          aria-hidden="true"
          className={`header-veil pointer-events-none absolute inset-x-0 top-0 -z-10 transition-opacity duration-500 ${
            scrolled && !menuOpen ? "opacity-100" : "opacity-0"
          }`}
        />

        {/* Wordmark */}
        <a
          href="#home"
          onClick={closeMenu}
          className="group flex items-baseline gap-2.5 text-ocean-white"
          aria-label="Abyss home"
        >
          <span className="font-display text-[22px] tracking-[0.12em]">
            ABYSS
          </span>
          <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-ocean-muted transition-colors group-hover:text-ocean-white/80">
            / 01
          </span>
        </a>

        {/* Desktop navigation */}
        <nav
          aria-label="Primary"
          className="absolute left-1/2 flex -translate-x-1/2 items-center gap-10 max-md:hidden"
        >
          {links.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="py-2 font-sans text-[12px] tracking-[0.04em] text-ocean-white/65 transition-colors duration-300 hover:text-ocean-white"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Quiet desktop anchor */}
        <a
          href="#discover"
          className="group inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.15em] text-ocean-white/75 transition-colors hover:text-ocean-white max-md:hidden"
        >
          <span>05–30 m</span>
          <ArrowUpRight
            size={14}
            className="text-ocean-muted transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ocean-white"
          />
        </a>

        {/* Mobile toggle */}
        <button
          type="button"
          onClick={() => setMenuOpen((value) => !value)}
          className="hidden size-10 items-center justify-center text-ocean-white max-md:flex"
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

      {/* Mobile navigation */}
      <div
        className={`fixed inset-0 z-[90] flex flex-col justify-between bg-ocean-black px-[7%] pb-10 pt-24 transition-opacity duration-300 md:hidden ${
          menuOpen
            ? "pointer-events-auto visible opacity-100"
            : "pointer-events-none invisible opacity-0"
        }`}
        aria-hidden={!menuOpen}
      >
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ocean-muted">
          Coastal transect — Index
        </div>

        <nav aria-label="Mobile" className="my-auto flex flex-col">
          {links.map((link, index) => (
            <a
              key={link.label}
              href={link.href}
              onClick={closeMenu}
              tabIndex={menuOpen ? 0 : -1}
              className="flex items-baseline gap-5 border-b border-ocean-white/12 py-6 font-display text-[clamp(30px,8vw,42px)] leading-none tracking-[-0.03em] text-ocean-white transition-all duration-300"
              style={{
                opacity: menuOpen ? 1 : 0,
                transform: menuOpen ? "translateY(0)" : "translateY(10px)",
                transitionDelay: `${index * 60}ms`,
              }}
            >
              <span className="font-mono text-[10px] tracking-[0.16em] text-ocean-muted">
                0{index + 1}
              </span>

              <span>{link.label}</span>

              <ArrowUpRight
                size={18}
                className="ml-auto self-center text-ocean-muted"
              />
            </a>
          ))}
        </nav>

        <div className="flex items-center justify-between border-t border-ocean-white/12 pt-5 font-mono text-[9px] uppercase tracking-[0.14em] text-ocean-muted">
          <span>Coastal field archive</span>
          <span>ABYSS 2026</span>
        </div>
      </div>
    </>
  )
}
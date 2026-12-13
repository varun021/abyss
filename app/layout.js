
import { Instrument_Serif, DM_Sans, IBM_Plex_Mono } from "next/font/google"
import "./globals.css"

const instrument = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-instrument",
  display: "swap",
})

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
})

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
})

export const metadata = {
  title: "ABYSS — Field Notes from the Ocean",
  description: "An exploration of marine life and underwater habitats.",
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
     <body
  className={`${instrument.variable} ${dmSans.variable} ${plexMono.variable}`}
>
        {children}
      </body>
    </html>
  )
}

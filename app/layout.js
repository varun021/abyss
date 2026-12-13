
import { Instrument_Serif, DM_Sans, IBM_Plex_Mono } from "next/font/google"
import "lenis/dist/lenis.css"
import "./globals.css"
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "./site"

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

// The share image is app/opengraph-image.jpg (a frame of the abyss scene);
// Next adds it to the og:image and twitter:image tags automatically.
export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
}

export const viewport = {
  themeColor: "#050a0e",
  colorScheme: "dark",
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${instrument.variable} ${dmSans.variable} ${plexMono.variable}`}>
        {children}
      </body>
    </html>
  )
}

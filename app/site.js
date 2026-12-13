// Public origin of the site, for metadata URLs, robots.txt and the sitemap.
// Set NEXT_PUBLIC_SITE_URL (e.g. https://abyss.example.com) in production;
// on Vercel the production domain is picked up automatically.
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000")

export const SITE_NAME = "ABYSS"
export const SITE_TITLE = "ABYSS — Field Notes from the Ocean"
export const SITE_DESCRIPTION =
  "A scroll-driven dive from the sunlit surface to 4,000 metres: follow one fish past the coral reef, a giant manta and the open ocean, down to the bioluminescent abyss."

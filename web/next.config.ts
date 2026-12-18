import type { NextConfig } from "next";

// Old learner URLs that should land somewhere useful. "/learn" itself is the
// Lessons home and must never be redirected here: config redirects run before
// the proxy, and the proxy sends signed-in visitors from "/" to "/learn".
// "/map" -> "/progress" lives in the proxy (src/proxy.ts); do not repeat it.
const LEGACY_COURSE_SLUGS =
  "accounting|statistics|foundations-of-finance|corporate-finance|valuation|investment-philosophies|corporate-life-cycle";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  redirects: () => [
    { source: "/curriculum", destination: "/learn", permanent: false },
    { source: "/how-it-works", destination: "/#how-it-works", permanent: false },
    {
      source: `/learn/:course(${LEGACY_COURSE_SLUGS})`,
      destination: "/learn",
      permanent: false,
    },
  ],
  rewrites: () => [
    {
      source: "/api/rag/api/course/history",
      destination: "/api/bff/api/course/history",
    },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

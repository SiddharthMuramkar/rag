import type { NextConfig } from "next";

// Old URLs that should land somewhere useful. "/learn" itself is the signed-in
// Lessons home and must never be redirected here; "/curriculum" opens the public
// catalog at "/lessons". "/map" -> "/progress" lives in the proxy (src/proxy.ts).
const LEGACY_COURSE_SLUGS =
  "accounting|statistics|foundations-of-finance|corporate-finance|valuation|investment-philosophies|corporate-life-cycle";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  redirects: () => [
    { source: "/curriculum", destination: "/lessons", permanent: false },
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

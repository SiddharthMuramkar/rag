import type { NextConfig } from "next";

// Legacy redirects & compatibility rewrites:
// - "/lessons" redirects to the public "/curriculum" explorer.
// - "/widgets" redirects permanently to "/how-it-works".
// - Legacy "/learn/:course" slugs redirect to "/learn?course=:course" so the
//   Course Journey view expands and scrolls to that course.
// - "/map" -> "/progress" lives in src/proxy.ts.
const LEGACY_COURSE_SLUGS =
  "accounting|statistics|foundations-of-finance|corporate-finance|valuation|investment-philosophies|corporate-life-cycle";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  redirects: () => [
    { source: "/lessons", destination: "/curriculum", permanent: false },
    { source: "/widgets", destination: "/how-it-works", permanent: true },
    {
      source: `/learn/:course(${LEGACY_COURSE_SLUGS})`,
      destination: "/learn?course=:course",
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

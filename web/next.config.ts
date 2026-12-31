import type { NextConfig } from "next";

// Legacy redirects & compatibility rewrites:
// - "/lessons" redirects to the public list of every lesson.
// - "/widgets" redirects to the dedicated "/how-it-works" page.
// - "/progress" and "/progress/:path*" permanently redirect (308) to "/notebook?tab=review".
// - "/map" and "/map/:path*" permanently redirect (308) to "/notebook" (single hop).
// - "/learn/beta" was the first address of "/value".
// - Legacy "/learn/:course" slugs redirect to "/learn?course=:course" so the
//   lesson list opens and scrolls to that course.
const LEGACY_COURSE_SLUGS =
  "accounting|statistics|foundations-of-finance|corporate-finance|valuation|investment-philosophies|corporate-life-cycle";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  redirects: () => [
    { source: "/lessons", destination: "/curriculum", permanent: false },
    { source: "/widgets", destination: "/how-it-works", permanent: true },
    { source: "/progress", destination: "/notebook?tab=review", permanent: true },
    { source: "/progress/:path*", destination: "/notebook?tab=review", permanent: true },
    { source: "/map", destination: "/notebook", permanent: true },
    { source: "/map/:path*", destination: "/notebook", permanent: true },
    { source: "/learn/beta", destination: "/value", permanent: true },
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

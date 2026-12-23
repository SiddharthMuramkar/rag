import type { NextConfig } from "next";

// Legacy redirects & compatibility rewrites:
// - "/lessons" redirects to the public list of every lesson.
// - "/how-it-works" and the older "/widgets" are now a section of the home page.
// - "/map" was a chart of every idea in the course. "/progress" says what someone can do, in words.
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
    { source: "/how-it-works", destination: "/#how-it-works", permanent: true },
    { source: "/widgets", destination: "/#how-it-works", permanent: true },
    { source: "/map/:path*", destination: "/progress", permanent: true },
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

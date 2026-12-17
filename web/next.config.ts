import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  redirects: () => [
    { source: "/learn", destination: "/", permanent: false },
    { source: "/curriculum", destination: "/", permanent: false },
    { source: "/how-it-works", destination: "/", permanent: false },
    {
      source: "/learn/:course(accounting|statistics|foundations-of-finance|corporate-finance|valuation|investment-philosophies|corporate-life-cycle)",
      destination: "/",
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

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    const aasaHeaders = [
      { key: "Content-Type", value: "application/json; charset=utf-8" },
      { key: "Cache-Control", value: "public, max-age=3600, must-revalidate" },
    ];
    return [
      {
        source: "/.well-known/apple-app-site-association",
        headers: aasaHeaders,
      },
      {
        source: "/apple-app-site-association",
        headers: aasaHeaders,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/apple-app-site-association",
        destination: "/.well-known/apple-app-site-association",
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/widgets",
        destination: "/how-it-works",
        permanent: true,
      },
    ];
  },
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

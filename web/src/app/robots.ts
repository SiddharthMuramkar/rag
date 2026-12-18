import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/curriculum", "/how-it-works", "/privacy", "/terms"],
      disallow: [
        "/learn",
        "/progress",
        "/history",
        "/test",
        "/login",
        "/sign-in",
        "/sign-up",
        "/map",
        "/dev",
        "/api/",
        "/auth/",
      ],
    },
    sitemap: "https://shipped-it.dev/sitemap.xml",
  };
}

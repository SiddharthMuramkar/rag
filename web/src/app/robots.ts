import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/lessons", "/privacy", "/terms"],
      disallow: [
        "/learn",
        "/progress",
        "/history",
        "/test",
        "/login",
        "/dev",
        "/api/",
        "/auth/",
      ],
    },
    sitemap: "https://shipped-it.dev/sitemap.xml",
  };
}

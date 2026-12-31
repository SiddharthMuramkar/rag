// Route config for public redirects and Lessons home lives in web/next.config.ts.
// Signed-in learners can visit "/" directly without a proxy redirect loop.

import { getRedirectUrl, unstable_getResponseFromNextConfig as responseFrom } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

async function redirects() {
  const list = await nextConfig.redirects?.();
  if (!list) throw new Error("next.config.ts must define redirects");
  return list;
}

describe("next.config redirects", () => {
  it("never redirects the Lessons home, /how-it-works, or public landing destinations", async () => {
    const sources = (await redirects()).map((r) => r.source);
    expect(sources).not.toContain("/learn");
    expect(sources).not.toContain("/learn/");
    expect(sources.filter((s) => /^\/learn\/?$/i.test(s))).toEqual([]);
    expect(sources).not.toContain("/curriculum");
    expect(sources).not.toContain("/how-it-works");
    expect(sources).not.toContain("/");

    const howItWorks = await responseFrom({
      url: "https://shipped-it.dev/how-it-works",
      nextConfig,
    });
    expect(getRedirectUrl(howItWorks)).toBeNull();
  });

  it("redirects legacy addresses to their current destinations", async () => {
    const list = await redirects();
    expect(list).toHaveLength(8);
    const byPath = new Map(list.map((r) => [r.source, r]));
    expect(byPath.get("/lessons")).toMatchObject({
      destination: "/curriculum",
      permanent: false,
    });
    expect(byPath.get("/widgets")).toMatchObject({
      destination: "/how-it-works",
      permanent: true,
    });
    expect(byPath.get("/progress")).toMatchObject({
      destination: "/notebook?tab=review",
      permanent: true,
    });
    expect(byPath.get("/progress/:path*")).toMatchObject({
      destination: "/notebook?tab=review",
      permanent: true,
    });
    expect(byPath.get("/map")).toMatchObject({
      destination: "/notebook",
      permanent: true,
    });
    expect(byPath.get("/map/:path*")).toMatchObject({
      destination: "/notebook",
      permanent: true,
    });
    expect(byPath.get("/learn/beta")).toMatchObject({
      destination: "/value",
      permanent: true,
    });
    const courseSource =
      "/learn/:course(accounting|statistics|foundations-of-finance|corporate-finance|valuation|investment-philosophies|corporate-life-cycle)";
    expect(byPath.get(courseSource)).toMatchObject({
      destination: "/learn?course=:course",
      permanent: false,
    });
  });

  it("only ever points legacy course slugs at the Course Journey query route, never at a lesson", async () => {
    const course = (await redirects()).find((r) => r.source.startsWith("/learn/:course("));
    expect(course?.destination).toBe("/learn?course=:course");
    const slugs = course?.source.match(/\((.*)\)/)?.[1].split("|") ?? [];
    expect(slugs).toEqual([
      "accounting",
      "statistics",
      "foundations-of-finance",
      "corporate-finance",
      "valuation",
      "investment-philosophies",
      "corporate-life-cycle",
    ]);
    for (const slug of slugs) expect(slug).not.toMatch(/^session\./);
  });

  it.each([
    ["/widgets", "/how-it-works"],
    ["/progress", "/notebook?tab=review"],
    ["/progress/track", "/notebook?tab=review"],
    ["/map", "/notebook"],
    ["/map/track-2", "/notebook"],
    ["/learn/beta", "/value"],
  ])("sends %s to %s for good in a single 308 hop", async (old, now) => {
    const res = await responseFrom({ url: `https://shipped-it.dev${old}`, nextConfig });
    expect(res.status).toBe(308);
    const target = new URL(getRedirectUrl(res)!);
    expect(`${target.pathname}${target.search}`).toBe(now);
  });
});

describe("next.config framework settings", () => {
  it("keeps cache components, partial prefetching, the history rewrite and the CSS rule", async () => {
    expect(nextConfig.cacheComponents).toBe(true);
    expect(nextConfig.partialPrefetching).toBe(true);
    const rewrites = await nextConfig.rewrites?.();
    expect(rewrites).toEqual([
      { source: "/api/rag/api/course/history", destination: "/api/bff/api/course/history" },
    ]);
    expect(nextConfig.turbopack?.rules?.["*.css"]).toEqual({
      loaders: ["@tailwindcss/turbopack"],
      as: "*.css",
    });
  });
});

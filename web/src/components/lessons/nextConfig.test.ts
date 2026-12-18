// Route config for the Lessons home lives in web/next.config.ts. Config
// redirects run before the proxy, which sends signed-in visitors from "/" to
// "/learn", so a "/learn" redirect here would loop.

import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

async function redirects() {
  const list = await nextConfig.redirects?.();
  if (!list) throw new Error("next.config.ts must define redirects");
  return list;
}

describe("next.config redirects", () => {
  it("never redirects the Lessons home itself", async () => {
    const sources = (await redirects()).map((r) => r.source);
    expect(sources).not.toContain("/learn");
    expect(sources).not.toContain("/learn/");
    expect(sources.filter((s) => /^\/learn\/?$/i.test(s))).toEqual([]);
  });

  it("sends old pages somewhere useful", async () => {
    const list = await redirects();
    const byPath = new Map(list.map((r) => [r.source, r]));
    expect(byPath.get("/curriculum")).toMatchObject({ destination: "/learn", permanent: false });
    expect(byPath.get("/how-it-works")).toMatchObject({
      destination: "/#how-it-works",
      permanent: false,
    });
    const courseSource =
      "/learn/:course(accounting|statistics|foundations-of-finance|corporate-finance|valuation|investment-philosophies|corporate-life-cycle)";
    expect(byPath.get(courseSource)).toMatchObject({ destination: "/learn", permanent: false });
  });

  it("only ever points old class pages at the Lessons home, never at a lesson", async () => {
    const course = (await redirects()).find((r) => r.source.startsWith("/learn/:course("));
    const slugs = course?.source.match(/\((.*)\)/)?.[1].split("|") ?? [];
    expect(slugs).toHaveLength(7);
    for (const slug of slugs) expect(slug).not.toMatch(/^session\./);
  });

  it("leaves the map to the proxy and nothing points at the home page", async () => {
    const list = await redirects();
    expect(list.map((r) => r.source)).not.toContain("/map");
    expect(list.map((r) => r.destination)).not.toContain("/");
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

import { describe, expect, it, vi } from "vitest";

const permanentRedirect = vi.fn((path: string): never => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
vi.mock("next/navigation", () => ({ permanentRedirect }));

describe("/map", () => {
  it("permanently redirects to /progress", async () => {
    const { default: MapPage } = await import("./page");
    expect(() => MapPage()).toThrow("NEXT_REDIRECT:/progress");
    expect(permanentRedirect).toHaveBeenCalledWith("/progress");
  });
});

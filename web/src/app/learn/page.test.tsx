import { describe, expect, it, vi } from "vitest";
import { fakeBackend } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import * as page from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("/learn", () => {
  it("is a static page with the whole course in it, kept out of search engines", () => {
    fakeBackend({}, "silent");
    const { container } = renderSignedIn(<page.default />);
    expect(container.querySelector("h1")).toHaveTextContent("Lessons");
    expect(container.querySelectorAll(".row").length).toBeGreaterThanOrEqual(163);
    expect(page.metadata).toMatchObject({ title: "Lessons · Diversified", robots: { index: false, follow: false } });
    expect(Object.keys(page).sort()).toEqual(["default", "metadata"]);
    vi.unstubAllGlobals();
  });
});

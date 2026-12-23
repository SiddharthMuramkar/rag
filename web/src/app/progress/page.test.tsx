import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeBackend } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import * as page from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("/progress", () => {
  it("is a static page called what it shows, kept out of search engines", () => {
    fakeBackend({}, "silent");
    renderSignedIn(<page.default />);
    expect(screen.getByRole("heading", { level: 1, name: "What you can do now" })).toBeInTheDocument();
    expect(page.metadata).toMatchObject({ title: "What you can do now · Diversified", robots: { index: false, follow: false } });
    expect(Object.keys(page).sort()).toEqual(["default", "metadata"]);
    vi.unstubAllGlobals();
  });
});

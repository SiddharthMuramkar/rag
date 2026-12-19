import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppError from "./error";
import NotFound, { metadata as notFoundMetadata } from "./not-found";
import { CURRICULUM_HREF, JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import { assertNoJargon } from "@/test/assertNoJargon";

vi.mock("next/navigation", () => ({
  usePathname: () => "/missing-route",
  useRouter: () => ({ refresh: vi.fn() }),
}));

describe("Branded 404 & Error pages (DEF-0032)", () => {
  it("renders branded 404 page with landmark, plain copy, and recovery links", () => {
    const { container } = render(<NotFound />);

    expect(notFoundMetadata.robots).toEqual({ index: false, follow: false });
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(
      screen.getByRole("heading", { level: 1, name: /couldn't find that page/i }),
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Go to Lessons" })).toHaveAttribute("href", JOURNEY_HREF);
    expect(screen.getByRole("link", { name: "Explore Curriculum" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/");
    assertNoJargon(container);
  });

  it("renders branded error boundary with reset action, hides internal error message, and shows optional digest", () => {
    const reset = vi.fn();
    const err = Object.assign(new Error("SECRET_INTERNAL_STACK_DETAIL"), {
      digest: "digest-abc-123",
    });
    const { container } = render(<AppError error={err} reset={reset} />);

    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(
      screen.getByRole("heading", { level: 1, name: /unexpected snag/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Reference: digest-abc-123/)).toBeInTheDocument();
    expect(container.textContent).not.toContain("SECRET_INTERNAL_STACK_DETAIL");

    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(reset).toHaveBeenCalledTimes(1);

    expect(screen.getByRole("link", { name: "Explore Curriculum" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/");
    assertNoJargon(container);
  });
});

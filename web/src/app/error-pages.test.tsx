import { isValidElement, type ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AppError from "./error";
import GlobalError from "./global-error";
import NotFound, { metadata as notFoundMetadata } from "./not-found";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { LOST } from "@/copy/lost";
import { CURRICULUM_HREF, JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import { LESSONS_HREF } from "@/lib/links";
import { assertNoJargon } from "@/test/assertNoJargon";

vi.mock("next/navigation", () => ({
  usePathname: () => "/missing-route",
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe("Branded 404, Error, GlobalError, and ErrorBanner", () => {
  it("renders Liquid Glass 404 page with landmark, LOST copy, and safe recovery links", () => {
    const { container } = render(<NotFound />);

    expect(notFoundMetadata.robots).toEqual({ index: false, follow: false });
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main.querySelector(".rex-pane")).not.toBeNull();

    const inMain = within(main);
    expect(inMain.getByRole("heading", { level: 1, name: LOST.missingTitle })).toBeInTheDocument();
    expect(inMain.getByText(LOST.missingText)).toBeInTheDocument();
    expect(inMain.getByRole("link", { name: LOST.lessons })).toHaveAttribute("href", JOURNEY_HREF);
    expect(inMain.getByRole("link", { name: "Explore Curriculum" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    expect(inMain.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/");
    assertNoJargon(container);
  });

  it("renders Liquid Glass error boundary, hides internal error message, shows optional digest, and falls back to lessons if it breaks again straight away", () => {
    let now = 100_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);

    const retry = vi.fn();
    const err = Object.assign(new Error("SECRET_INTERNAL_STACK_DETAIL"), {
      digest: "digest-abc-123",
    });
    const { container, unmount } = render(<AppError error={err} retry={retry} />);

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main.querySelector(".rex-pane")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: LOST.brokenTitle })).toBeInTheDocument();
    expect(screen.getByText(LOST.brokenText)).toBeInTheDocument();
    expect(screen.getByText("Reference: digest-abc-123")).toBeInTheDocument();
    expect(container.textContent).not.toContain("SECRET_INTERNAL_STACK_DETAIL");

    fireEvent.click(screen.getByRole("button", { name: LOST.again }));
    expect(retry).toHaveBeenCalledTimes(1);

    const inMain = within(main);
    expect(inMain.getByRole("link", { name: "Explore Curriculum" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    expect(inMain.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/");
    assertNoJargon(container);

    // Broke again immediately after trying again: primary action switches to full-page lessons link.
    now += 500;
    unmount();
    render(<AppError error={new Error("broke again")} retry={retry} />);
    expect(screen.queryByRole("button", { name: LOST.again })).not.toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByRole("link", { name: LOST.lessons })).toHaveAttribute(
      "href",
      LESSONS_HREF,
    );
  });

  it("supports reset() when retry() is not provided", () => {
    vi.spyOn(performance, "now").mockReturnValue(500_000);
    const reset = vi.fn();
    render(<AppError error={new Error("reset path")} reset={reset} />);

    fireEvent.click(screen.getByRole("button", { name: LOST.again }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("reloads once automatically on ChunkLoadError, then renders recovery UI if it persists", () => {
    vi.spyOn(performance, "now").mockReturnValue(900_000);
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    window.sessionStorage.clear();

    const gone = Object.assign(new Error("Failed to load chunk /_next/static/chunks/old.js"), {
      name: "ChunkLoadError",
    });
    const { container, unmount } = render(<AppError error={gone} retry={() => undefined} />);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();

    unmount();
    render(<AppError error={gone} retry={() => undefined} />);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1, name: LOST.brokenTitle })).toBeInTheDocument();
  });

  it("renders self-contained Liquid Glass global error document with LOST copy, optional digest, and safe links", () => {
    const err = Object.assign(new Error("INTERNAL_ROOT_CRASH"), { digest: "root-99" });
    const html = renderToStaticMarkup(<GlobalError error={err} reset={() => undefined} />);

    expect(html).toMatch(/^<html lang="en"/);
    expect(html).toContain(LOST.brokenTitle.replace("'", "&#x27;"));
    expect(html).toContain(LOST.brokenText.replace("'", "&#x27;"));
    expect(html).toContain("Reference: root-99");
    expect(html).not.toContain("INTERNAL_ROOT_CRASH");
    expect(html).toContain(`href="${CURRICULUM_HREF}"`);
    expect(html).toContain('href="/"');
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).toContain("prefers-reduced-transparency: reduce");
    expect(html).toContain("prefers-reduced-motion: reduce");

    const doc = new DOMParser().parseFromString(html, "text/html");
    assertNoJargon(doc.body);

    const findButtonClick = (node: ReactNode): (() => void) | undefined => {
      if (!node || typeof node !== "object") return undefined;
      if (Array.isArray(node)) {
        for (const child of node) {
          const hit = findButtonClick(child);
          if (hit) return hit;
        }
        return undefined;
      }
      if (!isValidElement<{ onClick?: () => void; children?: ReactNode }>(node)) return undefined;
      if (node.type === "button" && typeof node.props.onClick === "function") {
        return node.props.onClick;
      }
      return findButtonClick(node.props.children);
    };

    const retry = vi.fn();
    const reset = vi.fn();
    findButtonClick(GlobalError({ error: err, retry, reset }))?.();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();

    findButtonClick(GlobalError({ error: err, reset }))?.();
    expect(reset).toHaveBeenCalledTimes(1);

    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    findButtonClick(GlobalError({ error: err }))?.();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("renders Liquid Glass ErrorBanner alert with optional retry button and zero jargon", () => {
    const onRetry = vi.fn();
    const { container, rerender } = render(
      <ErrorBanner
        title="Could not open this lesson"
        message="Please try again in a moment."
        onRetry={onRetry}
        className="max-w-[580px]"
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("max-w-[580px]");
    expect(screen.getByText("Could not open this lesson")).toBeInTheDocument();
    expect(screen.getByText("Please try again in a moment.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    assertNoJargon(container);

    rerender(<ErrorBanner message="Temporary connection issue." />);
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

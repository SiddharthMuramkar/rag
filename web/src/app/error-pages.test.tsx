import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AppError from "./error";
import GlobalError from "./global-error";
import NotFound, { metadata as notFoundMetadata } from "./not-found";
import { SITE } from "@/copy/landing";
import { LOST } from "@/copy/lost";
import { LESSONS_HREF, START_HREF } from "@/lib/links";
import { assertNoJargon } from "@/test/assertNoJargon";

describe("pages for when something is missing or broken", () => {
  it("says a page is missing and offers a way on", () => {
    const { container } = render(<NotFound />);
    expect(notFoundMetadata.robots).toEqual({ index: false, follow: false });
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByRole("heading", { level: 1, name: LOST.missingTitle })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: SITE.start })).toHaveAttribute("href", START_HREF);
    assertNoJargon(container);
  });

  it("offers one thing to do when a page breaks: another try, then their lessons if it breaks again straight away", () => {
    const retry = vi.fn();
    const { container, unmount } = render(<AppError error={new Error("broke")} retry={retry} />);
    expect(screen.getByRole("heading", { level: 1, name: LOST.brokenTitle })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: LOST.again }));
    expect(retry).toHaveBeenCalledTimes(1);
    assertNoJargon(container);

    // The page broke again, so the error page is drawn anew.
    unmount();
    render(<AppError error={new Error("broke")} retry={retry} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: LOST.lessons })).toHaveAttribute("href", LESSONS_HREF);
  });

  it("loads the page again by itself, once, when a new version went live while it was open", () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    window.sessionStorage.clear();
    const gone = Object.assign(new Error("Failed to load chunk /_next/static/chunks/old.js"), { name: "ChunkLoadError" });
    const { container, unmount } = render(<AppError error={gone} retry={() => undefined} />);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement(); // nothing flashes up before the page is back

    // It didn't help, so now it says so and leaves the next try to them.
    unmount();
    render(<AppError error={gone} retry={() => undefined} />);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1, name: LOST.brokenTitle })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("still has something to say when even the frame around the page broke", () => {
    const html = renderToStaticMarkup(<GlobalError retry={() => undefined} />);
    expect(html).toMatch(/^<html lang="en"/);
    expect(html).toContain(LOST.brokenText.replace("'", "&#x27;"));
    expect(html.match(/<button|<a /g)).toHaveLength(1);
  });
});

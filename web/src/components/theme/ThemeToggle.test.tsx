import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "./ThemeToggle";
import {
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
} from "./themeScript";

function toggleButton(): HTMLElement {
  return screen.getByRole("button", { name: "Dark mode" });
}

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.classList.remove("dark");
  delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.remove();
  window.localStorage.clear();
});

describe("ThemeToggle", () => {
  it("flips the html dark class, data-theme, theme-color, and stores the choice", () => {
    render(<ThemeToggle />);
    expect(toggleButton()).toHaveAttribute("aria-pressed", "false");
    expect(toggleButton()).toHaveAttribute("title", "Switch to dark mode");

    fireEvent.click(toggleButton());
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
    expect(toggleButton()).toHaveAttribute("title", "Switch to light mode");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute(
      "content",
      THEME_COLOR_DARK,
    );

    fireEvent.click(toggleButton());
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "false");
    expect(toggleButton()).toHaveAttribute("title", "Switch to dark mode");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute(
      "content",
      THEME_COLOR_LIGHT,
    );
  });

  it("renders the circular Liquid Glass orb, forwards className, and defers motion until hydrated paint", () => {
    let rafCallback: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallback = cb;
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);

    render(<ThemeToggle className="h-8 w-8" />);
    const btn = toggleButton();
    expect(btn).toHaveClass("lg-btn-icon", "theme-toggle", "h-8", "w-8");
    expect(btn).not.toHaveAttribute("data-ready");
    expect(btn.querySelectorAll("svg")).toHaveLength(2);

    act(() => {
      rafCallback?.(16);
    });
    expect(btn).toHaveAttribute("data-ready", "true");
  });

  it("reflects a dark class that is already on the page", () => {
    document.documentElement.classList.add("dark");
    render(<ThemeToggle />);
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
    expect(toggleButton()).toHaveAttribute("title", "Switch to light mode");
  });

  it("still flips the class when localStorage throws on read and write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    render(<ThemeToggle />);

    expect(() => fireEvent.click(toggleButton())).not.toThrow();
    expect(document.documentElement).toHaveClass("dark");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
  });
});

describe("THEME_INIT_SCRIPT", () => {
  it("applies a saved dark theme before React runs", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement).toHaveClass("dark");
  });

  it("leaves the light theme when nothing is saved", () => {
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("does not throw when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    expect(() => new Function(THEME_INIT_SCRIPT)()).not.toThrow();
    expect(document.documentElement).not.toHaveClass("dark");
  });
});

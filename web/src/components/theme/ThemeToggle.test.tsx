import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "./ThemeToggle";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "./themeScript";

function toggleButton(): HTMLElement {
  return screen.getByRole("button", { name: "Dark mode" });
}

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.classList.remove("dark");
  window.localStorage.clear();
});

describe("ThemeToggle", () => {
  it("flips the html dark class and stores the choice", () => {
    render(<ThemeToggle />);
    expect(toggleButton()).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggleButton());
    expect(document.documentElement).toHaveClass("dark");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    fireEvent.click(toggleButton());
    expect(document.documentElement).not.toHaveClass("dark");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "false");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("reflects a dark class that is already on the page", () => {
    document.documentElement.classList.add("dark");
    render(<ThemeToggle />);
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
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

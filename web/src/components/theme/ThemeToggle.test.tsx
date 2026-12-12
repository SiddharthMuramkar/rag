import { fireEvent, render, screen } from "@testing-library/react";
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
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.style.colorScheme = "";
  for (const meta of Array.from(document.querySelectorAll('meta[name="theme-color"]'))) {
    meta.remove();
  }
  window.localStorage.clear();
});

describe("ThemeToggle", () => {
  it("flips the html dark class and stores the choice", () => {
    render(<ThemeToggle />);
    expect(toggleButton()).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggleButton());
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    fireEvent.click(toggleButton());
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "false");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("synchronizes colorScheme and ALL meta[name=theme-color] tags on toggle", () => {
    const lightMeta = document.createElement("meta");
    lightMeta.name = "theme-color";
    lightMeta.media = "(prefers-color-scheme: light)";
    lightMeta.content = THEME_COLOR_LIGHT;
    const darkMeta = document.createElement("meta");
    darkMeta.name = "theme-color";
    darkMeta.media = "(prefers-color-scheme: dark)";
    darkMeta.content = THEME_COLOR_DARK;
    document.head.append(lightMeta, darkMeta);

    render(<ThemeToggle />);
    fireEvent.click(toggleButton());

    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(lightMeta.getAttribute("content")).toBe(THEME_COLOR_DARK);
    expect(darkMeta.getAttribute("content")).toBe(THEME_COLOR_DARK);

    fireEvent.click(toggleButton());
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(lightMeta.getAttribute("content")).toBe(THEME_COLOR_LIGHT);
    expect(darkMeta.getAttribute("content")).toBe(THEME_COLOR_LIGHT);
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
  it("applies a saved dark theme before React runs and syncs colorScheme and all theme-color tags", () => {
    const lightMeta = document.createElement("meta");
    lightMeta.name = "theme-color";
    lightMeta.media = "(prefers-color-scheme: light)";
    lightMeta.content = THEME_COLOR_LIGHT;
    const darkMeta = document.createElement("meta");
    darkMeta.name = "theme-color";
    darkMeta.media = "(prefers-color-scheme: dark)";
    darkMeta.content = THEME_COLOR_DARK;
    document.head.append(lightMeta, darkMeta);

    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(lightMeta.getAttribute("content")).toBe(THEME_COLOR_DARK);
    expect(darkMeta.getAttribute("content")).toBe(THEME_COLOR_DARK);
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

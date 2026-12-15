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

function mountDualThemeColorMetas(): HTMLMetaElement[] {
  const light = document.createElement("meta");
  light.name = "theme-color";
  light.setAttribute("media", "(prefers-color-scheme: light)");
  light.content = THEME_COLOR_LIGHT;

  const dark = document.createElement("meta");
  dark.name = "theme-color";
  dark.setAttribute("media", "(prefers-color-scheme: dark)");
  dark.content = THEME_COLOR_DARK;

  document.head.append(light, dark);
  return [light, dark];
}

function themeColorMetas(): HTMLMetaElement[] {
  return Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
}

function stubPrefersDark(matches: boolean): void {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === "(prefers-color-scheme: dark)" ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.style.colorScheme = "";
  for (const meta of themeColorMetas()) {
    meta.remove();
  }
  window.localStorage.clear();
});

describe("theme constants", () => {
  it("lock deep-navy dark and white light theme-color constants", () => {
    expect(THEME_COLOR_DARK).toBe("#05101c");
    expect(THEME_COLOR_LIGHT).toBe("#ffffff");
  });
});

describe("ThemeToggle", () => {
  it("flips the html dark class, data-theme, colorScheme, dual theme-color metas, and storage", () => {
    mountDualThemeColorMetas();
    render(<ThemeToggle />);
    expect(toggleButton()).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggleButton());
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    const darkMetas = themeColorMetas();
    expect(darkMetas).toHaveLength(2);
    for (const meta of darkMetas) {
      expect(meta.getAttribute("media")).toBeNull();
      expect(meta.getAttribute("content")).toBe(THEME_COLOR_DARK);
    }

    fireEvent.click(toggleButton());
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "false");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    const lightMetas = themeColorMetas();
    expect(lightMetas).toHaveLength(2);
    for (const meta of lightMetas) {
      expect(meta.getAttribute("media")).toBeNull();
      expect(meta.getAttribute("content")).toBe(THEME_COLOR_LIGHT);
    }
  });

  it("creates and updates a theme-color meta tag when <head> has none", () => {
    expect(themeColorMetas()).toHaveLength(0);
    render(<ThemeToggle />);

    fireEvent.click(toggleButton());
    const metas = themeColorMetas();
    expect(metas).toHaveLength(1);
    expect(metas[0].getAttribute("media")).toBeNull();
    expect(metas[0].getAttribute("content")).toBe(THEME_COLOR_DARK);
  });

  it("reflects a dark class that is already on the page", () => {
    document.documentElement.classList.add("dark");
    render(<ThemeToggle />);
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
  });

  it("resyncs freshly hydrated dual theme-color metas to the active DOM theme on mount", () => {
    mountDualThemeColorMetas();
    render(<ThemeToggle />);
    const lightMetas = themeColorMetas();
    expect(lightMetas).toHaveLength(2);
    for (const meta of lightMetas) {
      expect(meta.getAttribute("media")).toBeNull();
      expect(meta.getAttribute("content")).toBe(THEME_COLOR_LIGHT);
    }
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
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(toggleButton()).toHaveAttribute("aria-pressed", "true");
  });
});

describe("THEME_INIT_SCRIPT", () => {
  it("applies a saved dark theme before React runs and updates dual mounted theme-color metas", () => {
    mountDualThemeColorMetas();
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    new Function(THEME_INIT_SCRIPT)();

    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    const metas = themeColorMetas();
    expect(metas).toHaveLength(2);
    for (const meta of metas) {
      expect(meta.getAttribute("media")).toBeNull();
      expect(meta.getAttribute("content")).toBe(THEME_COLOR_DARK);
    }
  });

  it("strips media and sets light theme-color on dual mounted metas when saved light or unset", () => {
    mountDualThemeColorMetas();
    stubPrefersDark(false);
    new Function(THEME_INIT_SCRIPT)();

    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(document.documentElement.style.colorScheme).toBe("light");
    const metas = themeColorMetas();
    expect(metas).toHaveLength(2);
    for (const meta of metas) {
      expect(meta.getAttribute("media")).toBeNull();
      expect(meta.getAttribute("content")).toBe(THEME_COLOR_LIGHT);
    }
  });

  it("creates and appends a theme-color meta tag when <head> has none", () => {
    expect(themeColorMetas()).toHaveLength(0);
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    new Function(THEME_INIT_SCRIPT)();

    const metas = themeColorMetas();
    expect(metas).toHaveLength(1);
    expect(metas[0].getAttribute("media")).toBeNull();
    expect(metas[0].getAttribute("content")).toBe(THEME_COLOR_DARK);
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("falls back to matchMedia('(prefers-color-scheme: dark)') when localStorage is empty", () => {
    mountDualThemeColorMetas();
    stubPrefersDark(true);
    new Function(THEME_INIT_SCRIPT)();

    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    for (const meta of themeColorMetas()) {
      expect(meta.getAttribute("media")).toBeNull();
      expect(meta.getAttribute("content")).toBe(THEME_COLOR_DARK);
    }
  });

  it("lets an explicit saved light preference override OS dark mode", () => {
    mountDualThemeColorMetas();
    stubPrefersDark(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    new Function(THEME_INIT_SCRIPT)();

    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(document.documentElement.style.colorScheme).toBe("light");
    for (const meta of themeColorMetas()) {
      expect(meta.getAttribute("media")).toBeNull();
      expect(meta.getAttribute("content")).toBe(THEME_COLOR_LIGHT);
    }
  });

  it("leaves the light theme when nothing is saved", () => {
    stubPrefersDark(false);
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("does not throw when localStorage throws", () => {
    stubPrefersDark(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    expect(() => new Function(THEME_INIT_SCRIPT)()).not.toThrow();
    expect(document.documentElement).not.toHaveClass("dark");
  });
});

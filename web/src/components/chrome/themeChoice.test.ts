import { afterEach, describe, expect, it, vi } from "vitest";
import { applyThemeChoice, readThemeChoice, THEME_CHOICES } from "./themeChoice";
import { nextMenuIndex } from "./menuFocus";
import { onPreferencesChanged, dispatchPreferencesChanged } from "./preferencesEvent";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
});

describe("themeChoice", () => {
  it("lists the three choices in menu order", () => {
    expect(THEME_CHOICES).toEqual(["light", "dark", "auto"]);
  });

  it("reads the saved choice, else auto", () => {
    expect(readThemeChoice()).toBe("auto");
    window.localStorage.setItem("ragbot-theme", "dark");
    expect(readThemeChoice()).toBe("dark");
    window.localStorage.setItem("ragbot-theme", "light");
    expect(readThemeChoice()).toBe("light");
    window.localStorage.setItem("ragbot-theme", "sepia");
    expect(readThemeChoice()).toBe("auto");
  });

  it("treats blocked storage as auto and still applies the device theme", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readThemeChoice()).toBe("auto");
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(() => applyThemeChoice("auto")).not.toThrow();
    expect(document.documentElement).toHaveClass("dark");
  });

  it("saves light/dark and clears the saved choice for auto", () => {
    applyThemeChoice("dark");
    expect(window.localStorage.getItem("ragbot-theme")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    applyThemeChoice("light");
    expect(window.localStorage.getItem("ragbot-theme")).toBe("light");
    // jsdom has no matchMedia: auto falls back to light.
    applyThemeChoice("auto");
    expect(window.localStorage.getItem("ragbot-theme")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("nextMenuIndex", () => {
  it("wraps arrows and jumps with Home/End", () => {
    expect(nextMenuIndex("ArrowDown", -1, 3)).toBe(0);
    expect(nextMenuIndex("ArrowDown", 2, 3)).toBe(0);
    expect(nextMenuIndex("ArrowUp", 0, 3)).toBe(2);
    expect(nextMenuIndex("ArrowUp", 2, 3)).toBe(1);
    expect(nextMenuIndex("Home", 2, 3)).toBe(0);
    expect(nextMenuIndex("End", 0, 3)).toBe(2);
    expect(nextMenuIndex("Enter", 0, 3)).toBeNull();
    expect(nextMenuIndex("ArrowDown", 0, 0)).toBeNull();
  });
});

describe("preferences event", () => {
  it("delivers the detail to subscribers until they unsubscribe", () => {
    const seen: boolean[] = [];
    const off = onPreferencesChanged((detail) => seen.push(detail.unlock_all));
    dispatchPreferencesChanged({ unlock_all: true });
    off();
    dispatchPreferencesChanged({ unlock_all: false });
    expect(seen).toEqual([true]);
  });
});

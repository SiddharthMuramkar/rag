// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WebSessionStatusPill } from "./WebSessionStatusPill";

const mockUseIosBridge = vi.fn(() => ({
  isNative: false,
  env: null,
  bridge: {},
}));

vi.mock("@/lib/ios/useIosBridge", () => ({
  useIosBridge: () => mockUseIosBridge(),
}));

describe("WebSessionStatusPill", () => {
  const originalTitle = "Diversified · Learn";
  let setAppBadge: ReturnType<typeof vi.fn>;
  let clearAppBadge: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.title = originalTitle;
    mockUseIosBridge.mockReturnValue({ isNative: false, env: null, bridge: {} });
    setAppBadge = vi.fn().mockResolvedValue(undefined);
    clearAppBadge = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "setAppBadge", {
      value: setAppBadge,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, "clearAppBadge", {
      value: clearAppBadge,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    cleanup();
    document.title = originalTitle;
    vi.clearAllMocks();
  });

  it("returns null and does not mutate title or badge inside the native iOS host", () => {
    mockUseIosBridge.mockReturnValue({ isNative: true, env: null, bridge: {} });

    const { container } = render(
      <WebSessionStatusPill
        lessonTitle="Risk & Return"
        busy
        phase="generating"
        activePane="right"
        progressPct={50}
      />,
    );

    expect(container.firstChild).toBeNull();
    expect(document.title).toBe(originalTitle);
    expect(setAppBadge).not.toHaveBeenCalled();
  });

  it("returns null when idle and clears app badge", () => {
    const { container } = render(
      <WebSessionStatusPill
        lessonTitle="Risk & Return"
        busy={false}
        activePane="left"
        progressPct={25}
      />,
    );

    expect(container.firstChild).toBeNull();
    expect(document.title).toBe(originalTitle);
    expect(clearAppBadge).toHaveBeenCalled();
  });

  it("shows below StudioHeader while streaming on alternate pane, updates title/badge, and jumps on tap", () => {
    const onJumpToPane = vi.fn();

    const { unmount } = render(
      <WebSessionStatusPill
        lessonTitle="Cost of Capital"
        busy
        phase="generating"
        activePane="right"
        progressPct={50}
        onJumpToPane={onJumpToPane}
      />,
    );

    const pill = screen.getByTestId("web-session-status-pill");
    expect(pill.className).toContain("top-[calc(var(--safe-top)+58px)]");
    expect(screen.getByText("Writing an explanation…")).toBeTruthy();
    expect(document.title).toContain("Writing an explanation…");
    expect(document.title).toContain("Cost of Capital");
    expect(setAppBadge).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: /Writing an explanation/i }));
    expect(onJumpToPane).toHaveBeenCalledWith("left");

    unmount();
    expect(document.title).toBe(originalTitle);
    expect(clearAppBadge).toHaveBeenCalled();
  });

  it("shows Mastery Test quiz progress when on Tutor pane and jumps to Visual", () => {
    const onJumpToPane = vi.fn();
    render(
      <WebSessionStatusPill
        lessonTitle="WACC"
        busy={false}
        examActive
        quizAnswered={2}
        quizTotal={5}
        activePane="left"
        progressPct={75}
        onJumpToPane={onJumpToPane}
      />,
    );

    expect(screen.getByText("Mastery Test · 2/5")).toBeTruthy();
    expect(document.title).toContain("Mastery Test 2/5");

    fireEvent.click(screen.getByRole("button", { name: /Mastery Test · 2\/5/i }));
    expect(onJumpToPane).toHaveBeenCalledWith("right");
  });

  it("shows confusion mode status pill and jumps to Visual pane", () => {
    const onJumpToPane = vi.fn();
    render(
      <WebSessionStatusPill
        lessonTitle="DCF"
        busy
        isConfusionMode
        activePane="left"
        progressPct={40}
        onJumpToPane={onJumpToPane}
      />,
    );

    expect(screen.getByText("Finding a simpler visual…")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Finding a simpler visual/i }));
    expect(onJumpToPane).toHaveBeenCalledWith("right");
  });
});

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY, keepLesson } from "@/lib/lessonMemory";
import { fakeBackend } from "@/test/learner";
import { AuthOrThemeSlot } from "./AuthOrThemeSlot";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "./authContext";

const USER = { id: "u1", email: "pat@example.com", firstName: "Pat", lastName: "Learner" };
const SIGNED_OUT_AUTH: DiversifiedAuthState = { enabled: true, loading: false, user: null };

function show(state: DiversifiedAuthState) {
  return render(
    <DiversifiedAuthContext.Provider value={state}>
      <AuthOrThemeSlot variant="studio" returnTo="/progress" />
    </DiversifiedAuthContext.Provider>,
  );
}

const darkSwitch = () => screen.queryByRole("button", { name: "Dark mode" });
const accountButton = () => screen.queryByRole("button", { name: "Account menu" });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("AuthOrThemeSlot", () => {
  it("gives a learner the account menu, which has the light and dark switch inside", () => {
    show({ enabled: true, loading: false, user: USER });
    expect(accountButton()).toBeInTheDocument();
    expect(darkSwitch()).toBeNull();
  });

  it("gives a visitor the switch and a way to sign in that comes back to the same page", () => {
    show(SIGNED_OUT_AUTH);
    expect(darkSwitch()).toBeInTheDocument();
    expect(accountButton()).toBeNull();
    const signIn = screen.getByRole("link", { name: "Sign in" });
    expect(signIn).toHaveAttribute("href", "/login?returnTo=%2Fprogress");
    expect(signIn).toHaveClass("lg-btn-glass");
  });

  it("passes on what was done here without a connection, once it's clear who is signed in", async () => {
    window.localStorage.clear();
    keepLesson("session.a", { ...EMPTY, place: 2, furthest: 2, unsent: true });
    const backend = fakeBackend();
    show({ enabled: true, loading: true, user: null });
    expect(backend.calls).toEqual([]);
    show({ enabled: true, loading: false, user: USER });
    await waitFor(() => expect(backend.calls).toEqual(["PUT /api/classroom/session.a/progress"]));
  });

  it("leaves only the switch when sign-in is turned off", () => {
    show({ enabled: false, loading: false, user: null });
    expect(darkSwitch()).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("portals the Liquid Glass fallback overflow menu with 320px clamping, menuitemcheckbox semantics, and keyboard nav", () => {
    Object.defineProperty(window, "innerWidth", { value: 320, configurable: true, writable: true });
    const onToggle = vi.fn();

    const { container } = render(
      <DiversifiedAuthContext.Provider value={SIGNED_OUT_AUTH}>
        <header>
          <AuthOrThemeSlot
            variant="studio"
            returnTo="/learn"
            overflowLabel="More navigation"
            extraMenuItems={[
              { id: "progress", label: "Progress", href: "/progress" },
              {
                id: "unlock",
                label: "Unlock all lessons",
                description: "Jump to any course or lesson",
                active: true,
                separatorBefore: true,
                onSelect: onToggle,
              },
            ]}
          />
        </header>
      </DiversifiedAuthContext.Provider>,
    );

    const header = container.querySelector("header")!;
    const trigger = screen.getByRole("button", { name: "More navigation" });
    expect(trigger).toHaveClass("lg-btn-icon");
    vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue({
      top: 10,
      bottom: 42,
      left: 182,
      right: 214,
      width: 32,
      height: 32,
      x: 182,
      y: 10,
      toJSON: () => ({}),
    });

    fireEvent.click(trigger);

    const menu = screen.getByRole("menu", { name: "More navigation" });
    expect(menu).toHaveClass("lg-glass-popover");
    expect(header.contains(menu)).toBe(false);
    expect(menu.parentElement?.style.right).toBe("12px");
    expect(menu.className).toContain("max-w-[calc(100vw-24px)]");
    expect(within(menu).getByRole("separator")).toHaveClass("lg-glass-divider");

    const unlockItem = within(menu).getByRole("menuitemcheckbox", { name: /Unlock all lessons/i });
    expect(unlockItem).toHaveAttribute("aria-checked", "true");
    expect(within(menu).getByText("Jump to any course or lesson")).toBeInTheDocument();

    const progressItem = within(menu).getByRole("menuitem", { name: "Progress" });
    progressItem.focus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(unlockItem).toHaveFocus();

    fireEvent.click(unlockItem);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu", { name: "More navigation" })).toBeNull();
  });
});

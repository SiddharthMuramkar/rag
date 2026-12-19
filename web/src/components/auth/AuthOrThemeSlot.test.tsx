import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthOrThemeSlot } from "./AuthOrThemeSlot";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "./authContext";

const SIGNED_OUT_AUTH: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: null,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AuthOrThemeSlot FallbackOverflowMenu", () => {
  it("portals with 320px viewport clamping and preserves menuitemcheckbox semantics, descriptions, and keyboard navigation", () => {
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
                onSelect: onToggle,
              },
            ]}
          />
        </header>
      </DiversifiedAuthContext.Provider>,
    );

    const header = container.querySelector("header")!;
    const trigger = screen.getByRole("button", { name: "More navigation" });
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
    // Portaled to document.body outside header backdrop root with mobile right clamping
    expect(header.contains(menu)).toBe(false);
    expect(menu.parentElement?.style.right).toBe("12px");
    expect(menu.className).toContain("max-w-[calc(100vw-24px)]");

    // Preserves menuitemcheckbox role, aria-checked, description, and check mark
    const unlockItem = within(menu).getByRole("menuitemcheckbox", { name: /Unlock all lessons/i });
    expect(unlockItem).toHaveAttribute("aria-checked", "true");
    expect(within(menu).getByText("Jump to any course or lesson")).toBeInTheDocument();

    // Keyboard ArrowDown moves from link menuitem to menuitemcheckbox
    const progressItem = within(menu).getByRole("menuitem", { name: "Progress" });
    progressItem.focus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(unlockItem).toHaveFocus();

    fireEvent.click(unlockItem);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu", { name: "More navigation" })).toBeNull();
  });
});

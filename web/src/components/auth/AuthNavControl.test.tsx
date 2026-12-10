import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthNavControl } from "./AuthNavControl";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "./authContext";

function renderWithAuth(
  state: DiversifiedAuthState,
  variant: "header" | "studio" | "mobile" = "header",
) {
  return render(
    <DiversifiedAuthContext.Provider value={state}>
      <AuthNavControl variant={variant} />
    </DiversifiedAuthContext.Provider>,
  );
}

describe("AuthNavControl", () => {
  it("renders nothing when auth is disabled (offline/test mode)", () => {
    const { container } = renderWithAuth({ enabled: false, loading: false, user: null });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a native anchor link to /login when signed out", () => {
    renderWithAuth({ enabled: true, loading: false, user: null });

    const signInLink = screen.getByRole("link", { name: "Sign in" });
    expect(signInLink.tagName).toBe("A");
    expect(signInLink).toHaveAttribute("href", "/login");
  });

  it("renders a user badge and POST Sign out form when signed in", () => {
    const { container } = renderWithAuth(
      {
        enabled: true,
        loading: false,
        user: {
          id: "user_1",
          email: "siddharth@example.com",
          firstName: "Siddharth",
          lastName: null,
        },
        signOutAction: vi.fn(),
      },
      "studio",
    );

    expect(screen.getByText("Siddharth")).toBeInTheDocument();
    const signOutBtn = screen.getByRole("button", { name: "Sign out" });
    expect(signOutBtn).toHaveAttribute("type", "submit");
    expect(container.querySelector("form")).toContainElement(signOutBtn);
  });

  it("falls back to email local part when firstName is null in mobile variant", () => {
    renderWithAuth(
      {
        enabled: true,
        loading: false,
        user: {
          id: "user_2",
          email: "analyst@example.com",
          firstName: null,
          lastName: null,
        },
        signOutAction: vi.fn(),
      },
      "mobile",
    );

    expect(screen.getByText("analyst")).toBeInTheDocument();
    expect(screen.getByText("analyst@example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toHaveAttribute("type", "submit");
  });
});

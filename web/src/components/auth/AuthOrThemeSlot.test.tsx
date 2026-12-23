import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuthOrThemeSlot } from "./AuthOrThemeSlot";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "./authContext";

const USER = { id: "u1", email: "pat@example.com", firstName: "Pat", lastName: "Learner" };

function show(state: DiversifiedAuthState) {
  render(
    <DiversifiedAuthContext.Provider value={state}>
      <AuthOrThemeSlot variant="studio" returnTo="/progress" />
    </DiversifiedAuthContext.Provider>,
  );
}

const darkSwitch = () => screen.queryByRole("button", { name: "Dark mode" });
const accountButton = () => screen.queryByRole("button", { name: "Account menu" });

describe("AuthOrThemeSlot", () => {
  it("gives a learner the account menu, which has the light and dark switch inside", () => {
    show({ enabled: true, loading: false, user: USER });
    expect(accountButton()).toBeInTheDocument();
    expect(darkSwitch()).toBeNull();
  });

  it("gives a visitor the switch and a way to sign in that comes back to the same page", () => {
    show({ enabled: true, loading: false, user: null });
    expect(darkSwitch()).toBeInTheDocument();
    expect(accountButton()).toBeNull();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login?returnTo=%2Fprogress");
  });

  it("leaves only the switch when sign-in is turned off", () => {
    show({ enabled: false, loading: false, user: null });
    expect(darkSwitch()).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LoginCardActions } from "@/components/auth/LoginCardActions";

describe("LoginCardActions", () => {
  it("renders native anchors to /sign-in and /sign-up with sanitized returnTo", () => {
    render(<LoginCardActions returnTo="/learn/valuation-online?lesson=val-online-01-dcf-wacc" />);

    const signIn = screen.getByRole("link", { name: "Continue with Email" });
    expect(signIn.tagName).toBe("A");
    expect(signIn).toHaveAttribute(
      "href",
      "/sign-in?returnTo=%2Flearn%2Fvaluation-online%3Flesson%3Dval-online-01-dcf-wacc",
    );

    const signUp = screen.getByRole("link", { name: "New to Diversified? Create an account" });
    expect(signUp).toHaveAttribute(
      "href",
      "/sign-up?returnTo=%2Flearn%2Fvaluation-online%3Flesson%3Dval-online-01-dcf-wacc",
    );
    expect(
      screen.getByText(/you’ll return to \/learn\/valuation-online\?lesson=val-online-01-dcf-wacc/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("rejects unsafe returnTo values and shows auth_unconfigured alert banner", () => {
    render(<LoginCardActions returnTo="//evil.example" error="auth_unconfigured" />);

    const signIn = screen.getByRole("link", { name: "Continue with Email" });
    expect(signIn).toHaveAttribute("href", "/sign-in?returnTo=%2Flearn");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Authentication is not configured in this environment yet/i,
    );
  });
});

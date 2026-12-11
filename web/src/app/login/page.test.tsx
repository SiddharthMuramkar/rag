import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LoginCardActions } from "@/components/auth/LoginCardActions";

describe("LoginCardActions", () => {
  it("renders native anchors to /sign-in and /sign-up with sanitized returnTo", () => {
    render(<LoginCardActions returnTo="/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers" />);

    const signIn = screen.getByRole("link", { name: "Continue with Email" });
    expect(signIn.tagName).toBe("A");
    expect(signIn).toHaveAttribute(
      "href",
      "/sign-in?returnTo=%2Flearn%2Fvaluation%3Flesson%3Dval-01-intrinsic-value-narrative-numbers",
    );

    const signUp = screen.getByRole("link", { name: "New to Diversified? Create an account" });
    expect(signUp).toHaveAttribute(
      "href",
      "/sign-up?returnTo=%2Flearn%2Fvaluation%3Flesson%3Dval-01-intrinsic-value-narrative-numbers",
    );
    expect(
      screen.getByText(/you’ll return to \/learn\/valuation\?lesson=val-01-intrinsic-value-narrative-numbers/i),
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

  it("renders inline email + OTP form when mode is inline", () => {
    render(
      <LoginCardActions
        mode="inline"
        returnTo="/learn/valuation?lesson=val-01"
      />,
    );

    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continue with Email/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Create an account/i })).toBeNull();
    expect(
      screen.getByText(/return you to \/learn\/valuation\?lesson=val-01/i),
    ).toBeInTheDocument();
  });
});

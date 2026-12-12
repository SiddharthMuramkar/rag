import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InlineMagicAuthForm } from "./InlineMagicAuthForm";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("InlineMagicAuthForm", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("renders a 16px anti-zoom email input, validates client-side, and contains zero WorkOS AuthKit copy", async () => {
    const { container } = render(<InlineMagicAuthForm />);
    expect(container.textContent).not.toMatch(/WorkOS AuthKit/i);

    const emailInput = screen.getByLabelText("Email address");
    expect(emailInput.className).toContain("text-[16px]");
    expect(emailInput).toHaveAttribute("enterkeyhint", "send");

    fireEvent.change(emailInput, { target: { value: "bad-email" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue with Email/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Enter a valid email address/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders a single transparent autoComplete='one-time-code' overlay input over 6 visual cells, pastes 6 digits, auto-verifies, and navigates", async () => {
    const onNavigate = vi.fn();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, redirectTo: "/learn/valuation" }));

    render(<InlineMagicAuthForm returnTo="/learn/valuation" onNavigate={onNavigate} />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "Learner@Example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Continue with Email/i }));

    await waitFor(() => {
      expect(screen.getByText("learner@example.com")).toBeInTheDocument();
    });

    const otpInput = screen.getByLabelText("Enter 6-digit verification code");
    expect(otpInput).toHaveAttribute("autocomplete", "one-time-code");
    expect(otpInput).toHaveAttribute("inputmode", "numeric");
    expect(otpInput.className).toContain("text-[16px]");
    expect(screen.getByTestId("otp-cell-0").className).toContain("min-h-[52px]");
    expect(screen.getByTestId("otp-cell-5")).toBeInTheDocument();

    fireEvent.paste(otpInput, {
      clipboardData: {
        getData: () => "482 910",
      },
    });

    expect(screen.getByTestId("otp-cell-0")).toHaveTextContent("4");
    expect(screen.getByTestId("otp-cell-5")).toHaveTextContent("0");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "/api/auth/magic-auth/verify",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            email: "learner@example.com",
            code: "482910",
            returnTo: "/learn/valuation",
          }),
        }),
      );
    });

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith("/learn/valuation");
    });
    expect(screen.getByText(/Verified — opening your lessons…/i)).toBeInTheDocument();
  });

  it("handles WKWebView native onInput QuickType AutoFill writes and inline error recovery", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(
        jsonResponse(
          {
            code: "invalid_code",
            message: "That 6-digit code isn’t valid or has expired.",
          },
          401,
        ),
      );

    render(<InlineMagicAuthForm />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "student@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Continue with Email/i }));

    const otpInput = (await screen.findByLabelText(
      "Enter 6-digit verification code",
    )) as HTMLInputElement;

    // Partial typing renders digits in visual cells
    fireEvent.change(otpInput, { target: { value: "12" } });
    expect(screen.getByTestId("otp-cell-0")).toHaveTextContent("1");
    expect(screen.getByTestId("otp-cell-1")).toHaveTextContent("2");
    expect(screen.getByTestId("otp-cell-2")).toHaveTextContent("");

    // Simulate WKWebView iOS QuickType AutoFill directly setting input.value + firing `input`
    fireEvent.input(otpInput, { target: { value: "000000" } });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /isn’t valid or has expired/i,
    );
    expect(screen.getByText("student@example.com")).toBeInTheDocument();

    // Clicking "Change" returns to email step with email preserved
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByLabelText("Email address")).toHaveValue("student@example.com");
  });

  it("enforces 30s resend cooldown and allows requesting a fresh code afterwards", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    render(<InlineMagicAuthForm />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "student@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Continue with Email/i }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const cooldownButton = screen.getByRole("button", { name: /Resend in 30s/i });
    expect(cooldownButton).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    const resendButton = screen.getByRole("button", { name: /Resend code/i });
    expect(resendButton).toBeEnabled();

    fireEvent.click(resendButton);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/Fresh 6-digit code sent/i)).toBeInTheDocument();
  });

  it("navigates immediately when server returns offlineBypass", async () => {
    const onNavigate = vi.fn();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ok: true, offlineBypass: true, redirectTo: "/learn/accounting" }),
    );

    render(<InlineMagicAuthForm returnTo="/learn/accounting" onNavigate={onNavigate} />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "offline@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Continue with Email/i }));

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith("/learn/accounting");
    });
    expect(screen.queryByLabelText("Enter 6-digit verification code")).toBeNull();
  });
});

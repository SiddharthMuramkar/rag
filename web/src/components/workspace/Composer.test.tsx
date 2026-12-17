import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Composer, STILL_CONFUSED_LABEL } from "./Composer";

describe("Composer", () => {
  it("renders a floating .lg-glass capsule with accessible textarea, disabled Send button, and zero keyboard-shortcut clutter", () => {
    render(<Composer onSend={vi.fn()} />);

    const form = screen.getByRole("form", { name: "Ask a question" });
    expect(form.className).toContain("lg-glass");

    const input = screen.getByRole("textbox", { name: "Ask a question" });
    expect(input.tagName).toBe("TEXTAREA");
    expect(input).toHaveAttribute("name", "question");
    expect(input).toHaveAttribute("maxlength", "2000");
    expect(input).toHaveAttribute("placeholder", "Ask a question about this step…");
    expect(input).toHaveValue("");

    // No noisy permanent scope strip or keyboard helper text
    expect(screen.queryByText(/Scope: All 7 courses/i)).toBeNull();
    expect(screen.queryByText(/Enter to send/i)).toBeNull();
    expect(STILL_CONFUSED_LABEL).toBe("I don't understand — show a simpler visual");

    const sendButton = screen.getByRole("button", { name: "Send" });
    expect(sendButton).toHaveAttribute("type", "submit");
    expect(sendButton).toBeDisabled();
  });

  it("renders optional scopeSummary only when explicitly provided", () => {
    render(<Composer onSend={vi.fn()} scopeSummary="Valuation · Slides" />);
    expect(screen.getByText("Valuation · Slides")).toBeInTheDocument();
  });

  it("keeps Send disabled and ignores submission when input is empty or whitespace-only", () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);

    const form = screen.getByRole("form", { name: "Ask a question" });
    const input = screen.getByRole("textbox", { name: "Ask a question" });
    const sendButton = screen.getByRole("button", { name: "Send" });

    expect(sendButton).toBeDisabled();
    fireEvent.submit(form);
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "   \n\t  " } });
    expect(sendButton).toBeDisabled();
    fireEvent.submit(form);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue("   \n\t  ");
  });

  it("enables Send when typing, submits trimmed text on click, and clears the draft", () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);

    const input = screen.getByRole("textbox", { name: "Ask a question" });
    const sendButton = screen.getByRole("button", { name: "Send" });

    expect(sendButton).toBeDisabled();
    fireEvent.change(input, { target: { value: "  What is free cash flow?  " } });
    expect(sendButton).toBeEnabled();

    fireEvent.click(sendButton);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("What is free cash flow?");
    expect(input).toHaveValue("");
    expect(sendButton).toBeDisabled();
  });

  it("submits trimmed text and clears the draft on Enter", () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);

    const input = screen.getByRole("textbox", { name: "Ask a question" });
    fireEvent.change(input, { target: { value: "  How do I compute free cash flow?  \n" } });

    const enterEvent = createEvent.keyDown(input, { key: "Enter" });
    fireEvent(input, enterEvent);

    expect(enterEvent.defaultPrevented).toBe(true);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("How do I compute free cash flow?");
    expect(input).toHaveValue("");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("does not submit on Shift+Enter and preserves the draft", () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);

    const input = screen.getByRole("textbox", { name: "Ask a question" });
    fireEvent.change(input, { target: { value: "Line one" } });

    const shiftEnterEvent = createEvent.keyDown(input, { key: "Enter", shiftKey: true });
    fireEvent(input, shiftEnterEvent);

    expect(shiftEnterEvent.defaultPrevented).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue("Line one");
  });

  it("does not submit on Enter when IME composition is active", () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);

    const input = screen.getByRole("textbox", { name: "Ask a question" });
    fireEvent.change(input, { target: { value: "資本コスト" } });

    const composingEvent = createEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent(input, composingEvent);

    expect(composingEvent.defaultPrevented).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue("資本コスト");
  });

  it("seeds the textarea with initialDraft and enables submit immediately", () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} initialDraft="  Explain terminal value in DCF  " />);

    const input = screen.getByRole("textbox", { name: "Ask a question" });
    const sendButton = screen.getByRole("button", { name: "Send" });

    expect(input).toHaveValue("  Explain terminal value in DCF  ");
    expect(sendButton).toBeEnabled();

    fireEvent.click(sendButton);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("Explain terminal value in DCF");
    expect(input).toHaveValue("");
    expect(sendButton).toBeDisabled();
  });

  it("treats null and whitespace-only initialDraft safely", () => {
    const { rerender } = render(<Composer onSend={vi.fn()} initialDraft={null} />);
    expect(screen.getByRole("textbox", { name: "Ask a question" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

    rerender(<Composer key="ws" onSend={vi.fn()} initialDraft="   " />);
    expect(screen.getByRole("textbox", { name: "Ask a question" })).toHaveValue("   ");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("switches placeholder calmly to Tutor is replying… when busy is true", () => {
    const { rerender } = render(<Composer onSend={vi.fn()} busy={false} />);
    const input = screen.getByRole("textbox", { name: "Ask a question" });
    expect(input).toHaveAttribute("placeholder", "Ask a question about this step…");

    rerender(<Composer onSend={vi.fn()} busy={true} />);
    expect(input).toHaveAttribute("placeholder", "Tutor is replying…");
  });

  it("keeps the draft but sends nothing while sending is blocked, and says why", () => {
    const onSend = vi.fn();
    const { rerender } = render(<Composer onSend={onSend} sendBlocked="This lesson is locked" />);
    const input = screen.getByRole("textbox", { name: "Ask a question" });
    const sendButton = screen.getByRole("button", { name: "Send" });

    fireEvent.change(input, { target: { value: "Teach me anyway" } });
    expect(sendButton).toBeDisabled();
    fireEvent.submit(screen.getByRole("form", { name: "Ask a question" }));
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue("Teach me anyway");
    expect(screen.getByText("This lesson is locked")).toBeInTheDocument();
    expect(input).toHaveAccessibleDescription("This lesson is locked");

    // Unblocked, the draft that was kept can be sent.
    rerender(<Composer onSend={onSend} sendBlocked={null} />);
    expect(input).not.toHaveAttribute("aria-describedby");
    fireEvent.click(sendButton);
    expect(onSend).toHaveBeenCalledWith("Teach me anyway");
  });
});

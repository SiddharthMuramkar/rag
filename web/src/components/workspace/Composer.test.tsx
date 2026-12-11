import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Composer, STILL_CONFUSED_LABEL } from "./Composer";

describe("Composer", () => {
  it("renders the question form, labeled textarea, default scope, and disabled Send button", () => {
    render(<Composer onSend={vi.fn()} />);

    expect(screen.getByRole("form", { name: "Ask a question" })).toBeInTheDocument();

    const input = screen.getByLabelText("Ask the course");
    expect(input.tagName).toBe("TEXTAREA");
    expect(input).toHaveAttribute("id", "question-input");
    expect(input).toHaveAttribute("name", "question");
    expect(input).toHaveAttribute("maxlength", "2000");
    expect(input).toHaveValue("");

    expect(screen.getByText("Scope: All 7 courses")).toBeInTheDocument();
    expect(screen.getByText("Enter to send · Shift+Enter newline")).toBeInTheDocument();

    const sendButton = screen.getByRole("button", { name: "Send" });
    expect(sendButton).toHaveAttribute("type", "submit");
    expect(sendButton).toBeDisabled();
  });

  it("renders a custom scopeSummary instead of the default scope", () => {
    render(<Composer onSend={vi.fn()} scopeSummary="Scope: Valuation · Slides" />);

    expect(screen.getByText("Scope: Valuation · Slides")).toBeInTheDocument();
    expect(screen.queryByText("Scope: All 7 courses")).toBeNull();
  });

  it("keeps Send disabled and ignores submission when input is empty or whitespace-only", () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);

    const form = screen.getByRole("form", { name: "Ask a question" });
    const input = screen.getByLabelText("Ask the course");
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

    const input = screen.getByLabelText("Ask the course");
    const sendButton = screen.getByRole("button", { name: "Send" });

    expect(sendButton).toBeDisabled();
    fireEvent.change(input, { target: { value: "  What is WACC?  " } });
    expect(sendButton).toBeEnabled();

    fireEvent.click(sendButton);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("What is WACC?");
    expect(input).toHaveValue("");
    expect(sendButton).toBeDisabled();
  });

  it("submits trimmed text and clears the draft on Enter", () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);

    const input = screen.getByLabelText("Ask the course");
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

    const input = screen.getByLabelText("Ask the course");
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

    const input = screen.getByLabelText("Ask the course");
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

    const input = screen.getByLabelText("Ask the course");
    const sendButton = screen.getByRole("button", { name: "Send" });

    expect(input).toHaveValue("  Explain terminal value in DCF  ");
    expect(sendButton).toBeEnabled();

    fireEvent.click(sendButton);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("Explain terminal value in DCF");
    expect(input).toHaveValue("");
    expect(sendButton).toBeDisabled();
  });

  it("treats null initialDraft as an empty draft", () => {
    render(<Composer onSend={vi.fn()} initialDraft={null} />);

    expect(screen.getByLabelText("Ask the course")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("keeps Send disabled when initialDraft is whitespace-only", () => {
    render(<Composer onSend={vi.fn()} initialDraft="   " />);

    expect(screen.getByLabelText("Ask the course")).toHaveValue("   ");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("displays the Streaming… status hint when busy is true", () => {
    const onSend = vi.fn();
    const { rerender } = render(<Composer onSend={onSend} busy={false} />);

    expect(screen.getByText("Enter to send · Shift+Enter newline")).toBeInTheDocument();
    expect(screen.queryByText("Streaming…")).toBeNull();

    rerender(<Composer onSend={onSend} busy={true} />);

    expect(screen.getByText("Streaming…")).toBeInTheDocument();
    expect(screen.queryByText("Enter to send · Shift+Enter newline")).toBeNull();
  });

  it("offers \"I don't understand\" only when it is given something to ask, as one click that sends no typed text", () => {
    const onSend = vi.fn();
    const onStillConfused = vi.fn();
    const { rerender } = render(<Composer onSend={onSend} />);
    expect(screen.queryByTestId("composer-still-confused-btn")).toBeNull();

    rerender(<Composer onSend={onSend} onStillConfused={onStillConfused} />);
    const button = screen.getByTestId("composer-still-confused-btn");
    expect(STILL_CONFUSED_LABEL).toBe("I don't understand — show a simpler visual");
    expect(button).toHaveAccessibleName(STILL_CONFUSED_LABEL);
    // Not the form's submit: Enter in the box still sends the question, never this.
    expect(button).toHaveAttribute("type", "button");

    const input = screen.getByLabelText("Ask the course");
    fireEvent.change(input, { target: { value: "A half-typed question" } });
    fireEvent.click(button);
    expect(onStillConfused).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue("A half-typed question");
  });

  it("turns \"I don't understand\" off while the tutor is streaming", () => {
    const onStillConfused = vi.fn();
    const { rerender } = render(<Composer onSend={vi.fn()} onStillConfused={onStillConfused} busy />);
    const button = screen.getByTestId("composer-still-confused-btn");
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onStillConfused).not.toHaveBeenCalled();

    rerender(<Composer onSend={vi.fn()} onStillConfused={onStillConfused} busy={false} />);
    expect(button).toBeEnabled();
  });

  it("keeps the draft but sends nothing while sending is blocked, and says why", () => {
    const onSend = vi.fn();
    const { rerender } = render(<Composer onSend={onSend} sendBlocked="This lesson is locked" />);
    const input = screen.getByLabelText("Ask the course");
    const sendButton = screen.getByRole("button", { name: "Send" });

    fireEvent.change(input, { target: { value: "Teach me anyway" } });
    expect(sendButton).toBeDisabled();
    fireEvent.submit(screen.getByRole("form", { name: "Ask a question" }));
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue("Teach me anyway");
    // The reason takes the keyboard hint's place and describes the box.
    expect(screen.getByText("This lesson is locked")).toBeInTheDocument();
    expect(screen.queryByText("Enter to send · Shift+Enter newline")).toBeNull();
    expect(input).toHaveAccessibleDescription("This lesson is locked");

    // Unblocked, the draft that was kept can be sent.
    rerender(<Composer onSend={onSend} sendBlocked={null} />);
    expect(input).not.toHaveAttribute("aria-describedby");
    fireEvent.click(sendButton);
    expect(onSend).toHaveBeenCalledWith("Teach me anyway");
  });
});

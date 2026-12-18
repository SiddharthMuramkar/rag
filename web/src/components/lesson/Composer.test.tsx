import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { COMPOSER } from "@/copy/lesson";
import { assertNoJargon } from "@/test/assertNoJargon";
import { Composer } from "./Composer";

function setup(busy = false, onSend = vi.fn()) {
  const utils = render(<Composer onSend={onSend} busy={busy} />);
  const box = screen.getByPlaceholderText(COMPOSER.placeholder) as HTMLTextAreaElement;
  return { ...utils, box, onSend };
}

describe("Composer", () => {
  it("shows the plain placeholder and passes the jargon check", () => {
    const { container } = setup();
    expect(screen.getByRole("form", { name: COMPOSER.formLabel })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: COMPOSER.send })).toBeDisabled();
    assertNoJargon(container);
  });

  it("sends on Enter with the trimmed text and clears the box", () => {
    const { box, onSend } = setup();
    fireEvent.change(box, { target: { value: "  What is net income?  " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("What is net income?");
    expect(box.value).toBe("");
  });

  it("does not send on Shift+Enter (a new line)", () => {
    const { box, onSend } = setup();
    fireEvent.change(box, { target: { value: "First line" } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
    expect(box.value).toBe("First line");
  });

  it("ignores Enter while an input method is composing", () => {
    const { box, onSend } = setup();
    fireEvent.change(box, { target: { value: "かいけい" } });
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    fireEvent.keyDown(box, { key: "Enter", keyCode: 229 });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("the Send button takes the same path as Enter", () => {
    const { box, onSend } = setup();
    fireEvent.change(box, { target: { value: "Why do expenses matter?" } });
    fireEvent.click(screen.getByRole("button", { name: COMPOSER.send }));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("Why do expenses matter?");
  });

  it("blocks a double send until the first one settles", () => {
    let resolve: () => void = () => {};
    const onSend = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    const { box } = setup(false, onSend);
    fireEvent.change(box, { target: { value: "First question" } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.change(box, { target: { value: "Second question" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledTimes(1);
    resolve();
  });

  it("shows Thinking… and refuses to send while busy", () => {
    const { box, onSend, container } = setup(true);
    expect(screen.getByRole("status")).toHaveTextContent(COMPOSER.thinking);
    fireEvent.change(box, { target: { value: "Another question" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: COMPOSER.send })).toBeDisabled();
    assertNoJargon(container);
  });

  it("does not send blank text", () => {
    const { box, onSend } = setup();
    fireEvent.change(box, { target: { value: "   " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
  });
});

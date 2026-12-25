import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AskBar, type AskBarProps } from "@/components/player/AskBar";
import type { Asking } from "@/components/player/useAsking";
import { PLAYER } from "@/copy/player";
import { assertNoJargon } from "@/test/assertNoJargon";

interface SetupOptions {
  asking?: Asking | null;
  unsaved?: boolean;
  step?: AskBarProps["step"];
  ready?: boolean;
  onNext?: AskBarProps["onNext"];
  ask?: ReturnType<typeof vi.fn>;
}

function setup(opts: SetupOptions = {}) {
  const ask = opts.ask ?? vi.fn(() => true);
  const onNext = opts.onNext === undefined ? vi.fn() : opts.onNext;
  const room: AskBarProps["room"] = {
    asking: opts.asking ?? null,
    ask: ask as AskBarProps["room"]["ask"],
    unsaved: opts.unsaved ?? false,
  };
  const utils = render(
    <AskBar
      room={room}
      step={opts.step ?? 1}
      ready={opts.ready ?? false}
      onNext={onNext}
    />,
  );
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: PLAYER.ask });
  return { ...utils, box, ask, onNext };
}

beforeEach(() => {
  window.sessionStorage.clear();
});

describe("AskBar (Liquid Glass actions & composer)", () => {
  it("renders the glass wrapper, plain copy, quick chips, Continue, and passes jargon checks", () => {
    const { container, box } = setup();
    const root = container.querySelector(".pl-bar");
    expect(root).toBeInTheDocument();
    expect(container.querySelector("form.lg-glass")).toBeInTheDocument();
    expect(box).toHaveAttribute("placeholder", PLAYER.ask);
    expect(box).toHaveAttribute("maxlength", "2000");
    expect(box.style.unicodeBidi).toBe("plaintext");

    const sendBtn = screen.getByRole("button", { name: PLAYER.send });
    expect(sendBtn).toHaveAttribute("aria-disabled", "true");
    expect(sendBtn).not.toBeDisabled();

    expect(screen.getByRole("button", { name: PLAYER.simpler })).toHaveClass("lg-btn-glass");
    expect(screen.getByRole("button", { name: PLAYER.example })).toHaveClass("lg-btn-glass");

    const nextBtn = screen.getByRole("button", { name: PLAYER.next });
    expect(nextBtn).toHaveAttribute("data-ready", "false");
    expect(nextBtn).toHaveClass("lg-btn-glass");

    assertNoJargon(container);
  });

  it("promotes Continue to the primary glass pill when ready is true", () => {
    setup({ ready: true });
    const nextBtn = screen.getByRole("button", { name: PLAYER.next });
    expect(nextBtn).toHaveAttribute("data-ready", "true");
    expect(nextBtn).toHaveClass("lg-btn-primary");
  });

  it("sends on Enter with the trimmed text and clears the box", () => {
    const { box, ask } = setup();
    fireEvent.change(box, { target: { value: "  What is net income?  " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith("ask", "What is net income?");
    expect(box.value).toBe("");
  });

  it("keeps typed text in the box when room.ask returns false", () => {
    const ask = vi.fn(() => false);
    const { box } = setup({ ask });
    fireEvent.change(box, { target: { value: "Wait — keep this draft" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(ask).toHaveBeenCalledWith("ask", "Wait — keep this draft");
    expect(box.value).toBe("Wait — keep this draft");
  });

  it("does not send on Shift+Enter (a new line)", () => {
    const { box, ask } = setup();
    fireEvent.change(box, { target: { value: "First line" } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(ask).not.toHaveBeenCalled();
    expect(box.value).toBe("First line");
  });

  it("ignores Enter while an input method is composing", () => {
    const { box, ask } = setup();
    fireEvent.change(box, { target: { value: "かいけい" } });
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    fireEvent.keyDown(box, { key: "Enter", keyCode: 229 });
    expect(ask).not.toHaveBeenCalled();
  });

  it("the Send button takes the same path as Enter", () => {
    const { box, ask } = setup();
    const sendBtn = screen.getByRole("button", { name: PLAYER.send });
    fireEvent.change(box, { target: { value: "Why do expenses matter?" } });
    expect(sendBtn).toHaveAttribute("aria-disabled", "false");
    expect(sendBtn).toHaveClass("lg-btn-primary");
    fireEvent.click(sendBtn);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith("ask", "Why do expenses matter?");
    expect(box.value).toBe("");
  });

  it("does not send blank text", () => {
    const { box, ask } = setup();
    fireEvent.change(box, { target: { value: "   " } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: PLAYER.send }));
    expect(ask).not.toHaveBeenCalled();
  });

  it("fires simpler and example chips and passes the .pl-bar element to Continue", () => {
    const { container, ask, onNext } = setup();
    fireEvent.click(screen.getByRole("button", { name: PLAYER.simpler }));
    fireEvent.click(screen.getByRole("button", { name: PLAYER.example }));
    expect(ask).toHaveBeenNthCalledWith(1, "simpler");
    expect(ask).toHaveBeenNthCalledWith(2, "example");

    fireEvent.click(screen.getByRole("button", { name: PLAYER.next }));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledWith(container.querySelector(".pl-bar"));
  });

  it("blocks sending and quick chips via aria-disabled while busy, but NEVER blocks Continue", () => {
    const asking: Asking = {
      id: "t1",
      step: 1,
      question: "Why?",
      say: [],
      status: PLAYER.thinking,
    };
    const { box, ask, onNext, container } = setup({ asking, step: 1 });
    expect(container.querySelector("form")).toHaveAttribute("aria-busy", "true");

    const sendBtn = screen.getByRole("button", { name: PLAYER.send });
    const simplerBtn = screen.getByRole("button", { name: PLAYER.simpler });
    const exampleBtn = screen.getByRole("button", { name: PLAYER.example });
    const nextBtn = screen.getByRole("button", { name: PLAYER.next });

    expect(sendBtn).toHaveAttribute("aria-disabled", "true");
    expect(simplerBtn).toHaveAttribute("aria-disabled", "true");
    expect(exampleBtn).toHaveAttribute("aria-disabled", "true");
    expect(nextBtn).not.toHaveAttribute("aria-disabled", "true");
    expect(nextBtn).not.toBeDisabled();

    fireEvent.change(box, { target: { value: "Another question" } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.click(sendBtn);
    fireEvent.click(simplerBtn);
    fireEvent.click(exampleBtn);
    expect(ask).not.toHaveBeenCalled();

    // Same step shows thinking inside Thread, not duplicated in AskBar.
    expect(screen.queryByText(PLAYER.answeringOn(1))).not.toBeInTheDocument();

    // Continue still works while busy.
    fireEvent.click(nextBtn);
    expect(onNext).toHaveBeenCalledTimes(1);
    assertNoJargon(container);
  });

  it("shows cross-step answering and parked notices, and keeps parked questions actionable", () => {
    const busyOtherStep: Asking = {
      id: "t2",
      step: 1,
      question: "Why?",
      say: [],
      status: PLAYER.thinking,
    };
    const first = setup({ asking: busyOtherStep, step: 2 });
    expect(screen.getByRole("status")).toHaveTextContent(PLAYER.answeringOn(1));
    assertNoJargon(first.container);
    first.unmount();

    const parkedOtherStep: Asking = {
      id: "t3",
      step: 1,
      question: "Why?",
      say: [],
      status: PLAYER.waitsForSignIn,
      parked: true,
    };
    const ask = vi.fn(() => false);
    const second = setup({ asking: parkedOtherStep, step: 2, ask });
    expect(screen.getByRole("status")).toHaveTextContent(PLAYER.parkedOn(1));
    fireEvent.change(second.box, { target: { value: "Follow-up" } });
    fireEvent.keyDown(second.box, { key: "Enter" });
    expect(ask).toHaveBeenCalledWith("ask", "Follow-up");
    expect(second.box.value).toBe("Follow-up");
    assertNoJargon(second.container);
  });

  it("shows the unsaved notice and hides chips/Continue when onNext is null", () => {
    const { container } = setup({ onNext: null, unsaved: true });
    expect(screen.queryByRole("button", { name: PLAYER.next })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: PLAYER.simpler })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: PLAYER.example })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: PLAYER.ask })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(PLAYER.notSaved);
    assertNoJargon(container);
  });

  it("keeps a half-typed draft in sessionStorage across remounts", () => {
    const first = setup();
    fireEvent.change(first.box, { target: { value: "What if receivables double?" } });
    first.unmount();

    const second = setup();
    expect(second.box.value).toBe("What if receivables double?");
  });
});

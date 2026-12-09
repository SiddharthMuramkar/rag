import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StarterGallery } from "./StarterGallery";
import { STARTER_PROMPTS } from "./prompts";

describe("StarterGallery", () => {
  it("shows the six starter prompts", () => {
    render(<StarterGallery onPick={() => undefined} />);
    expect(STARTER_PROMPTS).toHaveLength(6);
    for (const starter of STARTER_PROMPTS) {
      expect(screen.getByText(starter.prompt)).toBeInTheDocument();
    }
  });

  it("sends the clicked prompt", () => {
    const onPick = vi.fn();
    render(<StarterGallery onPick={onPick} />);
    const card = STARTER_PROMPTS.find((starter) => starter.id === "corporate-life-cycle");
    if (!card) throw new Error("missing starter prompt");
    fireEvent.click(screen.getByText(card.prompt).closest("button") as HTMLButtonElement);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(card.prompt);
  });
});

import { fireEvent, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { loadLesson } from "@/lib/lessons";
import { SceneView } from "./SceneView";

describe("a lesson picture before the page can measure itself", () => {
  it("arrives drawn for a narrow and a wide space, then keeps one drawing", async () => {
    const { scene } = (await loadLesson("1_01_financial_statements_overview"))!.steps[0];
    const sent = document.createElement("div");
    sent.innerHTML = renderToString(<SceneView scene={scene} />);
    const drawings = [...sent.querySelectorAll(".scene-first > [data-fit]")];
    expect(drawings.map((d) => d.getAttribute("data-fit"))).toEqual(["narrow", "wide"]);
    for (const drawing of drawings) expect(drawing).toHaveTextContent("$83,000");

    const { container } = render(<SceneView scene={scene} />);
    expect(container.querySelector(".scene-first")).toBeNull();
    expect(container.querySelector(".scene-canvas")).toHaveTextContent(/^[^]*\$83,000[^]*$/);
    expect(container.querySelector(".scene-canvas")!.textContent!.match(/\$83,000/g)).toHaveLength(1);
  });
});

describe("screen reader behavior for sliders and takeaways", () => {
  it("gives sliders formatted aria-valuetext with units and speaks the takeaway once after the slider rests", async () => {
    const { scene } = (await loadLesson("1_00_preview"))!.steps[0];
    const { container } = render(<SceneView scene={scene} />);
    const slider = container.querySelector<HTMLInputElement>('input[type="range"]')!;
    const caption = container.querySelector<HTMLElement>(".scene-say")!;
    const live = container.querySelector<HTMLElement>('[aria-live="polite"]')!;

    expect(slider.getAttribute("aria-valuetext")).toBe("$30,000");
    expect(caption.getAttribute("aria-live")).toBeNull();
    expect(live.textContent).toBe("");

    // While dragging, the visible caption follows immediately and the live region stays quiet.
    fireEvent.change(slider, { target: { value: "50000" } });
    expect(slider.getAttribute("aria-valuetext")).toBe("$50,000");
    expect(live.textContent).toBe("");

    fireEvent.change(slider, { target: { value: "80000" } });
    expect(slider.getAttribute("aria-valuetext")).toBe("$80,000");
    expect(caption.textContent).toContain("$150,000");
    expect(live.textContent).toBe("");

    // Once the slider rests, the live region announces the settled takeaway once.
    fireEvent.pointerUp(slider);
    expect(live.textContent).toBe(caption.textContent);
    expect(live.textContent).toContain("$150,000");

    // Dragging again stays quiet until keyUp settles it.
    const previous = live.textContent;
    fireEvent.change(slider, { target: { value: "10000" } });
    expect(live.textContent).toBe(previous);
    fireEvent.keyUp(slider);
    expect(live.textContent).toBe(caption.textContent);
    expect(live.textContent).not.toBe(previous);
  });
});

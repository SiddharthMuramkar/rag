import { render } from "@testing-library/react";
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

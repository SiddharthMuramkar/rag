import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { assertNoJargon, findJargonInDom } from "./assertNoJargon";

function messageOf(fn: () => void): string {
  try {
    fn();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected assertNoJargon to throw");
}

describe("assertNoJargon", () => {
  it("passes plain chrome and plain course text", () => {
    const { container } = render(
      <div>
        <nav aria-label="Main">
          <a href="#lessons">Lessons</a>
        </nav>
        <p>Step 3 of 8</p>
        <section data-course-content>
          <p>The project beat the hurdle rate. This session covers cash flow.</p>
        </section>
      </div>,
    );
    expect(() => assertNoJargon(container)).not.toThrow();
  });

  it("checks chrome text against system and chrome tiers", () => {
    const { container } = render(<button type="button">Next session</button>);
    const message = messageOf(() => assertNoJargon(container));
    expect(message).toContain('[chrome:session] "session" in text of <button>');
    expect(message).toContain("Found 1 jargon term(s)");
  });

  it("checks course content against the system tier only", () => {
    const { container } = render(
      <article data-course-content>
        <div>
          <p>Each session has a beat.</p>
          <p>Open the widget.</p>
        </div>
      </article>,
    );
    const found = findJargonInDom(container);
    expect(found.map(({ hit }) => hit.id)).toEqual(["widget"]);
  });

  it("checks the text-bearing attributes with the right tier", () => {
    const { container } = render(
      <div>
        <button type="button" aria-label="Open session list" />
        {/* eslint-disable-next-line @next/next/no-img-element -- plain DOM fixture */}
        <img alt="widget preview" src="data:," />
        <input placeholder="Enter to send" />
        <div aria-description="JSON field" />
        <div role="slider" aria-valuetext="Split 40%" aria-valuenow={40} title="Turn 3" />
        <span data-course-content title="Session 2 recap" aria-label="ragbot" />
      </div>,
    );
    const found = findJargonInDom(container).map(({ hit, where }) => `${hit.id}@${where}`);
    expect(found).toEqual([
      "session@aria-label of <button>",
      "widget@alt of <img>",
      "enter-to-send@placeholder of <input>",
      "json@aria-description of <div>",
      "turn-n@title of <div role=\"slider\">",
      "split-percent@aria-valuetext of <div role=\"slider\">",
      "ragbot@aria-label of <span>",
    ]);
  });

  it("joins adjacent text nodes so split React text is still caught", () => {
    const turn = 4;
    const { container } = render(<p>Turn {turn}</p>);
    expect(findJargonInDom(container).map(({ hit }) => hit.match)).toEqual(["Turn 4"]);
  });

  it("does not join text across element boundaries", () => {
    const { container } = render(
      <p>
        call<strong>_id</strong>
      </p>,
    );
    expect(findJargonInDom(container)).toEqual([]);
  });

  it("ignores script, style, noscript and template content", () => {
    const { container } = render(
      <div>
        <script>{"window.widget = 1"}</script>
        <style>{".session { color: red }"}</style>
        <noscript>Enable the SDK</noscript>
        <template>
          <p>ragbot</p>
        </template>
        <p>Lessons</p>
      </div>,
    );
    expect(() => assertNoJargon(container)).not.toThrow();
  });

  it("lists every hit in one error", () => {
    const { container } = render(
      <div>
        <h2>Studio</h2>
        <p>Powered by RAG and an LLM</p>
      </div>,
    );
    const message = messageOf(() => assertNoJargon(container));
    expect(message).toContain("Found 3 jargon term(s)");
    expect(message).toContain("[system:rag]");
    expect(message).toContain("[system:llm]");
    expect(message).toContain("[chrome:studio]");
  });

  it("honours the allow list by rule id or matched word", () => {
    const { container } = render(
      <div>
        <p>Next session</p>
        <p>Valuation Studio</p>
      </div>,
    );
    expect(() => assertNoJargon(container, { allow: ["session", "STUDIO"] })).not.toThrow();
    expect(() => assertNoJargon(container, { allow: ["session"] })).toThrow(/studio/);
  });

  it("checks attributes on the container itself and skips whitespace-only text", () => {
    const container = document.createElement("div");
    container.setAttribute("aria-label", "Ledger");
    container.appendChild(document.createTextNode("   "));
    expect(findJargonInDom(container).map(({ hit }) => hit.id)).toEqual(["ledger"]);
  });
});

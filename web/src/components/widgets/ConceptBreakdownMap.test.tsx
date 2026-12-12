import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LessonWidgetProvider } from "@/components/studio/WidgetInteractionBar";
import {
  REPORT_SUMMARY_MAX_CHARS,
  WidgetInteractionEventSchema,
  type ConceptBreakdownMapProps,
  type ConceptMapEdge,
  type ConceptMapNode,
} from "@/lib/a2ui/schemas";
import {
  ConceptBreakdownMap,
  conceptMapModel,
  layoutConceptMap,
  placeLabels,
  ROLE_ACCENT,
  ROLE_LABEL,
  routeConceptMap,
  type Box,
  type EdgeRoute,
} from "./ConceptBreakdownMap";
import { WIDGET_GUIDES } from "./guides";

const props: ConceptBreakdownMapProps = {
  title: "What drives the cost of capital",
  centralConcept: "Cost of capital (WACC)",
  plainEnglishAnalogy:
    "Think of WACC like the average interest rate on a coffee shop funded by both your savings and a bank loan.",
  nodes: [
    { id: "equity", label: "Cost of equity", role: "input", plainExplanation: "What your own savings must earn to be worth the risk.", formulaSnippet: "Rf + β × ERP" },
    { id: "debt", label: "After-tax cost of debt", role: "input", plainExplanation: "The bank's rate, less the tax the interest saves.", formulaSnippet: "Kd × (1 − t)" },
    { id: "weights", label: "Market-value weights", role: "driver", plainExplanation: "How much of the shop each source funds." },
    { id: "wacc", label: "WACC", role: "output", plainExplanation: "The blended rate every project must beat." },
    { id: "book", label: "Book-value weights", role: "pitfall", plainExplanation: "Accounting values misstate today's mix." },
  ],
  edges: [
    { from: "equity", to: "wacc", relationship: "weighted by E/(D+E)" },
    { from: "debt", to: "wacc", relationship: "weighted by D/(D+E)" },
    { from: "weights", to: "wacc", relationship: "sets the blend" },
    { from: "book", to: "weights", relationship: "distorts" },
  ],
  tryThisPrompt: "Click the pitfall card and see which arrow it bends.",
  sourceChunkId: "slide-7",
};

const LESSON = { lessonId: "cf-03-cost-of-capital", stepId: "s1" };

function inLesson(ui: ReactElement) {
  return render(<LessonWidgetProvider value={LESSON}>{ui}</LessonWidgetProvider>);
}

/** A card's toggle button, by its accessible name ("WACC (what you get)"). */
const cardButton = (name: string) => screen.getByRole("button", { name });

const cardButtons = () => within(screen.getByRole("group", { name: "Concept cards" })).getAllByRole("button");

/** The arrows drawn highlighted, as "from->to". */
function highlightedArrows(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll("g[data-highlighted]"))
    .map((arrow) => `${arrow.getAttribute("data-from")}->${arrow.getAttribute("data-to")}`)
    .sort();
}

/** A card's SVG shape, in viewBox units. */
function cardShape(container: HTMLElement, id: string): Box {
  const rect = container.querySelector(`rect[data-card="${id}"]`);
  if (!rect) throw new Error(`no card ${id}`);
  const read = (name: string) => Number(rect.getAttribute(name));
  return { x: read("x"), y: read("y"), width: read("width"), height: read("height") };
}

function expectInsideViewBox(shape: Box, maxY = 260) {
  expect(shape.x).toBeGreaterThanOrEqual(0);
  expect(shape.y).toBeGreaterThanOrEqual(0);
  expect(shape.x + shape.width).toBeLessThanOrEqual(720);
  expect(shape.y + shape.height).toBeLessThanOrEqual(maxY);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ConceptBreakdownMap", () => {
  it("shows plain-English role labels, auto-previews the first card, renders all edge labels, and uses a calm analogy strip", () => {
    const { container } = render(<ConceptBreakdownMap {...props} />);
    expect(screen.getByRole("heading", { name: props.title })).toBeInTheDocument();
    expect(screen.getByText(props.centralConcept)).toBeInTheDocument();
    expect(container.querySelector("[data-category]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "How to read this visual" }));
    expect(container.querySelector("[data-how-to-read]")).toHaveTextContent(
      WIDGET_GUIDES.ConceptBreakdownMap.howToRead,
    );
    expect(screen.getByTestId("concept-analogy")).toHaveTextContent(props.plainEnglishAnalogy);
    expect(screen.getByTestId("concept-analogy")).not.toHaveTextContent("In everyday terms");
    expect(container.querySelector("[data-experiment]")).toHaveTextContent(props.tryThisPrompt ?? "");

    // Plain-English display labels; wire enum stays unchanged on data-role.
    expect(ROLE_LABEL).toEqual({
      input: "Starts here",
      driver: "How it works",
      output: "What you get",
      pitfall: "Common trap",
    });

    const svg = container.querySelector('svg[data-chart="concept-map"]');
    expect(svg).toHaveAttribute("viewBox", "0 0 720 260");
    expect(svg).toHaveAttribute("role", "img");
    expect(svg).toHaveClass("h-auto", "w-full");
    expect(svg).toHaveAttribute(
      "aria-label",
      "Concept map of Cost of capital (WACC), 5 cards: Cost of equity (starts here), After-tax cost of debt (starts here), " +
        "Market-value weights (how it works), WACC (what you get), Book-value weights (common trap). Arrows: Cost of equity leads to " +
        "WACC (weighted by E/(D+E)); After-tax cost of debt leads to WACC (weighted by D/(D+E)); Market-value weights " +
        "leads to WACC (sets the blend); Book-value weights leads to Market-value weights (distorts).",
    );
    expect(container.querySelectorAll('svg[data-chart="concept-map"] g[data-from]')).toHaveLength(4);
    // All 4 arrows have visible relationship pills: 1 active for auto-previewed cards[0], 3 ambient.
    expect(container.querySelectorAll("[data-edge-label]")).toHaveLength(4);
    expect(
      Array.from(container.querySelectorAll('[data-edge-label="active"]'), (label) => label.textContent),
    ).toEqual(["weighted by E/(D+E)"]);
    expect(
      Array.from(container.querySelectorAll('[data-edge-label="ambient"]'), (label) => label.textContent).sort(),
    ).toEqual(["distorts", "sets the blend", "weighted by D/(D+E)"]);

    // Every card is a toggle button in reading order; first card auto-previews on mount.
    expect(cardButtons().map((button) => button.getAttribute("aria-label"))).toEqual([
      "Cost of equity (starts here)",
      "After-tax cost of debt (starts here)",
      "Market-value weights (how it works)",
      "WACC (what you get)",
      "Book-value weights (common trap)",
    ]);
    cardButtons().forEach((button, index) => {
      expect(button).toHaveAttribute("type", "button");
      expect(button).toHaveAttribute("aria-pressed", index === 0 ? "true" : "false");
    });
    expect(cardButton("WACC (what you get)")).toHaveTextContent("What you getWACC");
    // Live detail panel for cards[0] immediately — zero dashed placeholder, zero premature interaction bar.
    const detail = screen.getByTestId("concept-detail");
    expect(detail.querySelector('[data-detail="equity"]')).not.toBeNull();
    expect(detail).toHaveTextContent("Starts hereCost of equityWhat your own savings must earn to be worth the risk.");
    expect(detail.querySelector(".border-dashed")).toBeNull();
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
    expect(screen.queryByText("slide-7")).toBeNull();
  });

  it("suppresses centralConcept subtitle when it duplicates or is contained inside the title", () => {
    const { rerender } = render(
      <ConceptBreakdownMap {...props} title="Why accounting exists" centralConcept="Why Accounting Exists" />,
    );
    expect(screen.getByRole("heading", { name: "Why accounting exists" })).toBeInTheDocument();
    expect(screen.queryByText("Why Accounting Exists")).toBeNull();

    rerender(
      <ConceptBreakdownMap {...props} title="Breaking down Cost of capital" centralConcept="Cost of capital" />,
    );
    expect(screen.getByRole("heading", { name: "Breaking down Cost of capital" })).toBeInTheDocument();
    expect(screen.queryByText("Cost of capital")).toBeNull();
  });

  it("lays the cards out in role layers, in the SPEC role colors, with each button over its shape", () => {
    const { container } = render(<ConceptBreakdownMap {...props} />);
    const shape = (id: string) => cardShape(container, id);
    // Inputs stacked on the left, the driver in the middle, the output on the right, the pitfall in a lane below.
    expect(shape("equity").x).toBe(shape("debt").x);
    expect(shape("equity").y + shape("equity").height).toBeLessThan(shape("debt").y);
    expect(shape("debt").x + shape("debt").width).toBeLessThan(shape("weights").x);
    expect(shape("weights").x + shape("weights").width).toBeLessThan(shape("wacc").x);
    const flowBottom = Math.max(...["equity", "debt", "weights", "wacc"].map((id) => shape(id).y + shape(id).height));
    expect(shape("book").y).toBeGreaterThan(flowBottom);
    for (const node of props.nodes) expectInsideViewBox(shape(node.id));

    // Emerald inputs, amber drivers, indigo outputs, rose pitfalls (dashed, so the role is not color alone).
    expect(ROLE_ACCENT).toEqual({ input: "cash", driver: "debt", output: "equity", pitfall: "risk" });
    for (const [id, accent] of [
      ["equity", "cash"],
      ["debt", "cash"],
      ["weights", "debt"],
      ["wacc", "equity"],
      ["book", "risk"],
    ] as const) {
      const rect = container.querySelector(`rect[data-card="${id}"]`);
      expect(rect).toHaveAttribute("fill", `var(--fin-${accent}-bg)`);
      expect(rect).toHaveAttribute("stroke", `var(--fin-${accent})`);
    }
    expect(container.querySelector('rect[data-card="book"]')).toHaveAttribute("stroke-dasharray", "6 4");
    expect(container.querySelector('rect[data-card="wacc"]')).not.toHaveAttribute("stroke-dasharray");

    for (const button of cardButtons()) {
      const box = shape(button.getAttribute("data-node") ?? "");
      expect(parseFloat(button.style.left)).toBeCloseTo((box.x / 720) * 100, 1);
      expect(parseFloat(button.style.top)).toBeCloseTo((box.y / 260) * 100, 1);
      expect(parseFloat(button.style.width)).toBeCloseTo((box.width / 720) * 100, 1);
      expect(parseFloat(button.style.height)).toBeCloseTo((box.height / 260) * 100, 1);
    }
  });

  it("selects a clicked card: pressed, its arrows highlighted with active pills while others stay ambient", () => {
    const { container } = render(<ConceptBreakdownMap {...props} />);
    const weights = cardButton("Market-value weights (how it works)");
    fireEvent.click(weights);
    expect(weights).toHaveAttribute("aria-pressed", "true");
    expect(highlightedArrows(container)).toEqual(["book->weights", "weights->wacc"]);
    expect(container.querySelector('g[data-from="weights"] path')).toHaveAttribute("stroke", "var(--fin-debt)");
    expect(container.querySelector('g[data-from="equity"] path')).toHaveAttribute("stroke", "var(--line)");
    expect(
      Array.from(container.querySelectorAll('[data-edge-label="active"]'), (label) => label.textContent).sort(),
    ).toEqual(["distorts", "sets the blend"]);
    expect(
      Array.from(container.querySelectorAll('[data-edge-label="ambient"]'), (label) => label.textContent).sort(),
    ).toEqual(["weighted by D/(D+E)", "weighted by E/(D+E)"]);
    // The selected card is outlined, its neighbours stay vivid and the rest fade.
    expect(container.querySelector('rect[data-card="weights"]')).toHaveAttribute("stroke-width", "3");
    expect(container.querySelector('rect[data-card="wacc"]')).toHaveAttribute("opacity", "1");
    expect(container.querySelector('rect[data-card="book"]')).toHaveAttribute("opacity", "1");
    expect(container.querySelector('rect[data-card="equity"]')).toHaveAttribute("opacity", "0.45");

    const detail = screen.getByTestId("concept-detail");
    expect(detail).toHaveAttribute("aria-live", "polite");
    expect(weights).toHaveAttribute("aria-controls", detail.id);
    expect(detail).toHaveTextContent("How it worksMarket-value weightsHow much of the shop each source funds.");
    expect(detail.querySelector("[data-formula-snippet]")).toBeNull();
    expect(within(detail).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Leads to WACC: sets the blend",
      "Comes from Book-value weights: distorts",
    ]);

    // Another card moves the selection, and shows its formula.
    const equity = cardButton("Cost of equity (starts here)");
    fireEvent.click(equity);
    expect(equity).toHaveAttribute("aria-pressed", "true");
    expect(weights).toHaveAttribute("aria-pressed", "false");
    expect(highlightedArrows(container)).toEqual(["equity->wacc"]);
    expect(container.querySelector('g[data-from="equity"] path')).toHaveAttribute("stroke", "var(--fin-cash)");
    expect(detail).toHaveTextContent("What your own savings must earn to be worth the risk.");
    expect(detail.querySelector("[data-formula-snippet]")).toHaveTextContent("Rf + β × ERP");
    expect(within(detail).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Leads to WACC: weighted by E/(D+E)",
    ]);
  });

  it("engages the auto-previewed first card on first click, then deselects on second click or Clear selection", () => {
    const { container } = render(<ConceptBreakdownMap {...props} />);
    const equity = cardButton("Cost of equity (starts here)");
    // Auto-previewed on mount: Clear selection is available, but no interaction bar yet.
    expect(equity).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
    expect(screen.getByRole("button", { name: "Clear selection" })).toBeEnabled();

    // First click on cards[0] engages it for sharing without toggling it off.
    fireEvent.click(equity);
    expect(equity).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector('[data-interaction-bar="stage_select"]')).not.toBeNull();

    // Second click clears to quiet 1-line hint with ambient edge labels.
    fireEvent.click(equity);
    expect(equity).toHaveAttribute("aria-pressed", "false");
    expect(highlightedArrows(container)).toEqual([]);
    expect(container.querySelectorAll('[data-edge-label="active"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-edge-label="ambient"]')).toHaveLength(4);
    expect(container.querySelector('rect[data-card="equity"]')).toHaveAttribute("opacity", "1");
    expect(screen.getByTestId("concept-detail")).toHaveTextContent(/^Select any card/);
    expect(screen.getByTestId("concept-detail").querySelector(".border-dashed")).toBeNull();
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear selection" })).toBeNull();

    // Clicking another card and using Clear selection hands focus back to the card.
    const wacc = cardButton("WACC (what you get)");
    fireEvent.click(wacc);
    expect(highlightedArrows(container)).toEqual(["debt->wacc", "equity->wacc", "weights->wacc"]);
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(wacc).toHaveAttribute("aria-pressed", "false");
    expect(wacc).toHaveFocus();
    expect(highlightedArrows(container)).toEqual([]);
    expect(screen.queryByRole("button", { name: "Clear selection" })).toBeNull();
  });

  it("toggles cards from the keyboard: Enter and Space select, a held key does not repeat, Escape clears", () => {
    render(<ConceptBreakdownMap {...props} />);
    const debt = cardButton("After-tax cost of debt (starts here)");
    debt.focus();
    expect(debt).toHaveFocus();
    const enter = createEvent.keyDown(debt, { key: "Enter" });
    fireEvent(debt, enter);
    // Handled on keydown with the browser's own click cancelled: one press, one toggle.
    expect(enter.defaultPrevented).toBe(true);
    expect(debt).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("concept-detail")).toHaveTextContent("The bank's rate, less the tax the interest saves.");
    expect(screen.getByTestId("concept-detail")).toHaveTextContent("Kd × (1 − t)");
    fireEvent.keyDown(debt, { key: "Enter", repeat: true });
    expect(debt).toHaveAttribute("aria-pressed", "true");

    const book = cardButton("Book-value weights (common trap)");
    book.focus();
    fireEvent.keyDown(book, { key: " " });
    expect(book).toHaveAttribute("aria-pressed", "true");
    expect(debt).toHaveAttribute("aria-pressed", "false");
    fireEvent.keyDown(book, { key: " " });
    expect(book).toHaveAttribute("aria-pressed", "false");

    fireEvent.keyDown(book, { key: "Enter" });
    expect(book).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(book, { key: "Escape" });
    expect(book).toHaveAttribute("aria-pressed", "false");
    expect(book).toHaveFocus();
    expect(screen.getByTestId("concept-detail")).toHaveTextContent(/^Select any card/);
  });

  it("shows no report and no share bar before any interaction, even inside a lesson", () => {
    const onAction = vi.fn();
    const { container } = inLesson(<ConceptBreakdownMap {...props} onAction={onAction} />);
    expect(screen.getByTestId("concept-detail").querySelector('[data-detail="equity"]')).not.toBeNull();
    expect(container.querySelector("[data-interaction-bar]")).toBeNull();
    expect(screen.queryByRole("button", { name: /Share with Tutor/ })).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("never offers to share outside a lesson", () => {
    const onAction = vi.fn();
    const { container } = render(<ConceptBreakdownMap {...props} onAction={onAction} />);
    fireEvent.click(cardButton("WACC (what you get)"));
    expect(container.querySelector('[data-interaction-bar="stage_select"]')).toHaveTextContent(
      "You selected WACC, the final result in the Cost of capital (WACC) map",
    );
    expect(screen.queryByRole("button", { name: /Share with Tutor/ })).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("shares the selected card with the tutor inside a lesson", () => {
    const onAction = vi.fn();
    inLesson(<ConceptBreakdownMap {...props} onAction={onAction} />);
    fireEvent.click(cardButton("Market-value weights (how it works)"));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));

    expect(onAction).toHaveBeenCalledTimes(1);
    const [name, context] = onAction.mock.calls[0] as [string, Record<string, unknown>];
    expect(name).toBe("report_widget_interaction");
    expect(context).toEqual({
      lessonId: LESSON.lessonId,
      stepId: LESSON.stepId,
      widget: "ConceptBreakdownMap",
      interactionType: "stage_select",
      summary:
        "You selected Market-value weights, a key step in the Cost of capital (WACC) map: it leads to WACC " +
        "(sets the blend) and comes from Book-value weights (distorts).",
      inputs: { nodeId: "weights", role: "driver" },
      outputs: {
        label: "Market-value weights",
        explanation: "How much of the shop each source funds.",
        formulaSnippet: null,
        leadsTo: "WACC",
        comesFrom: "Book-value weights",
      },
    });
    expect((context.summary as string).length).toBeLessThanOrEqual(REPORT_SUMMARY_MAX_CHARS);
    WidgetInteractionEventSchema.parse({
      widget_name: context.widget,
      interaction_type: context.interactionType,
      summary: context.summary,
      inputs: context.inputs,
      outputs: context.outputs,
    });
    expect(screen.getByRole("button", { name: "Sent to tutor" })).toBeDisabled();

    // A new selection is a new report that can be shared again.
    fireEvent.click(cardButton("Cost of equity (starts here)"));
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));
    expect(onAction).toHaveBeenCalledTimes(2);
    expect(onAction.mock.calls[1][1]).toMatchObject({
      inputs: { nodeId: "equity", role: "input" },
      outputs: { formulaSnippet: "Rf + β × ERP", leadsTo: "WACC", comesFrom: null },
    });
  });

  it("keeps the first card of a repeated id and drops arrows to unknown cards, self-loops and repeats", () => {
    const error = vi.spyOn(console, "error");
    const [equity, debt, ...rest] = props.nodes;
    const { container } = render(
      <ConceptBreakdownMap
        {...props}
        nodes={[equity, debt, { ...equity, label: "A second cost of equity" }, ...rest]}
        edges={[
          { from: "ghost", to: "wacc", relationship: "haunts" },
          { from: "wacc", to: "wacc", relationship: "loops" },
          ...props.edges,
          { from: "equity", to: "wacc", relationship: "repeats" },
        ]}
      />,
    );
    expect(cardButtons().map((button) => button.getAttribute("data-node"))).toEqual([
      "equity",
      "debt",
      "weights",
      "wacc",
      "book",
    ]);
    expect(screen.queryByRole("button", { name: /A second cost of equity/ })).toBeNull();
    expect(container.querySelectorAll('svg[data-chart="concept-map"] g[data-from]')).toHaveLength(4);
    expect(container.querySelector('g[data-from="ghost"]')).toBeNull();
    expect(container.querySelector('g[data-from="wacc"][data-to="wacc"]')).toBeNull();
    fireEvent.click(cardButton("Cost of equity (starts here)"));
    expect(screen.getByTestId("concept-detail")).toHaveTextContent("Leads to WACC: weighted by E/(D+E)");
    expect(screen.getByTestId("concept-detail")).not.toHaveTextContent("repeats");
    expect(error).not.toHaveBeenCalled();
  });

  it("never crashes on odd inputs: extra cards and arrows, an unknown role, blank texts, pitfalls only, no cards", () => {
    const ids = ["n0", "n1", "n2", "n3", "n4", "n5", "n6"];
    const many: ConceptMapNode[] = ids.map((id, index) => ({
      id,
      label: index === 0 ? "   " : `Card ${index}`,
      role: index === 1 ? ("catalyst" as unknown as ConceptMapNode["role"]) : "input",
      plainExplanation: index === 0 ? "" : `Explains card ${index}.`,
    }));
    const everyPair: ConceptMapEdge[] = [
      { from: "n2", to: "n2", relationship: "loops" },
      ...ids.flatMap((from) => ids.filter((to) => to !== from).map((to) => ({ from, to, relationship: "" }))),
    ];
    const { container, rerender } = render(
      <ConceptBreakdownMap
        {...props}
        centralConcept=" "
        plainEnglishAnalogy=""
        tryThisPrompt="  "
        sourceChunkId=""
        nodes={many}
        edges={everyPair}
      />,
    );
    // At most five cards and six arrows; a blank label falls back to the id, an unknown role reads as a driver.
    expect(cardButtons()).toHaveLength(5);
    expect(container.querySelectorAll('svg[data-chart="concept-map"] g[data-from]')).toHaveLength(6);
    expect(container.querySelector('g[data-from="n2"][data-to="n2"]')).toBeNull();
    expect(container.querySelector('rect[data-card="n1"]')).toHaveAttribute("data-role", "driver");
    expect(
      screen.getByRole("img", { name: /^Concept map, 5 cards: n0 \(starts here\), Card 2 \(starts here\)/ }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("concept-analogy")).toBeNull();
    expect(container.querySelector("[data-experiment]")).toHaveTextContent(
      WIDGET_GUIDES.ConceptBreakdownMap.experimentPrompt,
    );
    expect(screen.queryByText("Source")).toBeNull();
    const dynamicHeight = Number(
      container.querySelector('svg[data-chart="concept-map"]')?.getAttribute("viewBox")?.split(" ")[3] ?? 260,
    );
    expect(dynamicHeight).toBeGreaterThanOrEqual(260);
    for (const node of ids.slice(0, 5)) expectInsideViewBox(cardShape(container, node), dynamicHeight);
    for (const path of Array.from(container.querySelectorAll('svg[data-chart="concept-map"] path'))) {
      expect(path.getAttribute("d")).not.toMatch(/NaN|Infinity/);
    }
    fireEvent.click(cardButton("n0 (starts here)"));
    expect(screen.getByTestId("concept-detail")).toHaveTextContent(/^Starts heren0Leads to Card 1Leads to Card 2/);
    expect(container.querySelectorAll("[data-edge-label]")).toHaveLength(0);

    // Only pitfalls: one lane across the middle, an arrow detouring around the card between its ends.
    rerender(
      <ConceptBreakdownMap
        {...props}
        nodes={[
          { id: "p1", label: "Survivorship bias", role: "pitfall", plainExplanation: "Only the winners stay in the data." },
          { id: "p2", label: "Look-ahead bias", role: "pitfall", plainExplanation: "Using data nobody had yet." },
          { id: "p3", label: "Overfitting", role: "pitfall", plainExplanation: "A model that memorises noise." },
        ]}
        edges={[
          { from: "p1", to: "p3", relationship: "feeds" },
          { from: "p2", to: "p3", relationship: "feeds" },
        ]}
      />,
    );
    expect(cardButtons()).toHaveLength(3);
    expect(cardButtons().every((button) => button.getAttribute("aria-pressed") === "false")).toBe(true);
    const lane = ["p1", "p2", "p3"].map((id) => cardShape(container, id));
    lane.forEach((shape) => expectInsideViewBox(shape));
    expect(new Set(lane.map((shape) => shape.y)).size).toBe(1);
    expect(container.querySelectorAll('svg[data-chart="concept-map"] g[data-from]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-edge-label="ambient"]')).toHaveLength(2);

    rerender(<ConceptBreakdownMap {...props} nodes={[]} edges={[]} />);
    expect(screen.getByText("No concept cards to map.")).toBeInTheDocument();
    expect(container.querySelector('svg[data-chart="concept-map"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear selection" })).toBeNull();
  });
});

describe("concept map routing", () => {
  /** The laid-out cards and the routed arrows for a set of nodes and edges. */
  function mapOf(nodes: ConceptMapNode[], edges: ConceptMapEdge[]) {
    const model = conceptMapModel(nodes, edges);
    const cards = layoutConceptMap(model.nodes);
    const routes = routeConceptMap(cards, model.links);
    const card = (id: string) => {
      const found = cards.find((candidate) => candidate.node.id === id);
      if (!found) throw new Error(`no card ${id}`);
      return found;
    };
    const route = (from: string, to: string) => {
      const found = routes.find(({ link }) => link.from.id === from && link.to.id === to);
      if (!found) throw new Error(`no arrow ${from}->${to}`);
      return found.route;
    };
    /** The cards an arrow does not join. */
    const skipped = (from: string, to: string) => cards.filter((box) => box.node.id !== from && box.node.id !== to);
    return { cards, routes, card, route, skipped };
  }

  const node = (id: string, role: ConceptMapNode["role"]): ConceptMapNode => ({
    id,
    label: id,
    role,
    plainExplanation: `What ${id} means.`,
  });
  const edge = (from: string, to: string): ConceptMapEdge => ({ from, to, relationship: `${from} to ${to}` });

  /** Where an arrowhead's tip touches its card. */
  function tipOf(route: EdgeRoute): [number, number] {
    const [x, y] = route.head.split(" ")[0].split(",").map(Number);
    return [x, y];
  }

  /** Whether every point of an arrow's line keeps at least half the clearance from the given cards. */
  const keepsClear = (route: EdgeRoute, boxes: readonly Box[]) =>
    route.samples.every(([x, y]) =>
      boxes.every(
        (box) => x <= box.x - 4 || x >= box.x + box.width + 4 || y <= box.y - 4 || y >= box.y + box.height + 4,
      ),
    );

  it("links facing sides, detours past the card in the way and spreads the arrows that share a side", () => {
    const { routes, card, route, skipped } = mapOf(props.nodes, props.edges);
    for (const { link, route: line } of routes) expect(keepsClear(line, skipped(link.from.id, link.to.id))).toBe(true);

    // Out of each input's right side, over and under the driver in the way, into the output's left side.
    const [equity, debt, weights, wacc, book] = ["equity", "debt", "weights", "wacc", "book"].map(card);
    const over = route("equity", "wacc");
    const under = route("debt", "wacc");
    expect(over.samples[0]).toEqual([equity.x + equity.width, equity.y + equity.height / 2]);
    expect(under.samples[0]).toEqual([debt.x + debt.width, debt.y + debt.height / 2]);
    const across = (line: EdgeRoute) => line.samples.filter(([x]) => x >= weights.x && x <= weights.x + weights.width);
    expect(across(over).length).toBeGreaterThan(0);
    expect(across(over).every(([, y]) => y < weights.y)).toBe(true);
    expect(across(under).length).toBeGreaterThan(0);
    expect(across(under).every(([, y]) => y > weights.y + weights.height)).toBe(true);

    // The three arrows into WACC end apart on its left side, in the order of the cards they come from.
    const direct = route("weights", "wacc");
    expect(direct.path).toMatch(/^M[\d.]+,[\d.]+C[\d., ]+$/);
    const tips = [over, direct, under].map(tipOf);
    expect(tips.map(([x]) => x)).toEqual([wacc.x, wacc.x, wacc.x]);
    expect(tips[0][1]).toBeLessThan(tips[1][1]);
    expect(tips[1][1]).toBe(wacc.y + wacc.height / 2);
    expect(tips[1][1]).toBeLessThan(tips[2][1]);

    // The pitfall points straight up into the driver above it.
    const up = route("book", "weights");
    expect(up.samples[0]).toEqual([book.x + book.width / 2, book.y]);
    expect(tipOf(up)).toEqual([weights.x + weights.width / 2, weights.y + weights.height]);
  });

  it("brackets round a stack into the upper card's side when a bend under it would be cramped", () => {
    // The pitfall sits under two stacked drivers and points at the upper one.
    const { card, route, skipped } = mapOf(
      [node("flows", "input"), node("growth", "driver"), node("risk", "driver"), node("value", "output"), node("story", "pitfall")],
      [edge("flows", "value"), edge("growth", "flows"), edge("risk", "value"), edge("story", "growth")],
    );
    const [flows, growth, story] = ["flows", "growth", "story"].map(card);
    const bracket = route("story", "growth");
    const [x, y] = tipOf(bracket);
    expect([story.x, story.x + story.width]).toContain(bracket.samples[0][0]);
    expect([growth.x, growth.x + growth.width]).toContain(x);
    expect(y).toBeGreaterThan(growth.y);
    expect(y).toBeLessThan(growth.y + growth.height);
    expect(bracket.path).toContain("Q");
    expect(keepsClear(bracket, skipped("story", "growth"))).toBe(true);

    // An arrow coming into the input's side and one leaving it meet the side apart.
    const back = tipOf(route("growth", "flows"));
    const out = route("flows", "value").samples[0];
    expect(back[0]).toBe(flows.x + flows.width);
    expect(out[0]).toBe(flows.x + flows.width);
    expect(back[1]).toBeLessThan(out[1]);
  });

  it("turns an arrow from the pitfall lane into the side of a card in the middle of a stack", () => {
    const { card, route, skipped } = mapOf(
      [node("a", "input"), node("b", "input"), node("c", "input"), node("d", "output"), node("e", "pitfall")],
      [edge("a", "d"), edge("b", "d"), edge("c", "d"), edge("e", "b")],
    );
    const [b, e] = ["b", "e"].map(card);
    const elbow = route("e", "b");
    const [x, y] = tipOf(elbow);
    // Up out of the pitfall's top, then into the input's right side, below the arrow leaving it there.
    expect(elbow.samples[0][1]).toBe(e.y);
    expect(x).toBe(b.x + b.width);
    expect(y).toBeGreaterThan(route("b", "d").samples[0][1]);
    expect(y).toBeLessThan(b.y + b.height);
    expect(keepsClear(elbow, skipped("e", "b"))).toBe(true);
  });

  it("keeps two arrows between the same cards, one each way, apart and parallel", () => {
    const { route } = mapOf(
      [node("x", "input"), node("y", "driver"), node("z", "output")],
      [edge("x", "y"), edge("y", "x"), edge("y", "z")],
    );
    const there = route("x", "y");
    const back = route("y", "x");
    expect(there.samples[0][1]).toBeLessThan(tipOf(back)[1]);
    expect(tipOf(there)[1]).toBeLessThan(back.samples[0][1]);
  });

  it("takes arrows between pitfalls that are not neighbours round the lane, each bracket on its own line", () => {
    const { cards, routes, route, skipped } = mapOf(
      ["p1", "p2", "p3", "p4", "p5"].map((id) => node(id, "pitfall")),
      [edge("p1", "p3"), edge("p2", "p3"), edge("p1", "p5"), edge("p4", "p2")],
    );
    for (const { link, route: line } of routes) expect(keepsClear(line, skipped(link.from.id, link.to.id))).toBe(true);
    const lane = cards[0];
    const highest = (line: EdgeRoute) => Math.min(...line.samples.map(([, y]) => y));
    expect(highest(route("p1", "p3"))).toBeLessThan(lane.y);
    expect(highest(route("p4", "p2"))).toBeLessThan(lane.y);
    expect(Math.abs(highest(route("p1", "p3")) - highest(route("p4", "p2")))).toBeGreaterThanOrEqual(10);
    // The top of the first pitfall is taken, so its other bracket runs under the lane.
    expect(Math.max(...route("p1", "p5").samples.map(([, y]) => y))).toBeGreaterThan(lane.y + lane.height);
  });

  it("puts each relationship pill over its line, clear of every card and of the other pills", () => {
    const { cards, routes } = mapOf(props.nodes, props.edges);
    const lines = routes.filter(({ link }) => link.to.id === "wacc").map(({ route }) => route);
    const pills = placeLabels(
      lines.map((line) => ({ samples: line.samples, width: 120 })),
      cards,
    );
    expect(pills).toHaveLength(3);
    pills.forEach((pill, index) => {
      expectInsideViewBox(pill);
      for (const other of [...cards, ...pills.filter((_, at) => at !== index)]) {
        const apart =
          pill.x >= other.x + other.width ||
          other.x >= pill.x + pill.width ||
          pill.y >= other.y + other.height ||
          other.y >= pill.y + pill.height;
        expect(apart).toBe(true);
      }
      const over = lines[index].samples.some(
        ([x, y]) => x >= pill.x && x <= pill.x + pill.width && y >= pill.y && y <= pill.y + pill.height,
      );
      expect(over).toBe(true);
    });
  });
});

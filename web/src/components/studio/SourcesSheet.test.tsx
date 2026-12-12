import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createRagProcessor } from "@/lib/a2ui/catalog";
import { CUSTOM_CATALOG_ID, SOURCES_SURFACE_ID } from "@/lib/a2ui/schemas";
import type { Turn } from "@/lib/a2ui/useRagChat";
import { EVIDENCE_DRAWER_ID, SourcesSheet } from "./SourcesSheet";

function makeTurnWithSource(id: string, question: string, chunkId: string): Turn {
  const processor = createRagProcessor(() => {});
  processor.processMessages([
    {
      version: "1.0",
      createSurface: { surfaceId: SOURCES_SURFACE_ID, catalogId: CUSTOM_CATALOG_ID },
    },
    {
      version: "1.0",
      updateComponents: {
        surfaceId: SOURCES_SURFACE_ID,
        components: [
          { id: "root", component: "Column", children: ["src_1"] },
          {
            id: "src_1",
            component: "SourceCitationCard",
            chunkId,
            sourceKind: "slide",
            module: "accounting",
            moduleLabel: "Accounting",
            docType: "slides",
            session: "Session 01",
            title: "Accounting Basics",
            heading: "Profit vs Cash",
            sourceUrl: "https://example.com/slides",
            pageStart: 1,
            pageEnd: 3,
            videoId: "",
            duration: "",
            excerptPreview: "Revenue is recorded when earned, while cash moves when collected.",
            usedByAnswer: true,
          },
        ],
      },
    },
  ]);

  return {
    id,
    question,
    status: "done",
    phase: null,
    answer: null,
    processor,
    surfaceIds: [SOURCES_SURFACE_ID],
    sources: {
      chunks: [
        {
          id: chunkId,
          source: "slides",
          source_kind: "slide",
          module: "accounting",
          module_label: "Accounting",
          doc_type: "slides",
          title: "Accounting Basics",
          heading: "Profit vs Cash",
          session: "Session 01",
          file: "session01.pdf",
          source_url: "https://example.com/slides",
          page_start: 1,
          page_end: 3,
          page: 1,
          video_id: "",
          channel: "",
          duration: "",
          chunk_no: 1,
          chunk_count: 1,
          courses: ["accounting"],
          image_path: "",
          asset_url: null,
          text: "Revenue is recorded when earned, while cash moves when collected.",
          used_by_answer: true,
          rank: 1,
        },
      ],
      used_indices: [0],
      images: [],
    },
    error: null,
  };
}

describe("SourcesSheet", () => {
  it("stays mounted with id='evidence-drawer', renders Liquid Glass sheet when open, preserves [data-chunk-id], and closes on Escape or backdrop click", async () => {
    const onClose = vi.fn();
    const turn = makeTurnWithSource(
      "t-1",
      "Why does profit differ from cash? Answer only from the course material.",
      "acc-chunk-1",
    );

    const { container, rerender } = render(
      <SourcesSheet open={false} turns={[turn]} activeTurnId="t-1" inspect={null} onClose={onClose} />,
    );

    const drawer = document.getElementById(EVIDENCE_DRAWER_ID)!;
    expect(drawer).toBeInTheDocument();
    expect(drawer).toHaveAttribute("hidden");

    rerender(
      <SourcesSheet open={true} turns={[turn]} activeTurnId="t-1" inspect={null} onClose={onClose} />,
    );

    expect(drawer).not.toHaveAttribute("hidden");
    expect(drawer.className).toContain("lg-glass-sheet");
    expect(screen.getByText("Lesson Sources")).toBeInTheDocument();
    // Strips robotic course-material suffix from turn heading
    expect(screen.getByText("Why does profit differ from cash?")).toBeInTheDocument();
    await waitFor(() => {
      expect(drawer.querySelector('[data-chunk-id="acc-chunk-1"]')).toBeInTheDocument();
    });

    // Escape closes the sheet
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Backdrop click closes the sheet
    const backdrop = container.querySelector('[aria-hidden="true"].fixed');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("scrolls and flashes the cited [data-chunk-id] element when opened from a citation jump", async () => {
    const scrollIntoViewMock = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoViewMock,
    });

    const turn = makeTurnWithSource("t-2", "Cash flow statement", "acc-chunk-99");
    const { rerender } = render(
      <SourcesSheet open={false} turns={[turn]} activeTurnId="t-2" inspect={null} onClose={vi.fn()} />,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-chunk-id="acc-chunk-99"]')).toBeInTheDocument();
    });

    rerender(
      <SourcesSheet
        open={true}
        turns={[turn]}
        activeTurnId="t-2"
        inspect={{ chunkId: "acc-chunk-99", nonce: 1 }}
        onClose={vi.fn()}
      />,
    );

    const chunkEl = document.querySelector('[data-chunk-id="acc-chunk-99"]') as HTMLElement;
    expect(chunkEl).toBeInTheDocument();
    expect(scrollIntoViewMock).toHaveBeenCalled();
    expect(chunkEl.closest("[data-widget]")?.className ?? chunkEl.className).toContain(
      "animate-chunk-flash",
    );
  });

  it("renders a calm empty state when no turns have sources yet", () => {
    render(<SourcesSheet open={true} turns={[]} inspect={null} onClose={vi.fn()} />);
    expect(screen.getByText(/No sources for this lesson yet/i)).toBeInTheDocument();
  });

  it("uses IosBottomSheet with keepMounted on mobile (<768px) preserving #evidence-drawer", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
    try {
      const turn = makeTurnWithSource("t-mob", "Cost of equity", "acc-mob-1");
      const { rerender } = render(
        <SourcesSheet open={false} turns={[turn]} activeTurnId="t-mob" inspect={null} onClose={vi.fn()} />,
      );
      const drawer = document.getElementById(EVIDENCE_DRAWER_ID)!;
      expect(drawer).toHaveAttribute("hidden");
      expect(drawer.hasAttribute("data-ios-bottom-sheet")).toBe(true);

      rerender(
        <SourcesSheet open={true} turns={[turn]} activeTurnId="t-mob" inspect={null} onClose={vi.fn()} />,
      );
      expect(drawer).not.toHaveAttribute("hidden");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

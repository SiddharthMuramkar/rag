import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type { DevItemGenerateResponse, DevItemPoolListResponse } from "@/generated/api";
import { ItemPoolReviewer } from "./ItemPoolReviewer";

const INITIAL_POOL: DevItemPoolListResponse = {
  total_count: 2,
  unreviewed_count: 1,
  objectives: [
    {
      objective_id: "obj.1_1_identify_statements",
      session_id: "session.1_1_three_statements",
      session_title: "Reading the Three Statements",
      description: "Locate and explain the three financial statements.",
      critical: true,
      concept_ids: ["concept.balance_sheet"],
    },
  ],
  items: [
    {
      item_id: "item.dev_unrev_1",
      item_type: "multiple_choice",
      objective_id: "obj.1_1_identify_statements",
      concept_ids: ["concept.balance_sheet"],
      prompt: "Original unreviewed balance sheet question.",
      options: [
        { option_id: "opt_a", label: "Assets = Liabilities + Equity" },
        { option_id: "opt_b", label: "Assets = Revenue" },
      ],
      correct_option_id: "opt_a",
      distractors: [
        {
          option_id: "opt_b",
          label: "Assets = Revenue",
          misconception: "Confusing stock balance sheet items with period flows.",
          remediation_concept_id: "concept.balance_sheet",
          remediation_beat_id: "beat.1_1_01_balance_sheet",
        },
      ],
      source_refs: [],
      explanation: null,
      reviewed: false,
      active: true,
      provenance: "damodaran",
      form_group: "shared",
      exhibit_ready: true,
    },
  ],
};

function renderReviewer() {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <ItemPoolReviewer />
    </DiversifiedAuthContext.Provider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ItemPoolReviewer (/dev/items)", () => {
  it("lists items, triggers grounded generation, approves, edits prompts, and deactivates items", async () => {
    const patches: Array<{ url: string; body: unknown }> = [];
    const fetchUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      fetchUrls.push(url);
      if (url.includes("/api/dev/items/generate")) {
        const resp: DevItemGenerateResponse = {
          generated: [INITIAL_POOL.items[0]],
          total_pool_count: 3,
        };
        return new Response(JSON.stringify(resp), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (init?.method === "PATCH") {
        patches.push({ url, body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify(INITIAL_POOL.items[0]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify(INITIAL_POOL), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    renderReviewer();

    expect(await screen.findByText(/Original unreviewed balance sheet question/i)).toBeInTheDocument();

    // Generate grounded items
    fireEvent.click(screen.getByRole("button", { name: "Generate grounded items" }));
    expect(await screen.findByText(/Generated 1 unreviewed item/i)).toBeInTheDocument();

    // Approve item
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => {
      expect(patches).toContainEqual({
        url: "/api/bff/api/dev/items/item.dev_unrev_1",
        body: { reviewed: true },
      });
    });

    // Inline edit prompt
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const editor = screen.getByLabelText(/Edit prompt for item\.dev_unrev_1/i);
    fireEvent.change(editor, { target: { value: "Edited maintainer prompt." } });
    fireEvent.click(screen.getByRole("button", { name: "Save prompt" }));
    await waitFor(() => {
      expect(patches).toContainEqual({
        url: "/api/bff/api/dev/items/item.dev_unrev_1",
        body: { prompt: "Edited maintainer prompt." },
      });
    });

    // Deactivate (kill) item
    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    await waitFor(() => {
      expect(patches).toContainEqual({
        url: "/api/bff/api/dev/items/item.dev_unrev_1",
        body: { active: false },
      });
    });

    // Filter controls update query params
    fireEvent.change(screen.getByLabelText("Filter by review status"), {
      target: { value: "unreviewed" },
    });
    fireEvent.change(screen.getByLabelText("Filter by active state"), {
      target: { value: "inactive" },
    });
    await waitFor(() => {
      expect(fetchUrls.some((u) => u.includes("reviewed=false") && u.includes("active=false"))).toBe(true);
    });
  });
});

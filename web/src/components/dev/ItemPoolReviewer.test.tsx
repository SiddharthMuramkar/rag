import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type { DevItemGenerateResponse, DevItemPoolListResponse } from "@/generated/api";
import { ItemPoolReviewer } from "./ItemPoolReviewer";

const INITIAL_POOL: DevItemPoolListResponse = {
  total_count: 3,
  unreviewed_count: 1,
  missing_exhibit_count: 1,
  form_a_count: 1,
  form_b_count: 1,
  diversified_authored_count: 1,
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
      form_group: "A",
      exhibit_ready: true,
    },
    {
      item_id: "item.dev_interp_1",
      item_type: "interpretation",
      objective_id: "obj.1_1_identify_statements",
      concept_ids: ["concept.balance_sheet"],
      prompt: "Compare gross margins using the exhibit below.",
      artifact_excerpt: "| Company | Revenue |\n|---|---|\n| ForgeWorks | $12,400M |",
      rubric: [
        {
          criterion_id: "c1",
          description: "Computes gross margin accurately from the exhibit table.",
          max_points: 2,
        },
      ],
      remediation_concept_id: "concept.balance_sheet",
      source_refs: [],
      explanation: "Compute gross profit over total revenue from the filing table.",
      reviewed: true,
      active: true,
      provenance: "diversified_authored",
      form_group: "B",
      exhibit_ready: false,
    },
    {
      item_id: "item.dev_model_1",
      item_type: "model_task",
      objective_id: "obj.1_1_identify_statements",
      concept_ids: ["concept.balance_sheet"],
      prompt: "Reprice the 10-year Treasury bond at a 6.0% market yield.",
      initial_props: {
        widget: "BondBuilder",
        title: "Reprice a 10-Year Treasury Bond at 6.0% Yield",
      },
      expected_assertions: { price: 889.6 },
      tolerance: 0.02,
      remediation_concept_id: "concept.balance_sheet",
      source_refs: [],
      explanation: "Present value of coupons and principal falls to $889.60 at 6.0% yield.",
      reviewed: true,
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
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);
    await waitFor(() => {
      expect(patches).toContainEqual({
        url: "/api/bff/api/dev/items/item.dev_unrev_1",
        body: { reviewed: true },
      });
    });

    // Inline edit prompt
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    const editor = screen.getByLabelText(/Edit prompt for item\.dev_unrev_1/i);
    fireEvent.change(editor, { target: { value: "Edited maintainer prompt." } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(patches).toContainEqual({
        url: "/api/bff/api/dev/items/item.dev_unrev_1",
        body: expect.objectContaining({ prompt: "Edited maintainer prompt." }),
      });
    });

    // Deactivate (kill) item
    fireEvent.click(screen.getAllByRole("button", { name: "Deactivate" })[0]);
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

  it("displays and filters provenance, form_group, exhibit_ready, and renders/edits artifact_excerpt tables", async () => {
    const patches: Array<{ url: string; body: unknown }> = [];
    const generateBodies: unknown[] = [];
    const fetchUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      fetchUrls.push(url);
      if (url.includes("/api/dev/items/generate")) {
        generateBodies.push(JSON.parse(String(init?.body)));
        const resp: DevItemGenerateResponse = {
          generated: [INITIAL_POOL.items[1]],
          total_pool_count: 3,
        };
        return new Response(JSON.stringify(resp), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (init?.method === "PATCH") {
        patches.push({ url, body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify(INITIAL_POOL.items[1]), {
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

    // Summary badges & exhibit table rendered
    expect(await screen.findByText(/1 missing exhibit/i)).toBeInTheDocument();
    expect(screen.getByText(/Form A: 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Form B: 1/i)).toBeInTheDocument();
    expect(screen.getByText("ForgeWorks")).toBeInTheDocument();
    expect(screen.getByText("$12,400M")).toBeInTheDocument();
    const list = within(screen.getByRole("list"));
    expect(list.getByText("Missing exhibit")).toBeInTheDocument();
    expect(list.getByText("Diversified authored")).toBeInTheDocument();
    expect(list.getByText("Model task preview")).toBeInTheDocument();
    expect(list.getByText(/BondBuilder/)).toBeInTheDocument();
    expect(list.getByText(/price:\s*889\.6/)).toBeInTheDocument();

    // New filters update query params cleanly
    fireEvent.change(screen.getByLabelText("Filter by provenance"), {
      target: { value: "diversified_authored" },
    });
    fireEvent.change(screen.getByLabelText("Filter by form group"), {
      target: { value: "B" },
    });
    fireEvent.change(screen.getByLabelText("Filter by exhibit readiness"), {
      target: { value: "missing" },
    });
    await waitFor(() => {
      expect(
        fetchUrls.some(
          (u) =>
            u.includes("provenance=diversified_authored") &&
            u.includes("form_group=B") &&
            u.includes("exhibit_ready=false"),
        ),
      ).toBe(true);
    });

    // Inline edit interpretation item metadata + exhibit excerpt
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]);
    fireEvent.change(screen.getByLabelText(/Edit exhibit for item\.dev_interp_1/i), {
      target: { value: "| Company | Revenue |\n|---|---|\n| ForgeWorks | $13,000M |" },
    });
    fireEvent.change(screen.getByLabelText(/Edit form group for item\.dev_interp_1/i), {
      target: { value: "A" },
    });
    fireEvent.click(screen.getByLabelText(/Exhibit ready for item\.dev_interp_1/i));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(patches).toContainEqual({
        url: "/api/bff/api/dev/items/item.dev_interp_1",
        body: expect.objectContaining({
          form_group: "A",
          exhibit_ready: true,
          artifact_excerpt: "| Company | Revenue |\n|---|---|\n| ForgeWorks | $13,000M |",
        }),
      });
    });

    // Generation panel sends chosen form_group
    fireEvent.change(screen.getByLabelText("Target form group"), {
      target: { value: "B" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate grounded items" }));
    await waitFor(() => {
      expect(generateBodies).toContainEqual(expect.objectContaining({ form_group: "B" }));
    });
  });
});

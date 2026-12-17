import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type {
  DevWidgetsFixturesResponse,
  WidgetEventCreateResponse,
  WidgetEventListResponse,
} from "@/generated/api";
import { WidgetsGallery } from "./WidgetsGallery";

const MOCK_FIXTURES: DevWidgetsFixturesResponse = {
  default_session_id: "session.dev_widgets",
  default_beat_id: "beat.dev_widgets",
  widgets: [
    {
      spec: {
        name: "TimeValueLine",
        title: "Time Value Line",
        teaches: "Discounting future cash flows across rates and time horizons",
        component_name: "TimeValueLine",
        props_schema: {},
        event_schema: {},
      },
      concept_ids: ["concept.time_value_of_money"],
      fixture_mount: {
        widget: "TimeValueLine",
        props: {
          title: "Why Future Cash Is Worth Less Today",
          explanation: "Drag discount rate and time horizon.",
          scenario_label: "Outpatient Clinic Equipment",
          currency_symbol: "$",
          unit_label: "USD",
          annual_cash_flow: 120000,
          discount_rate_pct: 8.5,
          horizon_years: 10,
          min_rate_pct: 0,
          max_rate_pct: 20,
          min_horizon_years: 1,
          max_horizon_years: 15,
        },
        anchor: "inline",
        interactive: true,
        report_events: true,
      },
    },
    {
      spec: {
        name: "WaccAssembler",
        title: "WACC Assembler",
        teaches: "Blending cost of equity and after-tax cost of debt",
        component_name: "WaccAssembler",
        props_schema: {},
        event_schema: {},
      },
      concept_ids: ["concept.wacc"],
      fixture_mount: {
        widget: "WaccAssembler",
        props: {
          title: "Assembling the Weighted Average Cost of Capital",
          explanation: "Blend equity and after-tax debt.",
          company_label: "The Coca-Cola Company (KO)",
          risk_free_rate_pct: 4.25,
          beta: 0.65,
          equity_risk_premium_pct: 4.23,
          pre_tax_cost_of_debt_pct: 5.1,
          tax_rate_pct: 25,
          debt_weight_pct: 18,
        },
        anchor: "inline",
        interactive: true,
        report_events: true,
      },
    },
  ],
};

function renderWithAuth() {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <WidgetsGallery />
    </DiversifiedAuthContext.Provider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WidgetsGallery (/dev/widgets)", () => {
  it("loads fixtures, renders invalid-mount safety cards, and appends persisted widget events", async () => {
    const initialEvents: WidgetEventListResponse = { events: [] };
    const createdEvent: WidgetEventCreateResponse = {
      event: {
        event_id: "wevt_gallery_1",
        user_id: "offline-learner",
        session_id: "session.dev_widgets",
        beat_id: "beat.dev_widgets",
        widget: "TimeValueLine",
        control: "discount_rate_pct",
        old_value: 8.5,
        new_value: 11,
        output_snapshot: { present_value_total: 706707.84 },
        recorded_at: "2026-12-16T06:05:00Z",
      },
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/dev/widgets/fixtures")) {
        return new Response(JSON.stringify(MOCK_FIXTURES), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/api/widgets/events") && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(initialEvents), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/api/widgets/events") && init?.method === "POST") {
        return new Response(JSON.stringify(createdEvent), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    renderWithAuth();

    expect(await screen.findByText("Why Future Cash Is Worth Less Today")).toBeInTheDocument();
    expect(screen.getByText("Assembling the Weighted Average Cost of Capital")).toBeInTheDocument();

    // Both invalid-mount error cards are visibly displayed
    const alerts = screen.getAllByRole("alert");
    expect(alerts.some((el) => el.getAttribute("data-widget-error") === "INVALID_PROPS")).toBe(
      true,
    );
    expect(alerts.some((el) => el.getAttribute("data-widget-error") === "UNKNOWN_WIDGET")).toBe(
      true,
    );

    // Interacting with slider posts to backend and appends row to SQL log table
    fireEvent.change(screen.getByLabelText("Discount Rate (%)"), { target: { value: "11" } });
    await waitFor(() => {
      expect(screen.getByText("discount_rate_pct")).toBeInTheDocument();
    });
    expect(screen.getByText(/8\.5 → 11/)).toBeInTheDocument();
  });
});

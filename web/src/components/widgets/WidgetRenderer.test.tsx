import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WidgetEventCreateResponse } from "@/generated/api";
import type { WidgetMount } from "@/generated/domain";
import { WidgetRenderer } from "./WidgetRenderer";

const VALID_WACC_MOUNT: WidgetMount = {
  widget: "WaccAssembler",
  props: {
    title: "Assembling the Weighted Average Cost of Capital",
    explanation: "Blend equity and after-tax debt by market-value weight.",
    company_label: "The Coca-Cola Company (KO)",
    risk_free_rate_pct: 4.25,
    beta: 0.65,
    equity_risk_premium_pct: 4.23,
    pre_tax_cost_of_debt_pct: 5.1,
    tax_rate_pct: 25.0,
    debt_weight_pct: 18.0,
  },
  anchor: "inline",
  interactive: true,
  report_events: true,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WidgetRenderer", () => {
  it("renders visible named error for unknown widgets instead of blank space", () => {
    render(
      <WidgetRenderer
        mount={{
          widget: "FutureUnregisteredWidget",
          props: {},
          anchor: "inline",
          interactive: true,
          report_events: false,
        }}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("data-widget-error")).toBe("UNKNOWN_WIDGET");
    expect(alert).toHaveTextContent(/FutureUnregisteredWidget/);
  });

  it("renders visible named field errors when props fail generated Zod validation", () => {
    render(
      <WidgetRenderer
        mount={{
          widget: "WaccAssembler",
          props: {
            ...VALID_WACC_MOUNT.props,
            debt_weight_pct: 180,
          },
          anchor: "inline",
          interactive: true,
          report_events: false,
        }}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("data-widget-error")).toBe("INVALID_PROPS");
    expect(screen.getByText(/debt_weight_pct/)).toBeInTheDocument();
  });

  it("posts typed WidgetEvent to /api/bff/api/widgets/events on slider change", async () => {
    const serverEvent: WidgetEventCreateResponse = {
      event: {
        event_id: "wevt_001",
        user_id: "offline-learner",
        session_id: "session.dev_widgets",
        beat_id: "beat.dev_widgets",
        widget: "WaccAssembler",
        control: "debt_weight_pct",
        old_value: 18,
        new_value: 35,
        output_snapshot: { wacc_pct: 5.89 },
        recorded_at: "2026-12-16T06:00:00Z",
      },
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(serverEvent), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    );
    const onRecorded = vi.fn();

    render(
      <WidgetRenderer
        mount={VALID_WACC_MOUNT}
        sessionId="session.dev_widgets"
        beatId="beat.dev_widgets"
        onEventRecorded={onRecorded}
      />,
    );

    const debtSlider = screen.getByLabelText("Debt Weight (%)");
    fireEvent.change(debtSlider, { target: { value: "35" } });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/bff/api/widgets/events");
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sentBody.widget).toBe("WaccAssembler");
    expect(sentBody.control).toBe("debt_weight_pct");
    expect(sentBody.old_value).toBe(18);
    expect(sentBody.new_value).toBe(35);
    expect(sentBody.output_snapshot.debt_weight_pct).toBe(35);

    await waitFor(() => {
      expect(onRecorded).toHaveBeenCalledWith(serverEvent.event);
    });
    expect(screen.getByText(/Recorded event: WaccAssembler\.debt_weight_pct/)).toBeInTheDocument();
  });

  it("surfaces a visible error banner if event persistence fails (no silent failure)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Session not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      <WidgetRenderer
        mount={VALID_WACC_MOUNT}
        sessionId="session.missing"
        beatId="beat.missing"
      />,
    );

    fireEvent.change(screen.getByLabelText("Debt Weight (%)"), { target: { value: "30" } });

    expect(await screen.findByRole("alert")).toHaveTextContent(/Session not found/);
  });

  it("surfaces network exceptions visibly and skips POST when report_events is false", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("Backend offline"));

    const { rerender } = render(
      <WidgetRenderer
        mount={VALID_WACC_MOUNT}
        sessionId="session.dev_widgets"
        beatId="beat.dev_widgets"
      />,
    );

    fireEvent.change(screen.getByLabelText("Debt Weight (%)"), { target: { value: "28" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/Backend offline/);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const onLocal = vi.fn();
    rerender(
      <WidgetRenderer
        mount={{ ...VALID_WACC_MOUNT, report_events: false }}
        sessionId="session.dev_widgets"
        beatId="beat.dev_widgets"
        onLocalEvent={onLocal}
      />,
    );
    fireEvent.change(screen.getByLabelText("Debt Weight (%)"), { target: { value: "22" } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onLocal).not.toHaveBeenCalled();
  });
});

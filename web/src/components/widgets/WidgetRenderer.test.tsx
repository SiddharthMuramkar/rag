import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WidgetEventCreateResponse } from "@/generated/api";
import type { WidgetMount } from "@/generated/domain";
import { PICTURE } from "@/copy/lesson";
import { assertNoJargon } from "@/test/assertNoJargon";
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
  it("renders a visible plain error for unknown pictures instead of blank space", () => {
    const { container } = render(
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
    expect(alert.getAttribute("data-widget-name")).toBe("FutureUnregisteredWidget");
    expect(alert).toHaveTextContent(PICTURE.error);
    expect(alert).not.toHaveTextContent(/FutureUnregisteredWidget|widget/i);
    assertNoJargon(container);
  });

  it("keeps field errors on the alert's data attributes when props fail generated Zod validation", () => {
    const { container } = render(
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
    expect(alert.getAttribute("data-error-details")).toMatch(/debt_weight_pct/);
    expect(alert).toHaveTextContent(PICTURE.error);
    expect(screen.queryByText(/debt_weight_pct/)).not.toBeInTheDocument();
    assertNoJargon(container);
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

    const { container } = render(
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
    expect(screen.queryByText(/Recorded event/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    assertNoJargon(container);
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

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(PICTURE.saveError);
    expect(alert.getAttribute("data-error-detail")).toBe("Session not found");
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
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(PICTURE.saveError);
    expect(alert.getAttribute("data-error-detail")).toBe("Backend offline");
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

  it("serializes rapid widget events in FIFO order and prevents stale errors from clobbering newer successes", async () => {
    const first = Promise.withResolvers<Response>();
    const second = Promise.withResolvers<Response>();
    let callNum = 0;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      callNum += 1;
      return callNum === 1 ? first.promise : second.promise;
    });
    const recordedValues: unknown[] = [];

    render(
      <WidgetRenderer
        mount={VALID_WACC_MOUNT}
        sessionId="session.dev_widgets"
        beatId="beat.dev_widgets"
        onEventRecorded={(ev) => recordedValues.push(ev.new_value)}
      />,
    );

    const slider = screen.getByLabelText("Debt Weight (%)");
    fireEvent.change(slider, { target: { value: "25" } });
    fireEvent.change(slider, { target: { value: "40" } });

    // Second POST must NOT fire until the first settles (strict FIFO serialization)
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // First fails (stale error), second succeeds -> error banner must NOT remain shown
    first.resolve(
      new Response(JSON.stringify({ detail: "Temporary blip" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    const secondEvent: WidgetEventCreateResponse = {
      event: {
        event_id: "wevt_002",
        user_id: "offline-learner",
        session_id: "session.dev_widgets",
        beat_id: "beat.dev_widgets",
        widget: "WaccAssembler",
        control: "debt_weight_pct",
        old_value: 25,
        new_value: 40,
        output_snapshot: { wacc_pct: 5.5 },
        recorded_at: "2026-12-16T06:00:01Z",
      },
    };
    second.resolve(
      new Response(JSON.stringify(secondEvent), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    );

    await waitFor(() => expect(recordedValues).toEqual([40]));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

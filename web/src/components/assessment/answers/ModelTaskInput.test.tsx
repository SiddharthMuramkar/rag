import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AssessmentItemView } from "@/generated/api";
import type { AnyWidgetEvent, RegisteredWidgetName } from "@/generated/widgets";
import { ModelTaskInput } from "./ModelTaskInput";
import type { AnswerRecord, AnswerUpdate } from "./shared";

let latestOnLocalEvent: ((widget: RegisteredWidgetName, event: AnyWidgetEvent) => void) | undefined;
let latestProps: Record<string, unknown> = {};
let latestInteractive = true;

vi.mock("@/components/widgets/WidgetRenderer", () => ({
  WidgetRenderer: (props: {
    mount: { widget: string; props: Record<string, unknown>; interactive: boolean };
    onLocalEvent?: (widget: RegisteredWidgetName, event: AnyWidgetEvent) => void;
  }) => {
    latestOnLocalEvent = props.onLocalEvent;
    latestProps = props.mount.props;
    latestInteractive = props.mount.interactive;
    return (
      <div
        data-testid="mock-widget"
        data-interactive={String(props.mount.interactive)}
        data-beta={String(props.mount.props.beta)}
        data-debt={String(props.mount.props.debt_weight_pct)}
      >
        <button
          type="button"
          onClick={() => {
            props.onLocalEvent?.("WaccAssembler", {
              control: "beta",
              old_value: 0.65,
              new_value: 1.1,
              output_snapshot: {},
            } as unknown as AnyWidgetEvent);
            props.onLocalEvent?.("WaccAssembler", {
              control: "debt_weight_pct",
              old_value: 18,
              new_value: 25,
              output_snapshot: {},
            } as unknown as AnyWidgetEvent);
          }}
        >
          Burst two controls
        </button>
      </div>
    );
  },
}));

const MODEL_ITEM: AssessmentItemView = {
  item_id: "item.mdl_burst",
  item_type: "model_task",
  objective_id: "obj.3_3_wacc",
  concept_ids: ["concept.wacc"],
  prompt: "Update beta and debt weight.",
  options: [],
  unit: null,
  accepts_work: false,
  prompt_items: [],
  categories: [],
  artifact_excerpt: null,
  initial_props: {
    widget: "WaccAssembler",
    title: "WACC",
    explanation: "Adjust controls",
    company_label: "KO",
    risk_free_rate_pct: 4.25,
    beta: 0.65,
    equity_risk_premium_pct: 4.23,
    pre_tax_cost_of_debt_pct: 5.1,
    tax_rate_pct: 25.0,
    debt_weight_pct: 18.0,
  },
  is_interleaved_review: false,
};

describe("ModelTaskInput", () => {
  it("preserves rapid consecutive widget events before re-render in both local state and draft saves", () => {
    let queuedAnswer: AnswerRecord = {};
    const savedSnapshots: AnswerRecord[] = [];
    const onSaveDraft = vi.fn(async (update: AnswerUpdate) => {
      queuedAnswer = typeof update === "function" ? update(queuedAnswer) : update;
      savedSnapshots.push(queuedAnswer);
    });

    render(
      <ModelTaskInput
        item={MODEL_ITEM}
        answer={{}}
        workShown=""
        saving={false}
        savedAt={null}
        onSaveDraft={onSaveDraft}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Burst two controls" }));

    expect(onSaveDraft).toHaveBeenCalledTimes(2);
    expect(savedSnapshots[1]).toEqual({
      inputs: { beta: 1.1, debt_weight_pct: 25 },
    });
    expect(screen.getByTestId("mock-widget")).toHaveAttribute("data-beta", "1.1");
    expect(screen.getByTestId("mock-widget")).toHaveAttribute("data-debt", "25");
    expect(latestProps.beta).toBe(1.1);
    expect(latestProps.debt_weight_pct).toBe(25);
  });

  it("locks widget interactivity and Save button when disabled (while submitting)", () => {
    const onSaveDraft = vi.fn(async () => {});
    render(
      <ModelTaskInput
        item={MODEL_ITEM}
        answer={{}}
        workShown=""
        saving={false}
        disabled={true}
        savedAt={null}
        onSaveDraft={onSaveDraft}
      />,
    );

    expect(latestInteractive).toBe(false);
    expect(screen.getByTestId("mock-widget")).toHaveAttribute("data-interactive", "false");
    expect(screen.getByRole("button", { name: "Save answer" })).toBeDisabled();

    // Even if a stale callback fires while disabled, no draft save is dispatched.
    latestOnLocalEvent?.("WaccAssembler", {
      control: "debt_weight_pct",
      old_value: 18,
      new_value: 30,
      output_snapshot: {},
    } as unknown as AnyWidgetEvent);
    expect(onSaveDraft).not.toHaveBeenCalled();
  });
});
